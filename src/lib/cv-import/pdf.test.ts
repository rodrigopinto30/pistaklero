import { PDFDocument } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { pdfPageCount } = await import("./pdf");

async function pdfWith(pages: number) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage();
  return doc.save();
}

describe("pdfPageCount", () => {
  it("cuenta las páginas, también con objetos comprimidos", async () => {
    expect(await pdfPageCount(await pdfWith(1))).toBe(1);
    expect(await pdfPageCount(await pdfWith(12))).toBe(12);
  });

  it("devuelve null si no es un PDF que se pueda abrir", async () => {
    expect(await pdfPageCount(new TextEncoder().encode("%PDF-1.4\nnada"))).toBeNull();
    expect(await pdfPageCount(new TextEncoder().encode("hola"))).toBeNull();
  });
});
