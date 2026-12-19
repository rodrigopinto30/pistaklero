/*
 * Fechas del calendario.
 *
 * Un día del calendario viaja como texto AAAA-MM-DD ("clave de día"), sin zona horaria: sumar días o armar un mes da lo
 * mismo en cualquier parte del mundo. Solo las horas de los eventos dependen de la zona de quien mira (ver events.ts).
 */

export type DayKey = string;

export const VIEWS = ["month", "week", "day", "agenda"] as const;
export type CalendarView = (typeof VIEWS)[number];

/** Cómo se escribe cada vista en la dirección (?vista=mes). */
export const VIEW_PARAM: Record<CalendarView, string> = { month: "mes", week: "semana", day: "dia", agenda: "agenda" };

/** La vista que pide la dirección; si no entiende, el mes. */
export function viewFromParam(value: unknown): CalendarView {
  return VIEWS.find((view) => VIEW_PARAM[view] === value) ?? "month";
}

/** Cuántos días muestra la agenda a partir de la fecha elegida. */
export const AGENDA_DAYS = 30;

const DAY_MS = 86_400_000;
const KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** La clave si es una fecha real entre 1900 y 2100; si no, null. */
export function parseDayKey(value: unknown): DayKey | null {
  if (typeof value !== "string") return null;
  const match = KEY.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (year < 1900 || year > 2100) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? value : null;
}

/** Medianoche UTC de ese día, en milisegundos. */
export function dayStartUtc(key: DayKey): number {
  const [year, month, day] = key.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

export function keyOfUtc(ms: number): DayKey {
  return new Date(ms).toISOString().slice(0, 10);
}

/** El día de hoy en el reloj del navegador (o del servidor, si se llama allá: ahí es solo una aproximación). */
export function localDayKey(date: Date): DayKey {
  const [year, month, day] = [date.getFullYear(), date.getMonth() + 1, date.getDate()];
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** El día de hoy según el reloj UTC (el del servidor, que no sabe la zona de la persona). */
export function utcTodayKey(): DayKey {
  return keyOfUtc(Date.now());
}

export function addDays(key: DayKey, days: number): DayKey {
  return keyOfUtc(dayStartUtc(key) + days * DAY_MS);
}

/** Suma meses; si el día no existe en el mes de llegada (31 de enero + 1 mes) queda el último día de ese mes. */
export function addMonths(key: DayKey, months: number): DayKey {
  const [year, month, day] = key.split("-").map(Number);
  const index = year * 12 + (month - 1) + months;
  const [nextYear, nextMonth] = [Math.floor(index / 12), index % 12];
  const lastDay = new Date(Date.UTC(nextYear, nextMonth + 1, 0)).getUTCDate();
  return keyOfUtc(Date.UTC(nextYear, nextMonth, Math.min(day, lastDay)));
}

export function daysBetween(from: DayKey, to: DayKey): number {
  return Math.round((dayStartUtc(to) - dayStartUtc(from)) / DAY_MS);
}

/** 0 = domingo … 6 = sábado. */
export function dayOfWeek(key: DayKey): number {
  return new Date(dayStartUtc(key)).getUTCDay();
}

export type WeekStart = 0 | 1;

/** Lunes en español, domingo en inglés (como suele verse en cada lugar). */
export function weekStartFor(locale: string): WeekStart {
  return locale === "en" ? 0 : 1;
}

export function startOfWeek(key: DayKey, weekStart: WeekStart): DayKey {
  return addDays(key, -((dayOfWeek(key) - weekStart + 7) % 7));
}

export function weekDays(key: DayKey, weekStart: WeekStart): DayKey[] {
  const first = startOfWeek(key, weekStart);
  return Array.from({ length: 7 }, (_, i) => addDays(first, i));
}

export function monthStart(key: DayKey): DayKey {
  return `${key.slice(0, 8)}01`;
}

/** Las seis semanas que muestra el mes de esa fecha (siempre 42 días: la grilla no cambia de alto de un mes a otro). */
export function monthGrid(key: DayKey, weekStart: WeekStart): DayKey[] {
  const first = startOfWeek(monthStart(key), weekStart);
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
}

/** Los días que cubre una vista: de `from` (incluido) a `to` (excluido). */
export type DayRange = { from: DayKey; to: DayKey };

export function visibleRange(view: CalendarView, key: DayKey, weekStart: WeekStart): DayRange {
  switch (view) {
    case "month": {
      const grid = monthGrid(key, weekStart);
      return { from: grid[0], to: addDays(grid[41], 1) };
    }
    case "week": {
      const first = startOfWeek(key, weekStart);
      return { from: first, to: addDays(first, 7) };
    }
    case "day":
      return { from: key, to: addDays(key, 1) };
    case "agenda":
      return { from: key, to: addDays(key, AGENDA_DAYS) };
  }
}

/**
 * Los instantes entre los que hay que pedir eventos para cubrir esos días en cualquier zona horaria: un día de
 * calendario empieza entre 14 horas antes y 12 horas después de su medianoche UTC. Sobra un día de cada lado (da lo
 * mismo, después se ubican por la fecha local de cada uno).
 */
export function fetchWindow(range: DayRange): { from: string; to: string } {
  return { from: new Date(dayStartUtc(range.from) - DAY_MS).toISOString(), to: new Date(dayStartUtc(range.to) + DAY_MS).toISOString() };
}

/** A qué fecha pasa la vista al ir hacia atrás (-1) o adelante (1). */
export function shiftAnchor(view: CalendarView, key: DayKey, direction: -1 | 1): DayKey {
  switch (view) {
    case "month":
      return addMonths(key, direction);
    case "week":
      return addDays(key, 7 * direction);
    case "day":
      return addDays(key, direction);
    case "agenda":
      return addDays(key, AGENDA_DAYS * direction);
  }
}

/** Un día de calendario escrito en el idioma de la persona (sin zona: es una fecha, no un instante). */
export function formatDay(key: DayKey, locale: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(dayStartUtc(key));
}

/** Título de lo que se está viendo: "diciembre de 2026", "14 – 20 dic 2026", un día entero o "Desde el …". */
export function periodTitle(view: CalendarView, key: DayKey, locale: string, weekStart: WeekStart, since: string): string {
  switch (view) {
    case "month":
      return formatDay(key, locale, { month: "long", year: "numeric" });
    case "week": {
      const days = weekDays(key, weekStart);
      return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).formatRange(dayStartUtc(days[0]), dayStartUtc(days[6]));
    }
    case "day":
      return formatDay(key, locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    case "agenda":
      return `${since} ${formatDay(key, locale, { day: "numeric", month: "long", year: "numeric" })}`;
  }
}
