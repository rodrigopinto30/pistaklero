const PLACEHOLDER_ORIGIN = "http://placeholder.invalid";

/**
 * Devuelve `value` solo si es una ruta relativa de este sitio; si no, `fallback`.
 * Evita redirecciones abiertas (OWASP A01): `?next=https://phishing.com` o `//phishing.com` no pasan.
 */
export function safeNextPath(value: unknown, fallback: string): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 512) return fallback;
  if (!value.startsWith("/") || value.startsWith("//")) return fallback;
  // Barras invertidas y caracteres de control: algunos navegadores los interpretan como "//".
  if (/[\\\u0000-\u001f\u007f]/.test(value)) return fallback;

  try {
    const url = new URL(value, PLACEHOLDER_ORIGIN);
    if (url.origin !== PLACEHOLDER_ORIGIN) return fallback;
    const safe = `${url.pathname}${url.search}${url.hash}`;
    // Al normalizar se resuelven los segmentos de punto ("/.//host" queda "//host"): se vuelve a mirar lo que sale.
    if (safe.startsWith("//") || safe.startsWith("/\\")) return fallback;
    return safe;
  } catch {
    return fallback;
  }
}

/** ¿Es una ruta de la API? También cuando viene escrita con códigos (`/%61pi/…`); si no se puede leer, se la trata como API. */
function isApiPath(pathname: string): boolean {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return true;
  }
  return decoded === "/api" || decoded.startsWith("/api/");
}

/**
 * Como `safeNextPath`, pero solo páginas: una ruta de la API (aceptar una invitación, confirmar un enlace) hace algo al
 * abrirse y no es un destino al que llevar a alguien desde una pantalla de ingreso o de bienvenida.
 */
export function safePagePath(value: unknown, fallback: string): string {
  const safe = safeNextPath(value, fallback);
  return isApiPath(new URL(safe, PLACEHOLDER_ORIGIN).pathname) ? fallback : safe;
}

/**
 * Adónde va una cuenta con sesión pero sin el alta terminada que venía de `next` (ya validado con `safeNextPath`):
 * a la bienvenida, que recuerda esa página y vuelve ahí al terminar. Es la única regla: la usan el ingreso por
 * contraseña, Google y los enlaces, y también las pantallas de ingreso y de registro abiertas con la sesión ya iniciada.
 *
 * - La bienvenida con el rol elegido en el registro (`?role=…`) se conserva tal cual.
 * - El inicio (`home`, con o sin barra final, o `/`) es el destino por defecto: no hay nada que recordar.
 * - Una ruta de la API (aceptar una invitación, confirmar un enlace) nunca se dispara desde un enlace de ingreso.
 */
export function welcomePathFor(next: string, welcome: string, home: string): string {
  const { pathname, search } = new URL(next, PLACEHOLDER_ORIGIN);
  if (pathname === welcome) return next;
  if (isApiPath(pathname)) return welcome;
  const bare = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (!search && (bare === "/" || bare === home)) return welcome;
  return `${welcome}?${new URLSearchParams({ next })}`;
}

