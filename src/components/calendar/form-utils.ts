import { localDayKey, parseDayKey } from "@/lib/calendar/dates";

export const pad = (value: number) => String(value).padStart(2, "0");
export const timeOf = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

/** La fecha y la hora que escribió la persona, como un instante en la zona de este navegador (o null si falta algo). */
export function toLocal(date: string, time: string): Date | null {
  if (!parseDayKey(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const value = new Date(`${date}T${time}:00`);
  return Number.isNaN(value.getTime()) ? null : value;
}

/** El primer y el último día que se puede elegir para una reunión con invitación: hoy y dentro de un año (hora de este navegador). */
export function dateBounds(): { min: string; max: string } {
  const now = new Date();
  const last = new Date(now);
  last.setDate(last.getDate() + 365);
  return { min: localDayKey(now), max: localDayKey(last) };
}
