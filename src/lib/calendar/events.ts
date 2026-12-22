import { z } from "zod";
import { type DayKey, addDays, dayStartUtc, keyOfUtc, localDayKey } from "@/lib/calendar/dates";
import { normalizeNewlines } from "@/lib/forms";
import { canonicalTimeZone } from "@/lib/timezones";

export const EVENT_KINDS = ["meeting", "reminder", "birthday", "other"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export type InvitationStatus = "pending" | "accepted" | "declined" | "cancelled";

/** Un evento tal como lo usa la pantalla (los instantes viajan en ISO; los textos vacíos son ""). */
export type CalendarEvent = {
  id: string;
  kind: EventKind;
  title: string;
  description: string;
  location: string;
  meetingUrl: string;
  allDay: boolean;
  startsAt: string;
  endsAt: string;
  timezone: string | null;
  /** Si soy la persona invitada: de quién es la reunión y qué respondí (el evento no es mío). */
  invitation?: { id: string; status: "pending" | "accepted"; message: string; organizerName: string; companyName: string };
  /** Si soy quien organiza: a quién invité y qué respondió. */
  guest?: { name: string; status: InvitationStatus; /** Lo que escribió al rechazar ("" si no escribió nada). */ reply: string };
};

/** Las columnas que se piden a la base (una sola lista para todas las consultas). */
export const EVENT_COLUMNS = "id, kind, title, description, location, meeting_url, all_day, starts_at, ends_at, timezone";

/** Lo mismo, con a quién se invitó (solo la agenda propia lo muestra; el panel rápido no lo necesita). */
export const EVENT_WITH_GUEST_COLUMNS = "id, kind, title, description, location, meeting_url, all_day, starts_at, ends_at, timezone, meeting_invitations(status, invitee_name, response_message)";

type EventRow = {
  id: string;
  kind: EventKind;
  title: string;
  description: string | null;
  location: string | null;
  meeting_url: string | null;
  all_day: boolean;
  starts_at: string;
  ends_at: string;
  timezone: string | null;
  meeting_invitations?: { status: InvitationStatus; invitee_name: string; response_message?: string | null }[] | null;
};

export function toEvent(row: EventRow): CalendarEvent {
  // La invitación que sigue en pie; si solo hay canceladas (la base las deja así al cerrar la postulación), se muestra
  // que se canceló: la reunión ya no tiene a nadie esperándola.
  const invited = row.meeting_invitations?.find((invitation) => invitation.status !== "cancelled") ?? row.meeting_invitations?.[0];
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    description: row.description ?? "",
    location: row.location ?? "",
    meetingUrl: row.meeting_url ?? "",
    allDay: row.all_day,
    startsAt: new Date(row.starts_at).toISOString(),
    endsAt: new Date(row.ends_at).toISOString(),
    timezone: row.timezone,
    ...(invited && { guest: { name: invited.invitee_name, status: invited.status, reply: invited.response_message ?? "" } }),
  };
}

/** ¿La reunión tiene una invitada que todavía importa? Con ella, editar vuelve a pedir respuesta y borrar le avisa. */
export const hasLiveGuest = (event: Pick<CalendarEvent, "guest">) => Boolean(event.guest && event.guest.status !== "cancelled");

/** La invitada la rechazó o se canceló: la reunión no va a pasar. */
export const isGuestOut = (event: Pick<CalendarEvent, "guest">) => event.guest?.status === "declined" || event.guest?.status === "cancelled";

/** Una reunión a la que me invitaron y todavía no respondí. */
export const isPendingInvitation = (event: Pick<CalendarEvent, "invitation">) => event.invitation?.status === "pending";

/** Los años que muestra el calendario (lo mismo que pide la base). */
const MIN_INSTANT = Date.UTC(1900, 0, 1);
const MAX_INSTANT = Date.UTC(2101, 0, 1);

/** Lo más largo que puede durar un evento (lo mismo que pide la base). */
const MAX_DURATION_MS = 31 * 86_400_000;
const DAY_MS = 86_400_000;

/**
 * Acepta "meet.google.com/abc" o "https://…" y devuelve siempre una dirección https en su forma normal (esquema y
 * dominio en minúsculas, acentos y espacios codificados); vacío = sin enlace.
 */
const meetingUrl = z
  .string()
  .trim()
  .max(500)
  .transform((value) => {
    if (value === "") return "";
    const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
    try {
      const url = new URL(candidate);
      if (url.protocol === "http:") url.protocol = "https:";
      return url.href;
    } catch {
      return candidate;
    }
  })
  .pipe(
    z.union([
      z.literal(""),
      z
        .url({ protocol: /^https$/, hostname: z.regexes.domain, error: "invalid_url" })
        .refine((value) => value.length <= 500 && /^https:\/\/[!-~]+$/.test(value), { error: "invalid_url" }),
    ])
  );

/**
 * Lo que manda la pantalla al guardar un evento. Las horas ya vienen como instantes (el navegador sabe la zona de la
 * persona; el servidor no). Los eventos de todo el día van de medianoche UTC a medianoche UTC, con el fin exclusivo.
 */
export const eventFields = z.object({
  id: z.uuid().optional(),
  title: z.string().trim().min(1).max(120),
  kind: z.enum(EVENT_KINDS),
  description: z.string().transform(normalizeNewlines).pipe(z.string().trim().max(2000)),
  location: z.string().trim().max(200),
  meetingUrl,
  allDay: z.boolean(),
  startsAt: z.iso.datetime({ offset: true, error: "invalid_date" }),
  endsAt: z.iso.datetime({ offset: true, error: "invalid_date" }),
  timezone: z.string().max(64).optional(),
});

