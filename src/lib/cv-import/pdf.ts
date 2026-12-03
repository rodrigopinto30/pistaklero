import { PDFDocument } from "pdf-lib";

/** Cuántas páginas tiene el PDF, o null si no se puede abrir (no es un PDF o está roto). */
export async function pdfPageCount(pdf: Uint8Array): Promise<number | null> {
  try {
    const doc = await PDFDocument.load(pdf, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false });
    return doc.getPageCount();
  } catch {
    return null;
  }
}
