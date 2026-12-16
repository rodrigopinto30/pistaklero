/**
 * Postulación en otro sitio que quedó por confirmar ("¿Te postulaste?"). Se guarda en el navegador (no
 * en la pestaña): así se pregunta aunque la persona vuelva abriendo Pistaklero de nuevo, por ejemplo en
 * un celular que descartó la pestaña. Lleva la cuenta: a otra, en el mismo navegador, no se le pregunta.
 * Sin sesión (`userId` null) la toma quien ingrese después, y dura menos.
 */
export type PendingExternal = { jobId: string; title: string; company: string; at: number; userId: string | null };
/** Con "Sí" dicho sin sesión: a la espera de que ingrese. */
export type ConfirmedExternal = { jobId: string; title: string; at: number };

export const PENDING_EXTERNAL_KEY = "pistaklero:external-apply";
/** Pasado este tiempo ya no se pregunta. */
export const PENDING_EXTERNAL_MS = 7 * 24 * 60 * 60 * 1000;
export const PENDING_GUEST_MS = 24 * 60 * 60 * 1000;
export const CONFIRMED_EXTERNAL_KEY = "pistaklero:external-applied";
/** Lo confirmado sin sesión lo anota quien ingrese enseguida: poco margen, por las computadoras compartidas. */
export const CONFIRMED_EXTERNAL_MS = 60 * 60 * 1000;

export function readPendingExternal(userId: string | null): PendingExternal | null {
  try {
    const raw = window.localStorage.getItem(PENDING_EXTERNAL_KEY);
    const saved = raw ? (JSON.parse(raw) as PendingExternal) : null;
    if (!saved || (saved.userId !== null && saved.userId !== userId)) return null;
    if (Date.now() - saved.at > (saved.userId ? PENDING_EXTERNAL_MS : PENDING_GUEST_MS)) {
      writePendingExternal(null);
      return null;
    }
    return saved;
  } catch {
    return null;
  }
}

export function writePendingExternal(value: PendingExternal | null) {
  try {
    if (value) window.localStorage.setItem(PENDING_EXTERNAL_KEY, JSON.stringify(value));
    else window.localStorage.removeItem(PENDING_EXTERNAL_KEY);
  } catch {
    // Sin almacenamiento (modo privado estricto): no se pregunta; queda "Ya me postulé" en la oferta.
  }
}

export function readConfirmedExternal(): ConfirmedExternal[] {
  try {
    const saved = JSON.parse(window.localStorage.getItem(CONFIRMED_EXTERNAL_KEY) ?? "[]") as ConfirmedExternal[];
    return saved.filter((item) => Date.now() - item.at <= CONFIRMED_EXTERNAL_MS);
  } catch {
    return [];
  }
}

/** Reemplaza la lista (van aparte de la pendiente: otro clic no las pisa). */
export function writeConfirmedExternal(items: ConfirmedExternal[]) {
  try {
    if (items.length > 0) window.localStorage.setItem(CONFIRMED_EXTERNAL_KEY, JSON.stringify(items));
    else window.localStorage.removeItem(CONFIRMED_EXTERNAL_KEY);
  } catch {
    // Sin almacenamiento: queda "Ya me postulé" en la oferta.
  }
}

export const confirmExternal = ({ jobId, title, at }: ConfirmedExternal) =>
  writeConfirmedExternal([...readConfirmedExternal().filter((item) => item.jobId !== jobId), { jobId, title, at }]);

/** Al salir o borrar la cuenta no queda nada en el navegador. */
export function forgetExternal() {
  writePendingExternal(null);
  writeConfirmedExternal([]);
}
