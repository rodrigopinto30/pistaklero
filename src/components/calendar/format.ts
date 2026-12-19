import type { CalendarEvent } from "@/lib/calendar/events";

const DAY_MS = 86_400_000;

/** La hora de un instante en el reloj de este navegador ("13:00", o "1:00 PM" en inglés). */
export function formatTime(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

/** La hora entera de la grilla (0 a 23) para el margen izquierdo. */
export function formatHourLabel(hour: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(Date.UTC(2024, 0, 1, hour));
}

/** "13:00 – 14:00" o "Todo el día": lo que va junto al título en las listas. */
export function formatSpan(event: CalendarEvent, locale: string, allDay: string): string {
  if (event.allDay) return allDay;
  const start = formatTime(event.startsAt, locale);
  return Date.parse(event.endsAt) > Date.parse(event.startsAt) ? `${start} – ${formatTime(event.endsAt, locale)}` : start;
}

/** Cuándo es, completo: "sábado, 19 de diciembre de 2026, 10:00 – 11:00" o la fecha (o el rango de fechas) y "Todo el día". */
export function formatWhen(event: CalendarEvent, locale: string, allDay: string): string {
  const [start, end] = [Date.parse(event.startsAt), Date.parse(event.endsAt)];
  if (event.allDay) {
    // Las fechas de un evento de todo el día son fijas (UTC): se muestran iguales en cualquier zona.
    const format = new Intl.DateTimeFormat(locale, { dateStyle: "full", timeZone: "UTC" });
    const last = end - DAY_MS;
    return `${last > start ? format.formatRange(start, last) : format.format(start)} · ${allDay}`;
  }
  const format = new Intl.DateTimeFormat(locale, { dateStyle: "full", timeStyle: "short" });
  return end > start ? format.formatRange(start, end) : format.format(start);
}
