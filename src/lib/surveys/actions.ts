"use server";

import { refresh } from "next/cache";
import { getCurrentProfile } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { answersSchema, COMPANY_SURVEY_ENABLED, type Range, type SurveyAudience } from "./questions";

export type SaveSurveyResult = { ok: true } | { ok: false; error: "invalid" | "already" | "unknown" };

/** Guarda las respuestas del cuestionario de la cuenta actual. Se responde una sola vez. */
export async function saveSurvey(audience: SurveyAudience, input: unknown): Promise<SaveSurveyResult> {
  const profile = await getCurrentProfile();
  if (!profile || profile.suspended_at) return { ok: false, error: "unknown" };
  if (audience === "candidate" ? profile.role !== "candidate" : profile.role === "candidate" || !COMPANY_SURVEY_ENABLED) {
    return { ok: false, error: "unknown" };
  }

  const parsed = answersSchema(audience).safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const a = parsed.data as Record<string, unknown>;
  const range = (id: string) => a[id] as Range;
  const list = (id: string) => a[id] as string[];
  const one = (id: string) => a[id] as string;

  const supabase = await createClient();
  const years = {
    p_trainee_min: range("trainee").min,
    p_trainee_max: range("trainee").max,
    p_junior_min: range("junior").min,
    p_junior_max: range("junior").max,
  };
  const { error } =
    audience === "candidate"
      ? await supabase.rpc("save_my_candidate_survey", {
          ...years,
          p_priorities: list("priorities"),
          p_transparency: list("transparency"),
          p_red_flags: list("red_flags"),
          p_support: one("support"),
          p_take_home: one("take_home"),
          p_response_time: one("response_time"),
        })
      : await supabase.rpc("save_my_company_survey", {
          ...years,
          p_valued: list("valued"),
          p_support: list("support"),
          p_stages: list("stages"),
          p_time_to_offer: one("time_to_offer"),
          p_feedback: one("feedback"),
          p_junior_to_ssr: one("junior_to_ssr"),
        });
  if (error) {
    if (error.message === "already_answered") {
      refresh();
      return { ok: false, error: "already" };
    }
    if (error.message !== "invalid_answers") console.error("No se pudo guardar el cuestionario", { code: error.code, message: error.message });
    return { ok: false, error: error.message === "invalid_answers" ? "invalid" : "unknown" };
  }
  // La sección del perfil (o de la empresa) desaparece y la campana se actualiza.
  refresh();
  return { ok: true };
}

/** "Completar más tarde": vuelve a aparecer en 2 días (hasta 3 veces). */
export async function snoozeSurvey() {
  const supabase = await createClient();
  await supabase.rpc("snooze_my_survey");
}

/** Cerrado con ✕, Esc o un clic afuera: no aparece más solo (sigue en el perfil). */
export async function dismissSurvey() {
  const supabase = await createClient();
  await supabase.rpc("dismiss_my_survey");
}
