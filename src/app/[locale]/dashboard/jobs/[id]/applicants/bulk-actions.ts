"use server";

import { refresh } from "next/cache";
import type { z } from "zod";
import {
  type BulkActionResult,
  type BulkErrorCode,
  bulkErrorCode,
  bulkMessageSchema,
  bulkMoveSchema,
  bulkRejectSchema,
  bulkRowsSchema,
  bulkSchemaErrorCode,
  summarizeBulk,
} from "@/lib/applicants/bulk";
import { parseFeedbackValues } from "@/lib/applications/feedback-server";
import { getCurrentProfile } from "@/lib/auth/session";
import { scheduleOutboxFlush } from "@/lib/email/outbox";
import { sameAccount } from "@/lib/messages/same-account";
import { createClient } from "@/lib/supabase/server";

/*
 * Acciones masivas sobre postulantes (hasta 50 por vez). El servidor valida la forma de los datos con Zod y que la sesión
 * sea la de la cuenta con la que se abrió la pestaña; quién puede hacerlo y qué se saltea (retiradas, cerradas, bloqueos,
 * topes) lo decide la base en `bulk_*`, que contesta un resultado por postulación. Nada se escribe en los registros:
 * ni textos, ni nombres, ni ids.
 */

const failed = (code: BulkErrorCode): BulkActionResult => ({ status: "error", code });

/** Valida la entrada, comprueba la sesión y la cuenta; la base decide el resto. */
async function prepare<T extends z.ZodType<{ account?: string }>>(schema: T, input: unknown) {
  const profile = await getCurrentProfile();
  if (!profile || profile.suspended_at) return { ok: false, result: failed("unknown") } as const;
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, result: failed(bulkSchemaErrorCode(parsed.error)) } as const;
  const supabase = await createClient();
  if (!(await sameAccount(supabase, parsed.data.account))) return { ok: false, result: failed("account_changed") } as const;
  return { ok: true, data: parsed.data as z.output<T>, supabase } as const;
}

/** El resultado por postulación que contestó la base, o el error de toda la tanda. */
function finish(data: unknown, error: { message?: string } | null, { refreshPage }: { refreshPage: boolean }): BulkActionResult {
  if (error) {
    const code = bulkErrorCode(error);
    // Solo el código de error: nada de textos, nombres ni ids.
    if (code === "unknown") console.error("Falló una acción masiva sobre postulantes", { code: (error as { code?: string }).code ?? null });
    return failed(code);
  }
  const rows = bulkRowsSchema.safeParse(data);
  if (!rows.success) {
    console.error("Una acción masiva sobre postulantes devolvió una respuesta con otra forma");
    return failed("unknown");
  }
  // Lo que hayan encolado las funciones sale apenas termina la respuesta (como con las acciones de a una).
  scheduleOutboxFlush();
  if (refreshPage) refresh();
  return { status: "done", summary: summarizeBulk(rows.data) };
}

/** Pasa a varias personas a Preseleccionada o a Entrevista. A quien no se puede, se la saltea y se informa. */
export async function bulkMoveApplications(input: unknown): Promise<BulkActionResult> {
  const prepared = await prepare(bulkMoveSchema, input);
  if (!prepared.ok) return prepared.result;
  const { data, error } = await prepared.supabase.rpc("bulk_change_application_status", {
    p_job_id: prepared.data.jobId,
    p_application_ids: prepared.data.applicationIds,
    p_to: prepared.data.to,
  });
  return finish(data, error, { refreshPage: true });
}

/**
 * Descarta a varias personas con la misma devolución: qué se priorizó para el puesto (de 1 a 5, validado contra la oferta)
 * y el mensaje, que la empresa pudo editar.
 */
export async function bulkRejectApplications(input: unknown): Promise<BulkActionResult> {
  const prepared = await prepare(bulkRejectSchema, input);
  if (!prepared.ok) return prepared.result;
  const { jobId, applicationIds, skills, criteria, message } = prepared.data;

  const { data: job } = await prepared.supabase
    .from("jobs")
    .select("area, language, job_requirements(name, years)")
    .eq("id", jobId)
    .maybeSingle();
  if (!job) return failed("not_found");
  const feedback = parseFeedbackValues(skills, criteria, job);
  if (!feedback) return failed(skills.length + criteria.length === 0 ? "feedback_required" : "invalid_feedback");

  const { data, error } = await prepared.supabase.rpc("bulk_reject_applications", {
    p_job_id: jobId,
    p_application_ids: applicationIds,
    p_message: message,
    p_skills: feedback.skills,
    p_criteria: feedback.criteria,
  });
  return finish(data, error, { refreshPage: true });
}

/** Les escribe el mismo mensaje, en privado, a cada postulante: cada una lo recibe en su propia conversación. */
export async function bulkMessageApplicants(input: unknown): Promise<BulkActionResult> {
  const prepared = await prepare(bulkMessageSchema, input);
  if (!prepared.ok) return prepared.result;
  const { data, error } = await prepared.supabase.rpc("bulk_message_applicants", {
    p_job_id: prepared.data.jobId,
    p_application_ids: prepared.data.applicationIds,
    p_body: prepared.data.body,
  });
  // Escribir no cambia nada de lo que muestra el tablero: no hace falta recargarlo.
  return finish(data, error, { refreshPage: false });
}
