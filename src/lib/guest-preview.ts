/**
 * La muestra que ve un visitante (sin sesión) en Empleos, Empresas y Publicaciones: unas 2 filas nítidas y, debajo,
 * una zona difuminada de relleno con la invitación a ingresar.
 *
 * El servidor no sabe el ancho de la pantalla, así que pide siempre las tarjetas de la pantalla más ancha y el CSS
 * oculta las que no entran en 2 filas (en el celular, lo que entra en la pantalla). Es lógica pura y sin `server-only`
 * porque la usan componentes de servidor y los tests.
 */

/**
 * Disposición de la lista: "grid" (Empleos, grilla de hasta 3 columnas), "masonry" (Empresas y Publicaciones, columnas
 * intercaladas de hasta 4) o "masonry3" (Talento, intercaladas de hasta 3).
 */
export type PreviewLayout = "grid" | "masonry" | "masonry3";

/** Tarjetas reales que se piden por visitante: las de 2 filas en el ancho máximo de cada lista. */
export const GUEST_LIMIT: Record<PreviewLayout, number> = { grid: 6, masonry: 8, masonry3: 6 };

/** Tarjetas nítidas por ancho: celular 3 (una columna), tablet 4 (2 × 2), compu 6 (3 × 2) y pantalla ancha 8 (4 × 2). */
function sharpCards(layout: PreviewLayout) {
  return { base: 3, sm: 4, lg: 6, xl: layout === "masonry" ? 8 : 6 };
}

/**
 * Para la tarjeta número `index` (desde 0): la clase que la oculta en los anchos donde ya no entra en las 2 filas.
 * Las clases van completas en el texto para que Tailwind las encuentre.
 */
export function previewItemClass(index: number) {
  if (index < 3) return "";
  if (index === 3) return "max-sm:hidden";
  if (index < 6) return "max-lg:hidden";
  return "max-xl:hidden";
}

/**
 * Qué hay más allá de lo que se ve: `zoneClass` muestra u oculta (por ancho de pantalla) la zona difuminada y el aviso
 * que reemplaza al total de la lista. Se muestran donde falta contenido por ver: hay más resultados de los que se
 * piden, o algunos quedaron ocultos por no entrar en 2 filas. Nunca incluye el total: ese número es solo de quien ingresó.
 */
export function guestPreview(layout: PreviewLayout, returned: number, total: number) {
  const more = total > returned;
  const sharp = sharpCards(layout);
  const base = more || returned > sharp.base;
  const sm = more || returned > sharp.sm;
  const lg = more || returned > sharp.lg;
  const xl = more || returned > sharp.xl;
  const zoneClass = [base ? "block" : "hidden", sm ? "sm:block" : "sm:hidden", lg ? "lg:block" : "lg:hidden", xl ? "xl:block" : "xl:hidden"].join(" ");
  // Lo mismo para el aviso, que es una fila (ícono + texto): se muestra con `flex` en vez de `block`.
  const noteClass = [base ? "flex" : "hidden", sm ? "sm:flex" : "sm:hidden", lg ? "lg:flex" : "lg:hidden", xl ? "xl:flex" : "xl:hidden"].join(" ");
  return { zoneClass, noteClass, visible: base || sm || lg || xl };
}

export type SearchParams = Record<string, string | string[] | undefined>;

/**
 * A dónde vuelve el visitante después de ingresar: la misma lista con su búsqueda y sus filtros (sin `page`, que para él
 * no existe). Si quedara demasiado larga para el destino seguro (`safeNextPath`, 512), vuelve a la lista sin filtros.
 */
export function guestReturnPath(path: string, params: SearchParams) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === "page" || value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) query.append(key, item);
  }
  const full = query.size > 0 ? `${path}?${query}` : path;
  return full.length <= 500 ? full : path;
}
