import { crc32, deflateSync } from "node:zlib";
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sniffImageFormat } from "./security/image-type";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

// sharp espiado: cuenta cuántas veces se le pasa un archivo. "Rechazado sin leerlo" quiere decir que no
// llegó a sharp (ni a ninguno de sus lectores); si la verificación de la firma se saca o se mueve
// después de sharp, estos tests fallan.
const reads = vi.hoisted(() => ({ count: 0 }));
vi.mock("sharp", async (importOriginal) => {
  const actual = ((await importOriginal()) as { default: typeof import("sharp") }).default;
  const spied = ((input?: unknown, options?: unknown) => {
    // Las imágenes que arman los propios tests (sharp({ create })) no cuentan.
    if (Buffer.isBuffer(input)) reads.count++;
    return (actual as unknown as (...args: unknown[]) => unknown)(input, options);
  }) as unknown as typeof actual;
  return { default: Object.assign(spied, actual) };
});

const { avatarFromBuffer } = await import("./images");
const { previewFromImage } = await import("./projects/preview");

beforeEach(() => {
  reads.count = 0;
});

/*
 * Archivos armados como los de un atacante (OWASP: subida de archivos). Ninguno puede pasar, tirar el
 * proceso ni quedarse procesando: cada uno termina en "file_type" (o sin vista previa).
 */
const png = () => sharp({ create: { width: 8, height: 8, channels: 3, background: "#3b6b10" } }).png().toBuffer();
const jpeg = () => sharp({ create: { width: 8, height: 8, channels: 3, background: "#3b6b10" } }).jpeg().toBuffer();

/** Un PNG válido de ancho × alto en escala de grises, todo negro: pocos KB comprimido. */
function blankPng(width: number, height: number) {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([length, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 0, 0, 0, 0], 8); // 8 bits, escala de grises
  // Cada fila: un byte de filtro (0) y un byte por píxel.
  const pixels = deflateSync(Buffer.alloc((width + 1) * height), { level: 9 });
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", pixels), chunk("IEND", Buffer.alloc(0))]);
}

const SVG = Buffer.from(
  `<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;"><!ENTITY x SYSTEM "file:///etc/passwd">]>` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><text>&b;&x;</text><image href="http://127.0.0.1:54321/"/></svg>`
);
// Encabezados ISO-BMFF de HEIF y AVIF (lo que miran los lectores de libheif).
const HEIF = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypheic\0\0\0\0mif1heic", "latin1"), Buffer.alloc(64)]);
const AVIF = Buffer.concat([Buffer.from([0, 0, 0, 0x1c]), Buffer.from("ftypavif\0\0\0\0avifmif1miaf", "latin1"), Buffer.alloc(64)]);
const TIFF = Buffer.concat([Buffer.from("II*\0", "latin1"), Buffer.alloc(64)]);
// Políglotas: firma de un formato aceptado y un SVG atrás (la prueba de libvips para SVG solo busca "<svg").
const GIF_SVG = Buffer.concat([Buffer.from("GIF89a", "latin1"), Buffer.from(" ".repeat(24)), SVG]);
const WEBP_SVG = Buffer.concat([Buffer.from("RIFFxxxxWEBP", "latin1"), Buffer.from(" ".repeat(24)), SVG]);
const PNG_SVG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), SVG]);

const REJECTED_UNREAD = [
  ["SVG con entidades anidadas y referencias internas", SVG],
  ["HEIF armado", HEIF],
  ["AVIF armado", AVIF],
  ["TIFF", TIFF],
  ["vacío", Buffer.alloc(0)],
  ["texto cualquiera", Buffer.from("not an image at all, just text")],
  ["GIF con un SVG adentro", GIF_SVG],
  ["WebP con un SVG adentro", WEBP_SVG],
  ["PNG con un SVG adentro", PNG_SVG],
] as const;

describe("imágenes subidas (fotos, logos, portadas)", () => {
  it("una imagen real pasa y sale como WebP", async () => {
    const result = await avatarFromBuffer(await png());
    expect(result.ok && sniffImageFormat(result.webp)).toBe("webp");
    expect(reads.count).toBe(1);
  });

  it.each(REJECTED_UNREAD)("rechaza sin que sharp lo lea: %s", async (_name, input) => {
    expect(sniffImageFormat(input)).toBeNull();
    expect(await avatarFromBuffer(input)).toEqual({ ok: false, code: "file_type" });
    expect(reads.count).toBe(0);
  });

  it("rechaza un GIF para la foto de perfil sin leerlo (no es un formato aceptado)", async () => {
    const gif = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#000" } }).gif().toBuffer();
    expect(sniffImageFormat(gif)).toBe("gif");
    expect(await avatarFromBuffer(gif)).toEqual({ ok: false, code: "file_type" });
    expect(reads.count).toBe(0);
  });

  it("corta una bomba de descompresión por el límite propio de píxeles (no el de sharp)", async () => {
    // 6000 × 6000 = 36 millones de píxeles: más que el límite de la app (25 M) y menos que el de sharp
    // por defecto (~268 M). Si alguien saca limitInputPixels, la procesa y este test falla.
    const bomb = blankPng(6000, 6000);
    expect(bomb.length).toBeLessThan(100_000);
    const started = Date.now();
    expect(await avatarFromBuffer(bomb)).toEqual({ ok: false, code: "file_type" });
    expect(Date.now() - started).toBeLessThan(2_000);
  });

  it("control: el mismo PNG, de un tamaño normal, pasa (la bomba no falla por estar mal armada)", async () => {
    const result = await avatarFromBuffer(blankPng(2000, 2000));
    expect(result.ok).toBe(true);
  });

  it("rechaza un JPEG cortado a la mitad", async () => {
    const full = await jpeg();
    expect(await avatarFromBuffer(full.subarray(0, Math.floor(full.length / 2)))).toEqual({ ok: false, code: "file_type" });
  });
});

describe("vista previa de proyectos (imagen bajada de otro sitio)", () => {
  it("una imagen real (también GIF) sale como WebP de 1200×630", async () => {
    const gif = await sharp({ create: { width: 40, height: 20, channels: 3, background: "#123" } }).gif().toBuffer();
    const preview = await previewFromImage(gif);
    expect(preview && (await sharp(preview).metadata())).toMatchObject({ format: "webp", width: 1200, height: 630 });
  });

  it.each(REJECTED_UNREAD)("no la lee: %s", async (_name, input) => {
    expect(await previewFromImage(input)).toBeNull();
    expect(reads.count).toBe(0);
  });

  it("corta una bomba por el límite propio (40 M de píxeles)", async () => {
    await expect(previewFromImage(blankPng(7000, 7000))).rejects.toThrow(/pixel limit/i);
  });
});
