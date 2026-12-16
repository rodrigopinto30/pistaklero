/**
 * Postulación en otro sitio que quedó por confirmar ("¿Te postulaste?"). Se guarda en el navegador (no
 * en la pestaña): así se pregunta aunque la persona vuelva abriendo Pistaklero de nuevo, por ejemplo en
 * un celular que descartó la pestaña. Lleva la cuenta: a otra, en el mismo navegador, no se le pregunta.
 */
export type PendingExternal = { jobId: string; title: string; company: string; at: number; userId: string };

export const PENDING_EXTERNAL_KEY = "pistaklero:external-apply";
/** Pasado este tiempo ya no se pregunta. */
export const PENDING_EXTERNAL_MS = 7 * 24 * 60 * 60 * 1000;

export function readPendingExternal(userId: string): PendingExternal | null {
  try {
    const raw = window.localStorage.getItem(PENDING_EXTERNAL_KEY);
    const saved = raw ? (JSON.parse(raw) as PendingExternal) : null;
    if (!saved || saved.userId !== userId) return null;
    if (Date.now() - saved.at > PENDING_EXTERNAL_MS) {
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
