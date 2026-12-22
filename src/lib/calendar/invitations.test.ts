import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { declineMessageSchema, type InvitedRow, meetingErrorCode, meetingInputSchema, nextMeeting, toInvitedEvent } from "./invitations";
import { toEvent } from "./events";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.parse("2026-12-22T15:00:00.000Z");

const input = {
  applicationId: "0b9f0b0e-3f4a-4a52-9a8e-1f6c2d9b7a11",
  title: "Entrevista",
  description: "",
  location: "",
  meetingUrl: "",
  startsAt: new Date(NOW + 2 * DAY).toISOString(),
  endsAt: new Date(NOW + 2 * DAY + HOUR).toISOString(),
  message: "",
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe("meetingInputSchema", () => {
  it("acepta una reunión futura de una hora", () => {
    expect(meetingInputSchema.safeParse(input).success).toBe(true);
  });

  it("el inicio tiene que ser futuro y no pasar de un año", () => {
    const past = meetingInputSchema.safeParse({ ...input, startsAt: new Date(NOW - HOUR).toISOString(), endsAt: new Date(NOW).toISOString() });
    expect(past.error?.issues[0]).toMatchObject({ path: ["startsAt"], message: "meeting_past" });
    const far = meetingInputSchema.safeParse({ ...input, startsAt: new Date(NOW + 400 * DAY).toISOString(), endsAt: new Date(NOW + 400 * DAY + HOUR).toISOString() });
    expect(far.error?.issues[0]).toMatchObject({ path: ["startsAt"], message: "meeting_far" });
  });

  it("el fin va después del inicio y la reunión dura hasta 8 horas", () => {
    const before = meetingInputSchema.safeParse({ ...input, endsAt: new Date(NOW + DAY).toISOString() });
    expect(before.error?.issues[0]).toMatchObject({ path: ["endsAt"], message: "end_before_start" });
    const same = meetingInputSchema.safeParse({ ...input, endsAt: input.startsAt });
    expect(same.error?.issues[0]).toMatchObject({ path: ["endsAt"], message: "end_before_start" });
    const start = NOW + 2 * DAY;
    expect(meetingInputSchema.safeParse({ ...input, endsAt: new Date(start + 8 * HOUR).toISOString() }).success).toBe(true);
    expect(meetingInputSchema.safeParse({ ...input, endsAt: new Date(start + 8 * HOUR + 60_000).toISOString() }).success).toBe(false);
  });

  it("el enlace se normaliza a https y el mensaje tiene hasta 500 caracteres", () => {
    expect(meetingInputSchema.parse({ ...input, meetingUrl: "meet.google.com/abc" }).meetingUrl).toBe("https://meet.google.com/abc");
    expect(meetingInputSchema.safeParse({ ...input, meetingUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(meetingInputSchema.safeParse({ ...input, message: "a".repeat(500) }).success).toBe(true);
    expect(meetingInputSchema.safeParse({ ...input, message: "a".repeat(501) }).success).toBe(false);
    expect(meetingInputSchema.parse({ ...input, message: "uno\r\ndos" }).message).toBe("uno\ndos");
  });

  it("pide un título, una postulación (uuid) y una zona válida", () => {
    expect(meetingInputSchema.safeParse({ ...input, title: "   " }).success).toBe(false);
    expect(meetingInputSchema.safeParse({ ...input, applicationId: "no-es-uuid" }).success).toBe(false);
    expect(meetingInputSchema.safeParse({ ...input, timezone: "Mala; zona" }).success).toBe(false);
    expect(meetingInputSchema.safeParse({ ...input, timezone: "America/Argentina/Buenos_Aires" }).success).toBe(true);
  });

  it("no deja pasar el tipo ni «todo el día»: la reunión siempre es una reunión con hora", () => {
    const parsed = meetingInputSchema.parse({ ...input, kind: "birthday", allDay: true } as typeof input);
    expect(parsed).not.toHaveProperty("kind");
    expect(parsed).not.toHaveProperty("allDay");
  });
});

describe("toInvitedEvent", () => {
  const row: InvitedRow = {
    invitation_id: "i1",
    status: "pending",
    event_id: "e1",
    title: "Entrevista",
    location: null,
    meeting_url: null,
    all_day: false,
    starts_at: "2026-12-24T13:00:00+00:00",
    ends_at: "2026-12-24T14:00:00+00:00",
    timezone: null,
    message: null,
    organizer_name: "Rita Reclutadora",
    company_name: "Acme",
  };

  it("es una reunión de la agenda, sin notas privadas y con la invitación pendiente", () => {
    const event = toInvitedEvent(row);
    expect(event).toMatchObject({ id: "e1", kind: "meeting", description: "", location: "", meetingUrl: "", startsAt: "2026-12-24T13:00:00.000Z" });
    expect(event.invitation).toEqual({ id: "i1", status: "pending", message: "", organizerName: "Rita Reclutadora", companyName: "Acme" });
  });

  it("al aceptar trae el enlace", () => {
    const event = toInvitedEvent({ ...row, status: "accepted", meeting_url: "https://meet.example.com/abc", message: "Hola" });
    expect(event.meetingUrl).toBe("https://meet.example.com/abc");
    expect(event.invitation).toMatchObject({ status: "accepted", message: "Hola" });
  });
});

describe("toEvent con invitada", () => {
  const row = { id: "e1", kind: "meeting" as const, title: "Entrevista", description: null, location: null, meeting_url: null, all_day: false, starts_at: "2026-12-24T13:00:00+00:00", ends_at: "2026-12-24T14:00:00+00:00", timezone: null };

  it("muestra a quién se invitó y qué respondió", () => {
    expect(toEvent({ ...row, meeting_invitations: [{ status: "accepted", invitee_name: "Ana Candidata" }] }).guest).toEqual({ name: "Ana Candidata", status: "accepted", reply: "" });
  });

  it("lleva lo que escribió al rechazar", () => {
    const declined = { status: "declined" as const, invitee_name: "Ana Candidata", response_message: "No puedo ese día." };
    expect(toEvent({ ...row, meeting_invitations: [declined] }).guest).toEqual({ name: "Ana Candidata", status: "declined", reply: "No puedo ese día." });
  });

  it("sin invitación no hay invitada, y una cancelada se muestra como cancelada", () => {
    expect(toEvent(row).guest).toBeUndefined();
    expect(toEvent({ ...row, meeting_invitations: [] }).guest).toBeUndefined();
    expect(toEvent({ ...row, meeting_invitations: [{ status: "cancelled", invitee_name: "Ana Candidata" }] }).guest).toEqual({ name: "Ana Candidata", status: "cancelled", reply: "" });
  });
});

describe("declineMessageSchema", () => {
  it("limpia los saltos de Windows y los espacios de las puntas", () => {
    expect(declineMessageSchema.parse("  No puedo.\r\n¿El jueves?  ")).toBe("No puedo.\n¿El jueves?");
  });

  it("acepta vacío (el mensaje es opcional) y hasta 500 letras, no más", () => {
    expect(declineMessageSchema.parse("   ")).toBe("");
    expect(declineMessageSchema.safeParse("a".repeat(500)).success).toBe(true);
    expect(declineMessageSchema.safeParse("a".repeat(501)).success).toBe(false);
  });
});

describe("meetingErrorCode", () => {
  it("traduce lo que lanzan las funciones de la base", () => {
    expect(meetingErrorCode({ message: "unavailable" })).toBe("unavailable");
    expect(meetingErrorCode({ message: "expired" })).toBe("meeting_passed");
    expect(meetingErrorCode({ message: "not_found" })).toBe("not_found");
    // Lo que ya valida el servidor antes de llamar a la base no necesita un mensaje propio.
    expect(meetingErrorCode({ message: "invalid_input" })).toBe("unknown");
    expect(meetingErrorCode({ message: "limit_reached" })).toBe("limit_reached");
    expect(meetingErrorCode({ message: "algo raro", code: "XX000" })).toBe("unknown");
    expect(meetingErrorCode(null)).toBe("unknown");
  });
});

describe("nextMeeting", () => {
  const at = (hours: number) => ({ starts_at: new Date(NOW + hours * HOUR).toISOString() });

  it("elige la futura más próxima que espera o aceptó, antes que una rechazada más cercana", () => {
    const next = nextMeeting([
      { status: "declined", calendar_events: at(1) },
      { status: "accepted", calendar_events: at(48) },
      { status: "pending", calendar_events: at(24) },
    ]);
    expect(next).toEqual({ status: "pending", startsAt: at(24).starts_at });
  });

  it("si solo hay rechazadas, muestra la más próxima", () => {
    expect(nextMeeting([{ status: "declined", calendar_events: at(30) }, { status: "declined", calendar_events: at(5) }])).toEqual({ status: "declined", startsAt: at(5).starts_at });
  });

  it("ignora las canceladas, las que ya pasaron y las que no se pueden leer", () => {
    expect(
      nextMeeting([
        { status: "cancelled", calendar_events: at(5) },
        { status: "accepted", calendar_events: at(-5) },
        { status: "pending", calendar_events: null },
      ])
    ).toBeNull();
    expect(nextMeeting([])).toBeNull();
  });
});
