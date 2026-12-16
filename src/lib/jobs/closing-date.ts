/*
 * La fecha de cierre de una oferta es opcional y sin tope. En la base, "sin fecha" es 'infinity': así todo
 * lo que compara valid_through > now() la cuenta como abierta sin casos especiales.
 */
export const NO_CLOSING_DATE = "infinity";
/** El día elegido cierra al terminar ese día en Argentina (y así se muestra). */
export const CLOSING_TIME_ZONE = "America/Argentina/Buenos_Aires";

const isoDay = new Intl.DateTimeFormat("en-CA", { timeZone: CLOSING_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

export const hasClosingDate = (validThrough: string) => validThrough !== NO_CLOSING_DATE;

/** Hoy, "2026-12-16". */
export const today = (now = new Date()) => isoDay.format(now);

/** Lo del formulario ("2026-12-31" o vacío) → lo que guarda la base. */
export const toValidThrough = (day?: string) => (day ? `${day}T23:59:59-03:00` : NO_CLOSING_DATE);

/** Lo guardado → el valor del campo de fecha (vacío si no tiene). */
export const closingDay = (validThrough: string) => (hasClosingDate(validThrough) ? isoDay.format(new Date(validThrough)) : "");
