"use server";

import type { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/session";
import { type FormErrorCode, zodFieldErrors } from "@/lib/forms";
import {
  applicationIdSchema,
  evaluationInputSchema,
  noteIdSchema,
  noteInputSchema,
  teamErrorCode,
  type TeamResult,
} from "@/lib/applicants/team-feedback";
import { createClient } from "@/lib/supabase/server";

/*
 * Notas y calificación del equipo. El servidor valida la forma de los datos con Zod; quién puede escribir, ver y borrar lo
 * decide la base (`can_use_team_notes` y sus funciones), que contesta `not_found` sin decir el motivo. Ninguna acción
 * refresca la página: la ventana sigue abierta y la tarjeta no se mueve (el conteo del botón se actualiza en el navegador).
 */

const failed = (formError: FormErrorCode): TeamResult => ({ status: "error", fieldErrors: {}, formError });

/** Valida la entrada y comprueba que haya una cuenta con sesión; la base decide el resto. */
async function prepare<T extends z.ZodType>(schema: T, input: unknown) {
  const profile = await getCurrentProfile();
  if (!profile || profile.suspended_at) return { ok: false, result: failed("unknown") } as const;
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, result: { status: "error", fieldErrors: zodFieldErrors(parsed.error) } satisfies TeamResult } as const;
  return { ok: true, data: parsed.data as z.output<T>, supabase: await createClient() } as const;
}

/** Deja una nota sobre la postulación (la ve todo el equipo, con tu nombre y la fecha). */
export async function addTeamNote(input: unknown): Promise<TeamResult> {
  const prepared = await prepare(noteInputSchema, input);
  if (!prepared.ok) return prepared.result;
  const { error } = await prepared.supabase.rpc("add_applicant_note", {
    p_application_id: prepared.data.applicationId,
    p_body: prepared.data.body,
  });
  return error ? failed(teamErrorCode(error)) : { status: "ok" };
}

/** Borra una nota: la propia o, si sos owner de la empresa, cualquiera. */
export async function deleteTeamNote(input: unknown): Promise<TeamResult> {
  const prepared = await prepare(noteIdSchema, input);
  if (!prepared.ok) return prepared.result;
  const { error } = await prepared.supabase.rpc("delete_applicant_note", { p_note_id: prepared.data.noteId });
  return error ? failed(teamErrorCode(error)) : { status: "ok" };
}

/** Guarda tu calificación (reemplaza la anterior): el nivel general y, si querés, un puntaje por requisito. */
export async function saveTeamEvaluation(input: unknown): Promise<TeamResult> {
  const prepared = await prepare(evaluationInputSchema, input);
  if (!prepared.ok) return prepared.result;
  const { error } = await prepared.supabase.rpc("save_applicant_evaluation", {
    p_application_id: prepared.data.applicationId,
    p_rating: prepared.data.rating,
    p_criteria: prepared.data.criteria,
  });
  return error ? failed(teamErrorCode(error)) : { status: "ok" };
}

/** Quita tu calificación de esta postulación. */
export async function removeTeamEvaluation(input: unknown): Promise<TeamResult> {
  const prepared = await prepare(applicationIdSchema, input);
  if (!prepared.ok) return prepared.result;
  const { error } = await prepared.supabase.rpc("delete_applicant_evaluation", { p_application_id: prepared.data.applicationId });
  return error ? failed(teamErrorCode(error)) : { status: "ok" };
}
