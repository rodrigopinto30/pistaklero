import { crc32 } from "node:zlib";
import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { sniffImageFormat } from "./security/image-type";

vi.mock("server-only", () => ({}));
const { avatarFromBuffer } = await import("./images");

/*
 * Archivos armados como los de un atacante (OWASP: subida de archivos). Ninguno puede pasar, tirar el
 * proceso ni quedarse procesando: cada uno termina en "file_type".
 */
const png = () => sharp({ create: { width: 8, height: 8, channels: 3, background: "#3b6b10" } }).png().toBuffer();
const jpeg = () => sharp({ create: { width: 8, height: 8, channels: 3, background: "#3b6b10" } }).jpeg().toBuffer();

/** Un PNG cuyo encabezado dice medir ancho × alto (los datos no importan: tiene que cortarse antes). */
function pngClaiming(width: number, height: number) {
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
  ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", Buffer.alloc(16)), chunk("IEND", Buffer.alloc(0))]);
}

const SVG = Buffer.from(
  `<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;"><!ENTITY x SYSTEM "file:///etc/passwd">]>` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><text>&b;&x;</text><image href="http://127.0.0.1:54321/"/></svg>`
);
// Encabezados ISO-BMFF de HEIF y AVIF (lo que miran los lectores de libheif).
const HEIF = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypheic\0\0\0\0mif1heic", "latin1"), Buffer.alloc(64)]);
const AVIF = Buffer.concat([Buffer.from([0, 0, 0, 0x1c]), Buffer.from("ftypavif\0\0\0\0avifmif1miaf", "latin1"), Buffer.alloc(64)]);
const TIFF = Buffer.concat([Buffer.from("II*\0", "latin1"), Buffer.alloc(64)]);

describe("imágenes subidas", () => {
  it("una imagen real pasa y sale como WebP", async () => {
    const result = await avatarFromBuffer(await png());
    expect(result.ok && sniffImageFormat(result.webp)).toBe("webp");
  });

  it.each([
    ["SVG con entidades anidadas y referencias internas", SVG],
    ["HEIF armado", HEIF],
    ["AVIF armado", AVIF],
    ["TIFF", TIFF],
    ["vacío", Buffer.alloc(0)],
    ["texto cualquiera", Buffer.from("not an image at all, just text")],
  ])("rechaza sin leerlo: %s", async (_name, input) => {
    expect(sniffImageFormat(input)).toBeNull();
    expect(await avatarFromBuffer(input)).toEqual({ ok: false, code: "file_type" });
  });

  it("rechaza un formato disfrazado: firma de PNG con un SVG adentro", async () => {
    const disguised = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), SVG]);
    expect(await avatarFromBuffer(disguised)).toEqual({ ok: false, code: "file_type" });
  });

  it("rechaza un GIF para la foto de perfil (no es un formato aceptado)", async () => {
    const gif = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#000" } }).gif().toBuffer();
    expect(sniffImageFormat(gif)).toBe("gif");
    expect(await avatarFromBuffer(gif)).toEqual({ ok: false, code: "file_type" });
  });

  it("corta una bomba de descompresión (pocos bytes, millones de píxeles) sin procesarla", async () => {
    const bomb = pngClaiming(60_000, 60_000);
    expect(bomb.length).toBeLessThan(200);
    const started = Date.now();
    expect(await avatarFromBuffer(bomb)).toEqual({ ok: false, code: "file_type" });
    expect(Date.now() - started).toBeLessThan(2_000);
  });

  it("rechaza un JPEG cortado a la mitad", async () => {
    const full = await jpeg();
    expect(await avatarFromBuffer(full.subarray(0, Math.floor(full.length / 2)))).toEqual({ ok: false, code: "file_type" });
  });
});
