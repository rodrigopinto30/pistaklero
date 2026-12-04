import { describe, expect, it } from "vitest";
import { checkPostingFile, POSTING_MAX_BYTES, sniffPostingType } from "./file";

const bytes = (...values: (number | string)[]) =>
  new Uint8Array(values.flatMap((v) => (typeof v === "string" ? [...v].map((c) => c.charCodeAt(0)) : [v])));

describe("sniffPostingType", () => {
  it("reconoce PNG, JPG, WebP y PDF por su contenido", () => {
    expect(sniffPostingType(bytes(0x89, "PNG", 0x0d, 0x0a))).toBe("image/png");
    expect(sniffPostingType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffPostingType(bytes("RIFF", 0, 0, 0, 0, "WEBPVP8 "))).toBe("image/webp");
    expect(sniffPostingType(bytes("%PDF-1.7"))).toBe("application/pdf");
    expect(sniffPostingType(bytes("GIF89a"))).toBeNull();
  });
});

describe("checkPostingFile", () => {
  it("rechaza lo vacío, lo pesado y lo que no es imagen ni PDF", async () => {
    expect(await checkPostingFile(new Blob([]))).toEqual({ status: "bad_type" });
    expect(await checkPostingFile(new Blob([new Uint8Array(POSTING_MAX_BYTES + 1)]))).toEqual({ status: "too_large" });
    expect(await checkPostingFile(new Blob(["hola, soy un texto"]))).toEqual({ status: "bad_type" });
  });

  it("acepta una imagen", async () => {
    expect(await checkPostingFile(new Blob([bytes(0x89, "PNG", 0x0d, 0x0a, 0x1a, 0x0a)]))).toEqual({ status: "ok", mediaType: "image/png" });
  });
});
