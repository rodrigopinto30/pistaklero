/** Tope del PDF: un CV pesa mucho menos; más grande suele ser un escaneo enorme. */
export const CV_MAX_BYTES = 5 * 1024 * 1024;
/** Un CV rara vez pasa de 3 o 4 páginas: más que esto es otra cosa (y cada página cuesta al leerla). */
export const CV_MAX_PAGES = 10;

export type CvFileCheck = "ok" | "not_pdf" | "too_large" | "too_many_pages";

/**
 * ¿El archivo sirve como CV? PDF por su contenido (no por el nombre), hasta 5 MB y 10 páginas.
 * Se usa en el navegador (para no habilitar el botón) y otra vez en el servidor (por si lo saltean).
 */
export async function checkCvFile(file: Blob): Promise<CvFileCheck> {
  if (file.size === 0) return "not_pdf";
  if (file.size > CV_MAX_BYTES) return "too_large";
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (new TextDecoder("latin1").decode(bytes.subarray(0, 5)) !== "%PDF-") return "not_pdf";
  // pdf-lib se carga solo cuando hace falta (en el navegador, recién al elegir un archivo).
  const { pdfPageCount } = await import("./pdf");
  const pages = await pdfPageCount(bytes);
  if (pages === null) return "not_pdf";
  return pages > CV_MAX_PAGES ? "too_many_pages" : "ok";
}
