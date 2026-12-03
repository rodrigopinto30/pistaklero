import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { checkCvFile, CV_MAX_BYTES } from "./file";
import { pdfPageCount } from "./pdf";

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
  });
});

describe("checkCvFile", () => {
  it("acepta un PDF de hasta 10 páginas", async () => {
    expect(await checkCvFile(new Blob([new Uint8Array(await pdfWith(2))]))).toBe("ok");
    expect(await checkCvFile(new Blob([new Uint8Array(await pdfWith(10))]))).toBe("ok");
  });

  it("rechaza lo que no cumple, con el motivo", async () => {
    expect(await checkCvFile(new Blob([new Uint8Array(await pdfWith(11))]))).toBe("too_many_pages");
    expect(await checkCvFile(new Blob(["hola"]))).toBe("not_pdf");
    expect(await checkCvFile(new Blob([]))).toBe("not_pdf");
    expect(await checkCvFile(new Blob([new Uint8Array(CV_MAX_BYTES + 1)]))).toBe("too_large");
  });
});
