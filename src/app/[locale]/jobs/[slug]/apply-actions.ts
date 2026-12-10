"use server";

import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/session";
import { type ApplicationCv, discardApplicationCv, prepareApplicationCv } from "@/lib/cv/stored.server";
import { errorState, type FormState, formValues, successState } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";

const KNOWN_ERRORS = [
  "not_candidate",
  "job_not_available",
  "company_blocked",
  "profile_incomplete",
  "already_applied",
  "rate_limited",
  "answer_required",
  "invalid_answer",
  "invalid_cv",
] as const;
/** Problemas con el CV adjunto (antes de llegar a la base). */
export type ApplyCvError = "cv_no_file" | "cv_not_pdf" | "cv_too_large" | "cv_too_many_pages" | "cv_failed";
export type ApplyError = (typeof KNOWN_ERRORS)[number];
export type ApplyState = FormState | { status: "apply_error"; code: ApplyError | ApplyCvError | "unknown"; attempt?: number };

const CV_CHOICES = ["stored", "upload", "none"] as const;

/**
 * Postularse: la base valida todo (perfil, oferta, límite diario y respuestas). El CV es opcional:
 * el de "Mi CV" o uno subido para esta oferta; se guarda una copia fija para la postulación. Con CV,
 * primero se pregunta a la base si la postulación es posible (check_can_apply) y recién ahí se sube.
 */
export async function applyToJob(_prev: ApplyState, formData: FormData): Promise<ApplyState> {
  const values = formValues(formData);
  const jobId = z.uuid().safeParse(values.jobId);
  if (!jobId.success) return errorState(values, {}, "unknown");

  // Respuestas: answer_text_<id> (texto) y answer_option_<id> (índice de la opción).
  const answers: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(values)) {
    const text = key.match(/^answer_text_([0-9a-f-]{36})$/);
    const option = key.match(/^answer_option_([0-9a-f-]{36})$/);
    if (text?.[1]) answers[text[1]] = value.slice(0, 280);
    if (option?.[1] && /^\d$/.test(value)) answers[option[1]] = Number(value);
  }

  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "candidate") return { status: "apply_error", code: "not_candidate" };
  const supabase = await createClient();

  // "auto" (el botón de las tarjetas, en 1 clic): "Mi CV" si hay uno guardado; si no, sin CV.
  const choice =
    values.cv === "auto"
      ? (await supabase.from("candidate_cvs").select("candidate_id").eq("candidate_id", profile.id).maybeSingle()).data
        ? "stored"
        : "none"
      : (CV_CHOICES.find((c) => c === values.cv) ?? "none");
  // Antes de subir o copiar el PDF, lo que la base igual iba a rechazar (oferta cerrada, ya postulada,
  // límite diario, respuestas que faltan…): así no se sube nada de más.
  if (choice !== "none") {
    const { error: checkError } = await supabase.rpc("check_can_apply", { p_job_id: jobId.data, p_answers: answers });
    if (checkError) return { status: "apply_error", code: KNOWN_ERRORS.find((known) => known === checkError.message) ?? "unknown" };
  }
  const prepared = await prepareApplicationCv(supabase, profile.id, choice, formData.get("cvFile"));
  if (typeof prepared === "string") return { status: "apply_error", code: `cv_${prepared}`, attempt: Date.now() };
  const cv: ApplicationCv | null = prepared;

  const { error } = await supabase.rpc("apply_to_job", {
    p_job_id: jobId.data,
    p_answers: answers,
    p_cv_path: cv?.path,
    p_cv_file_name: cv?.fileName,
  });
  if (error) {
    if (cv) await discardApplicationCv(cv);
    const code = KNOWN_ERRORS.find((known) => known === error.message) ?? "unknown";
    if (code === "unknown") console.error("La postulación falló", { code: error.code, message: error.message });
    return { status: "apply_error", code };
  }

  // Sin refresh(): el panel se volvería a renderizar como "Ya te postulaste" y se perdería
  // el mensaje de confirmación que anuncia el lector de pantalla.
  return successState();
}
