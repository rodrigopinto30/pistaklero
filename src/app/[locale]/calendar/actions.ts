"use server";

import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/session";
import { CALENDAR_ENABLED } from "@/lib/calendar/enabled";
import { type CalendarEvent, EVENT_COLUMNS, eventInputSchema, toEvent } from "@/lib/calendar/events";
import { toInvitedEvent } from "@/lib/calendar/invitations";
import { dbErrorCode, type FieldError, type FormErrorCode, zodFieldErrors } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";
import { canonicalTimeZone } from "@/lib/timezones";

/*
 * Acciones del calendario. Todo se hace con la sesión de quien llama y las políticas de la base (cada cuenta ve y
 * cambia solo lo suyo): el servidor valida la forma de los datos y la base decide los permisos.
 */

export type SaveEventResult =
  | { status: "saved"; event: CalendarEvent }
  | { status: "error"; fieldErrors: Record<string, FieldError>; formError?: FormErrorCode };

const failed = (formError: FormErrorCode, fieldErrors: Record<string, FieldError> = {}): SaveEventResult => ({ status: "error", fieldErrors, formError });

/** Crea un evento propio, o cambia uno si trae `id`. */
export async function saveEvent(input: unknown): Promise<SaveEventResult> {
  const profile = await getCurrentProfile();
  if (!CALENDAR_ENABLED || !profile || profile.suspended_at) return failed("unknown");

  const parsed = eventInputSchema.safeParse(input);
  if (!parsed.success) return { status: "error", fieldErrors: zodFieldErrors(parsed.error) };
  const value = parsed.data;

  const fields = {
    kind: value.kind,
    title: value.title,
    description: value.description || null,
    location: value.location || null,
    meeting_url: value.meetingUrl || null,
    all_day: value.allDay,
    starts_at: value.startsAt,
    ends_at: value.endsAt,
    timezone: value.timezone ? canonicalTimeZone(value.timezone) : null,
  };

  const supabase = await createClient();
  if (value.id) {
    const { data, error } = await supabase.from("calendar_events").update(fields).eq("id", value.id).select(EVENT_COLUMNS).maybeSingle();
    if (error) return failed(dbErrorCode(error));
    // Sin fila: no existe o es de otra cuenta (la base no deja ver ni cambiar eventos ajenos).
    return data ? { status: "saved", event: toEvent(data) } : failed("not_found");
  }
  const { data, error } = await supabase.from("calendar_events").insert({ ...fields, owner_id: profile.id }).select(EVENT_COLUMNS).single();
  if (error) return failed(dbErrorCode(error));
  return { status: "saved", event: toEvent(data) };
}

/** Borra un evento propio. */
export async function deleteEvent(id: unknown): Promise<{ status: "deleted" } | { status: "error"; formError: FormErrorCode }> {
  const profile = await getCurrentProfile();
  const parsed = z.uuid().safeParse(id);
  if (!CALENDAR_ENABLED || !profile || !parsed.success) return { status: "error", formError: "unknown" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("calendar_events").delete().eq("id", parsed.data).select("id");
  if (error) return { status: "error", formError: dbErrorCode(error) };
  return data.length > 0 ? { status: "deleted" } : { status: "error", formError: "not_found" };
}

const rangeSchema = z
  .object({ from: z.iso.datetime({ offset: true }), to: z.iso.datetime({ offset: true }) })
  .refine(({ from, to }) => Date.parse(to) > Date.parse(from) && Date.parse(to) - Date.parse(from) <= 10 * 86_400_000);

/** Lo que cae en un rango corto (hasta 10 días): lo usa el panel rápido del encabezado. Incluye las reuniones a las que me invitaron. */
export async function eventsBetween(from: unknown, to: unknown): Promise<{ status: "ok"; events: CalendarEvent[] } | { status: "error" }> {
  const profile = await getCurrentProfile();
  const parsed = rangeSchema.safeParse({ from, to });
  if (!CALENDAR_ENABLED || !profile || !parsed.success) return { status: "error" };
  const earliestStart = new Date(Date.parse(parsed.data.from) - 32 * 86_400_000).toISOString();
  const supabase = await createClient();
  const [own, invited] = await Promise.all([
    supabase
      .from("calendar_events")
      .select(EVENT_COLUMNS)
      .lt("starts_at", parsed.data.to)
      .gte("ends_at", parsed.data.from)
      .gte("starts_at", earliestStart)
      .order("starts_at")
      .limit(100),
    supabase.rpc("my_invited_events", { p_from: parsed.data.from, p_to: parsed.data.to }),
  ]);
  if (own.error || invited.error) return { status: "error" };
  return { status: "ok", events: [...own.data.map(toEvent), ...invited.data.map(toInvitedEvent)] };
}
