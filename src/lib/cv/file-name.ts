/** El nombre con que se muestra y se descarga: sin rutas ni caracteres de control, terminado en .pdf. */
export function cvFileName(name: string): string {
  const base = name
    .split(/[\\/]/)
    .pop()!
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/["<>|*?:]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.pdf$/i, "")
    .slice(0, 100);
  return `${base || "cv"}.pdf`;
}
