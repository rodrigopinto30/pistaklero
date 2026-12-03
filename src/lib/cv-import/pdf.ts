import "server-only";
import { PDFDocument } from "pdf-lib";

/** Un CV rara vez pasa de 3 o 4 páginas: más que esto es otra cosa (y cada página cuesta al leerla). */
export const CV_MAX_PAGES = 10;

/** Cuántas páginas tiene el PDF, o null si no se puede abrir (no es un PDF o está roto). */
export async function pdfPageCount(pdf: Uint8Array): Promise<number | null> {
  try {
    const doc = await PDFDocument.load(pdf, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false });
    return doc.getPageCount();
  } catch {
    return null;
  }
}
