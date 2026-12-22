import { z } from "zod";
import { type CalendarEvent, eventFields, type InvitationStatus } from "@/lib/calendar/events";
import { dbErrorCode, type FormErrorCode, normalizeNewlines } from "@/lib/forms";
import { canonicalTimeZone } from "@/lib/timezones";

/** Lo más largo que dura una reunión con invitación, y lo más lejos que se puede agendar (lo mismo que pide la base). */
export const MEETING_MAX_MS = 8 * 3_600_000;
export const MEETING_MAX_AHEAD_MS = 366 * 86_400_000;

/**
 * Lo que manda la pantalla Postulantes al agendar una reunión con quien se postuló. Reutiliza los campos del evento
 * (título, notas privadas, lugar, enlace https, instantes y zona); el tipo siempre es «Reunión» y nunca es de todo el día.
 * `message` es lo que le escribe a la persona (las notas son solo de la empresa).
 */
export const meetingInputSchema = eventFields
  .pick({ title: true, description: true, location: true, meetingUrl: true, startsAt: true, endsAt: true, timezone: true })
  .extend({
    applicationId: z.uuid(),
    message: z.string().transform(normalizeNewlines).pipe(z.string().trim().max(500)),
  })
  .superRefine((value, context) => {
    const [start, end] = [Date.parse(value.startsAt), Date.parse(value.endsAt)];
    if (Number.isNaN(start) || Number.isNaN(end)) return;
    if (start <= Date.now()) context.addIssue({ code: "custom", path: ["startsAt"], message: "meeting_past" });
    else if (start > Date.now() + MEETING_MAX_AHEAD_MS) context.addIssue({ code: "custom", path: ["startsAt"], message: "meeting_far" });
    if (end <= start) context.addIssue({ code: "custom", path: ["endsAt"], message: "end_before_start" });
    else if (end - start > MEETING_MAX_MS) context.addIssue({ code: "custom", path: ["endsAt"], message: "invalid" });
    if (value.timezone && !canonicalTimeZone(value.timezone)) {
      context.addIssue({ code: "custom", path: ["timezone"], message: "invalid_timezone" });
    }
  });

export type MeetingInput = z.input<typeof meetingInputSchema>;

/** Lo que la persona le escribe a la empresa al rechazar (opcional; la base también lo limita a 500). */
export const declineMessageSchema = z.string().transform(normalizeNewlines).pipe(z.string().trim().max(500));

/** Una fila de `my_invited_events`: lo único que la persona invitada puede leer de la reunión de otra cuenta. */
export type InvitedRow = {
  invitation_id: string;
  status: "pending" | "accepted" | "declined" | "cancelled";
  event_id: string;
  title: string;
  location: string | null;
  meeting_url: string | null;
  all_day: boolean;
  starts_at: string;
  ends_at: string;
  timezone: string | null;
  message: string | null;
  organizer_name: string;
  company_name: string;
};

/**
 * La reunión a la que me invitaron, como evento de mi agenda. Nunca trae las notas privadas de la empresa (la base no
 * las devuelve) y el enlace viene vacío hasta que acepto.
 */
export function toInvitedEvent(row: InvitedRow): CalendarEvent {
  return {
    id: row.event_id,
    kind: "meeting",
    title: row.title,
    description: "",
    location: row.location ?? "",
    meetingUrl: row.meeting_url ?? "",
    allDay: row.all_day,
    startsAt: new Date(row.starts_at).toISOString(),
    endsAt: new Date(row.ends_at).toISOString(),
    timezone: row.timezone,
    invitation: {
      id: row.invitation_id,
      status: row.status === "accepted" ? "accepted" : "pending",
      message: row.message ?? "",
      organizerName: row.organizer_name,
      companyName: row.company_name,
    },
  };
}

/** Los errores que lanzan las funciones de reuniones (raise exception 'codigo'), como código que la pantalla traduce. */
export function meetingErrorCode(error: { message?: string; code?: string } | null): FormErrorCode {
  switch (error?.message) {
    case "unavailable":
      return "unavailable";
    case "expired":
      return "meeting_passed";
    case "not_found":
      return "not_found";
    default:
      return dbErrorCode(error);
  }
}

export type NextMeeting = { status: "pending" | "accepted" | "declined"; startsAt: string };

/**
 * La próxima reunión de una postulación, vista por quien la organizó: la futura que espera respuesta o ya aceptó; si
 * solo hay rechazadas, la más próxima de ellas. Las canceladas y las que ya pasaron no cuentan.
 */
export function nextMeeting(
  invitations: { status: InvitationStatus; calendar_events: { starts_at: string } | null }[],
  now: number = Date.now()
): NextMeeting | null {
  const upcoming = invitations
    .flatMap((invitation) =>
      invitation.calendar_events && invitation.status !== "cancelled" && Date.parse(invitation.calendar_events.starts_at) > now
        ? [{ status: invitation.status, startsAt: invitation.calendar_events.starts_at }]
        : []
    )
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  return upcoming.find((meeting) => meeting.status !== "declined") ?? upcoming[0] ?? null;
}

/** Si la reunión ya empezó (desde ahí ya no se puede responder). */
export function hasStarted(startsAt: string, now: number = Date.now()): boolean {
  return Date.parse(startsAt) <= now;
}
