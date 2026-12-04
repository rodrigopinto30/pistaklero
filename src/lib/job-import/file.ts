/** Tope del archivo: una captura o un flyer pesan mucho menos (y la API no acepta imágenes más grandes). */
export const POSTING_MAX_BYTES = 5 * 1024 * 1024;
/** Una oferta (o varias) en PDF rara vez pasa de un par de páginas: cada página cuesta al leerla. */
export const POSTING_MAX_PAGES = 10;
/** El texto pegado: lo mínimo para que sea una oferta y lo máximo que se lee. */
export const POSTING_MIN_CHARS = 50;
export const POSTING_MAX_CHARS = 20_000;

export type PostingMediaType = "image/png" | "image/jpeg" | "image/webp" | "application/pdf";
export type PostingFileCheck = { status: "ok"; mediaType: PostingMediaType } | { status: "bad_type" | "too_large" | "too_many_pages" };

/** El tipo real por los primeros bytes (no por el nombre ni por lo que dice el navegador). */
export function sniffPostingType(bytes: Uint8Array): PostingMediaType | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes[0] === 0x89 && ascii(1, 4) === "PNG") return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (ascii(0, 5) === "%PDF-") return "application/pdf";
  return null;
}

/**
 * ¿El archivo sirve? PNG, JPG, WebP o PDF (por su contenido), hasta 5 MB; los PDF, hasta 10 páginas.
 * Se usa en el navegador (para no habilitar el botón) y otra vez en el servidor (por si lo saltean).
 */
export async function checkPostingFile(file: Blob): Promise<PostingFileCheck> {
  if (file.size === 0) return { status: "bad_type" };
  if (file.size > POSTING_MAX_BYTES) return { status: "too_large" };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mediaType = sniffPostingType(bytes);
  if (!mediaType) return { status: "bad_type" };
  if (mediaType === "application/pdf") {
    const { pdfPageCount } = await import("@/lib/cv-import/pdf");
    const pages = await pdfPageCount(bytes);
    if (pages === null) return { status: "bad_type" };
    if (pages > POSTING_MAX_PAGES) return { status: "too_many_pages" };
  }
  return { status: "ok", mediaType };
}
