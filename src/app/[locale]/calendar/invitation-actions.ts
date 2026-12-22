"use server";

import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/session";
import { CALENDAR_ENABLED } from "@/lib/calendar/enabled";
import { declineMessageSchema, meetingErrorCode, meetingInputSchema } from "@/lib/calendar/invitations";
import type { FieldError, FormErrorCode } from "@/lib/forms";
import { zodFieldErrors } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";
import { canonicalTimeZone } from "@/lib/timezones";

/*
 * Reuniones con invitación. El servidor valida la forma de los datos con Zod; los permisos (quién puede invitar a quién,
 * topes, bloqueos) los decide la base en schedule_meeting y respond_to_invitation, que no dejan escribir de otra forma.
 */

export type ScheduleResult =
  | { status: "scheduled" }
  | { status: "error"; fieldErrors: Record<string, FieldError>; formError?: FormErrorCode };

export type RespondResult = { status: "answered" } | { status: "error"; formError: FormErrorCode };

const failed = (formError: FormErrorCode, fieldErrors: Record<string, FieldError> = {}): ScheduleResult => ({ status: "error", fieldErrors, formError });

/** La empresa agenda una reunión con quien se postuló: crea el evento y la invitación (y avisa a la persona). */
export async function scheduleMeeting(input: unknown): Promise<ScheduleResult> {
  const profile = await getCurrentProfile();
  if (!CALENDAR_ENABLED || !profile || profile.suspended_at) return failed("unknown");

  const parsed = meetingInputSchema.safeParse(input);
  if (!parsed.success) return { status: "error", fieldErrors: zodFieldErrors(parsed.error) };
  const value = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("schedule_meeting", {
    p_application: value.applicationId,
    p_title: value.title,
    p_description: value.description,
    p_location: value.location,
    p_meeting_url: value.meetingUrl,
    p_starts_at: value.startsAt,
    p_ends_at: value.endsAt,
    p_timezone: (value.timezone && canonicalTimeZone(value.timezone)) || "",
    p_message: value.message,
  });
  if (error) return failed(meetingErrorCode(error));
  return { status: "scheduled" };
}

const responseSchema = z.object({ id: z.uuid(), accept: z.boolean(), message: declineMessageSchema.optional() });

/**
 * La persona invitada acepta o rechaza (puede cambiar de opinión mientras la reunión sea futura). Al rechazar puede dejar un
 * mensaje para quien la invitó; al aceptar, el mensaje no cuenta.
 */
export async function respondToInvitation(invitationId: unknown, accept: unknown, message?: unknown): Promise<RespondResult> {
  const profile = await getCurrentProfile();
  const parsed = responseSchema.safeParse({ id: invitationId, accept, message: message ?? undefined });
  if (!CALENDAR_ENABLED || !profile || profile.suspended_at || !parsed.success) return { status: "error", formError: "unknown" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("respond_to_invitation", {
    p_invitation: parsed.data.id,
    p_accept: parsed.data.accept,
    p_message: parsed.data.accept ? undefined : parsed.data.message || undefined,
  });
  if (error) return { status: "error", formError: meetingErrorCode(error) };
  return { status: "answered" };
}
