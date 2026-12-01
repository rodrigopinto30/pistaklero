/**
 * Cuántos pasos hay que retroceder para salir de la sección `prefix` (la página más reciente del
 * historial que está fuera de ella), o null si no hay ninguna del sitio.
 */
export function stepsOutOf(entries: { url: string | null }[], index: number, prefix: string, origin: string) {
  for (let i = index - 1; i >= 0; i--) {
    const url = entries[i]?.url;
    if (!url) return null;
    const { origin: entryOrigin, pathname } = new URL(url);
    if (entryOrigin !== origin) return null;
    if (pathname !== prefix && !pathname.startsWith(`${prefix}/`)) return index - i;
  }
  return null;
}