export const eventInputSchema = eventFields.superRefine((value, context) => {
  const [start, end] = [Date.parse(value.startsAt), Date.parse(value.endsAt)];
  if (Number.isNaN(start) || Number.isNaN(end)) return;
  if (start < MIN_INSTANT || start > MAX_INSTANT) context.addIssue({ code: "custom", path: ["startsAt"], message: "invalid_date" });
  if (end < MIN_INSTANT || end > MAX_INSTANT) context.addIssue({ code: "custom", path: ["endsAt"], message: "invalid_date" });
  if (end < start) context.addIssue({ code: "custom", path: ["endsAt"], message: "end_before_start" });
  else if (end - start > MAX_DURATION_MS) context.addIssue({ code: "custom", path: ["endsAt"], message: "invalid" });
  if (value.allDay && (start % DAY_MS !== 0 || end % DAY_MS !== 0 || end <= start)) {
    context.addIssue({ code: "custom", path: ["endsAt"], message: "invalid_date" });
  }
  if (value.timezone && !canonicalTimeZone(value.timezone)) {
    context.addIssue({ code: "custom", path: ["timezone"], message: "invalid_timezone" });
  }
});

export type EventInput = z.input<typeof eventInputSchema>;

/** Una sola lista de los instantes de un evento, según sea de todo el día o con hora. */
function bounds(event: Pick<CalendarEvent, "allDay" | "startsAt" | "endsAt">) {
  return { start: Date.parse(event.startsAt), end: Date.parse(event.endsAt) };
}

/**
 * Los días de calendario que toca un evento. Los de todo el día son fechas fijas (la misma en todas partes); los que
 * tienen hora se ubican con la zona de este navegador.
 */
export function eventDays(event: CalendarEvent): DayKey[] {
  const { start, end } = bounds(event);
  if (event.allDay) {
    const first = keyOfUtc(start);
    const last = keyOfUtc(Math.max(start, end - 1));
    return daysFrom(first, last);
  }
  const first = localDayKey(new Date(start));
  // Un evento que termina justo a medianoche no toca el día siguiente.
  const last = localDayKey(new Date(Math.max(start, end > start ? end - 1 : end)));
  return daysFrom(first, last);
}

function daysFrom(first: DayKey, last: DayKey): DayKey[] {
  const days: DayKey[] = [];
  // Tope de seguridad: ningún evento dura más de 31 días.
  for (let key = first; key <= last && days.length <= 32; key = addDays(key, 1)) days.push(key);
  return days;
}

/** Orden en el que se muestran: primero los de todo el día, después por hora y por título. */
export function compareEvents(a: CalendarEvent, b: CalendarEvent): number {
  if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
  return Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.title.localeCompare(b.title);
}

/** Los eventos de cada día (un evento largo aparece en todos los días que toca). */
export function groupByDay(events: CalendarEvent[]): Map<DayKey, CalendarEvent[]> {
  const groups = new Map<DayKey, CalendarEvent[]>();
  for (const event of [...events].sort(compareEvents)) {
    for (const day of eventDays(event)) {
      const list = groups.get(day);
      if (list) list.push(event);
      else groups.set(day, [event]);
    }
  }
  return groups;
}

/** Minutos desde la medianoche local que ocupa un evento con hora en ese día (recortado a las 0:00 y las 24:00). */
export function minutesInDay(event: CalendarEvent, key: DayKey): { start: number; end: number } {
  const { start, end } = bounds(event);
  const [year, month, day] = key.split("-").map(Number);
  const dayStart = new Date(year, month - 1, day).getTime();
  const dayEnd = new Date(year, month - 1, day + 1).getTime();
  const from = Math.max(start, dayStart);
  const to = Math.min(Math.max(end, start), dayEnd);
  return { start: Math.round((from - dayStart) / 60_000), end: Math.round((to - dayStart) / 60_000) };
}

/** Un bloque de la grilla horaria (en minutos) con la columna que le toca cuando se superponen. */
export type Block = { id: string; start: number; end: number };
export type PlacedBlock = Block & { column: number; columns: number };

/** Alto mínimo en minutos para que un evento corto o sin duración se pueda tocar (y se acomode al lado de otros). */
export const MIN_BLOCK_MINUTES = 30;

/**
 * Reparte en columnas los eventos que se superponen en un día: cada grupo de eventos encadenados comparte el ancho,
 * y cada uno ocupa la primera columna libre (como Google Calendar).
 */
export function layoutBlocks(blocks: Block[]): PlacedBlock[] {
  const sorted = blocks
    .map((block) => ({ ...block, end: Math.max(block.end, block.start + MIN_BLOCK_MINUTES) }))
    .sort((a, b) => a.start - b.start || b.end - a.end);
  const placed: PlacedBlock[] = [];
  let group: PlacedBlock[] = [];
  let groupEnd = -1;
  let columnEnds: number[] = [];

  const closeGroup = () => {
    for (const item of group) item.columns = columnEnds.length;
    placed.push(...group);
    group = [];
    columnEnds = [];
  };

  for (const block of sorted) {
    if (group.length > 0 && block.start >= groupEnd) closeGroup();
    let column = columnEnds.findIndex((end) => end <= block.start);
    if (column === -1) column = columnEnds.length;
    columnEnds[column] = block.end;
    group.push({ ...block, column, columns: 1 });
    groupEnd = Math.max(groupEnd, block.end);
  }
  closeGroup();
  return placed;
}

/** Cuántos días dura un evento de todo el día (para mostrarlo y ordenarlo). */
export function allDaySpan(event: CalendarEvent): number {
  const { start, end } = bounds(event);
  return Math.max(1, Math.round((end - start) / DAY_MS));
}

/** El instante (ISO) de las 0:00 UTC de una fecha. */
export function utcMidnight(key: DayKey): string {
  return new Date(dayStartUtc(key)).toISOString();
}
