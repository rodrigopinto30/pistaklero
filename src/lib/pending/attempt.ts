/*
 * Un "intento de ingreso" empieza cuando alguien sin sesión toca «me gusta» o «guardar»: se lo lleva a ingresar y la
 * acción queda anotada. Esa acción es de ESE intento. Para no confundirla con otro ingreso posterior (por otra oferta,
 * por el botón del encabezado, otro día), el intento lleva un identificador al azar dentro del `next` de la pantalla
 * de ingreso: viaja solo por todos los caminos (contraseña, Google, registro, código, bienvenida) y la cookie guarda
 * el mismo. Al ingresar, la acción solo se hace si coinciden; si no, se descarta.
 */
const PLACEHOLDER_ORIGIN = "http://placeholder.invalid";
export const ATTEMPT_PARAM = "pendiente";

/** `path` con el identificador del intento agregado a su consulta. */
export function withAttempt(path: string, attempt: string): string {
  const url = new URL(path, PLACEHOLDER_ORIGIN);
  url.searchParams.set(ATTEMPT_PARAM, attempt);
  return `${url.pathname}${url.search}${url.hash}`;
}

function paramOf(path: string, name: string): string | null {
  try {
    return new URL(path, PLACEHOLDER_ORIGIN).searchParams.get(name);
  } catch {
    return null;
  }
}

/** El intento que lleva `next`: directo, o dentro del `next` de la bienvenida (desde el registro la página de origen va ahí). */
export function attemptOf(next: string): string | null {
  const direct = paramOf(next, ATTEMPT_PARAM);
  if (direct) return direct;
  const inner = paramOf(next, "next");
  return inner ? paramOf(inner, ATTEMPT_PARAM) : null;
}

function stripFlat(path: string): string {
  try {
    const url = new URL(path, PLACEHOLDER_ORIGIN);
    if (!url.searchParams.has(ATTEMPT_PARAM)) return path;
    url.searchParams.delete(ATTEMPT_PARAM);
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return path;
  }
}

/** `next` sin el identificador (ni siquiera dentro del `next` de la bienvenida): es solo para reconocer el intento, no para mostrarse ni para ir ahí. */
export function withoutAttempt(next: string): string {
  const outer = stripFlat(next);
  const inner = paramOf(outer, "next");
  if (!inner || !inner.includes(ATTEMPT_PARAM)) return outer;
  const url = new URL(outer, PLACEHOLDER_ORIGIN);
  url.searchParams.set("next", stripFlat(inner));
  return `${url.pathname}${url.search}${url.hash}`;
}
