/*
 * Horario de trabajo de una oferta: de qué hora a qué hora, en la zona horaria que eligió la empresa, y
 * cómo se ve para quien mira desde otra zona. Las horas se guardan como "HH:MM".
 */

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

export const isClock = (value: string) => CLOCK.test(value);

/** Lo que devuelve la base ("09:00:00") → "09:00". */
export const toClock = (value: string | null | undefined) => (value ? value.slice(0, 5) : null);

const pad = (value: number) => String(value).padStart(2, "0");

/** La fecha y la hora de pared que marca un instante en una zona. */
function wall(zone: string, ms: number) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    })
      .formatToParts(ms)
      .map((part) => [part.type, Number(part.value)])
  );
  return { year: parts.year, month: parts.month, day: parts.day, hour: parts.hour % 24, minute: parts.minute, second: parts.second };
}

/** Cuánto se adelanta (o atrasa) la hora de pared de la zona respecto de UTC en ese instante. */
function offsetMs(zone: string, ms: number) {
  const w = wall(zone, ms);
  return Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second) - Math.floor(ms / 1000) * 1000;
}

/**
 * La misma hora, vista desde otra zona: "09:00" en Buenos Aires es "13:00" en Madrid. Se calcula con el día
 * de `now` (así cuenta el horario de verano de hoy). `dayShift` dice si allá es otro día (-1: el anterior, 1: el siguiente).
 */
export function convertClock(clock: string, from: string, to: string, now = new Date()) {
  const [hour, minute] = clock.split(":").map(Number);
  const today = wall(from, now.getTime());
  const guess = Date.UTC(today.year, today.month - 1, today.day, hour, minute);
  // Dos pasadas: la diferencia con UTC se mide en el instante buscado, que puede caer del otro lado de un cambio de hora.
  const utc = guess - offsetMs(from, guess - offsetMs(from, guess));
  const there = wall(to, utc);
  const dayShift = Math.round((Date.UTC(there.year, there.month - 1, there.day) - Date.UTC(today.year, today.month - 1, today.day)) / 86_400_000);
  return { clock: `${pad(there.hour)}:${pad(there.minute)}`, dayShift };
}

/** "09:00" → "09:00" en español y "9:00 AM" en inglés. */
export function formatClock(clock: string, locale: string) {
  const [hour, minute] = clock.split(":").map(Number);
  return new Intl.DateTimeFormat(locale, { hour: locale.startsWith("en") ? "numeric" : "2-digit", minute: "2-digit", timeZone: "UTC" }).format(Date.UTC(2000, 0, 1, hour, minute));
}

/** "09:00 – 18:00" (con espacios que no se parten, así el rango no se corta en dos renglones). */
export const formatHours = (start: string, end: string, locale: string) => `${formatClock(start, locale)}\u00A0–\u00A0${formatClock(end, locale)}`;
