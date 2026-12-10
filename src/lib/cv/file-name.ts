/** El nombre con que se muestra y se descarga: sin rutas ni caracteres de control, terminado en .pdf. */
export function cvFileName(name: string): string {
  const base = name
    .split(/[\\/]/)
    .pop()!
    // Control (C0 y C1) y de dirección del texto (bidi): con ellos "CV_\u202Efdp.exe" se ve como otra cosa.
    .replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, " ")
    .replace(/["<>|*?:]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.pdf$/i, "")
    .slice(0, 100);
  return `${base || "cv"}.pdf`;
}

/**
 * Content-Disposition con el nombre bien escrito en cualquier navegador (RFC 6266): "filename*" en UTF-8
 * para los acentos y la ñ, y "filename" en ASCII para los que no lo entienden.
 */
export function contentDisposition(type: "inline" | "attachment", name: string): string {
  const ascii = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e]/g, "_")
    .replace(/["\\]/g, "");
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
