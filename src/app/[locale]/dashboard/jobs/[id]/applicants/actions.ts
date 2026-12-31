"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { scheduleOutboxFlush } from "@/lib/email/outbox";
import { parseFeedback } from "@/lib/applications/feedback-server";
import { errorState, type FormState, normalizeNewlines, successState } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({
  applicationId: z.uuid(),
  to: z.enum(["shortlisted", "interview", "hired"]),
});

/**
 * Avanza una postulación de etapa. La base valida la transición y avisa a la candidata en la campana; el email de
 * ese aviso solo se encola si la bandera `status_emails` de la base está prendida (hoy apagada).
 */
export async function changeApplicationStatus(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = schema.safeParse({ applicationId: formData.get("applicationId"), to: formData.get("to") });
  if (!parsed.success) return errorState({}, {}, "unknown");

  const supabase = await createClient();
  const { error } = await supabase.rpc("change_application_status", { p_application_id: parsed.data.applicationId, p_to: parsed.data.to });
  if (error) {
    // Ya no se puede pasar a esa etapa desde donde está: otra persona del equipo la movió, o un pedido anterior sí llegó y se
    // perdió solo la respuesta. Se actualiza la lista (si no, la tarjeta queda donde ya no está) y se dice lo que pasó.
    // En los dos casos se devuelve la etapa elegida: si no, el selector vuelve a la primera opción y reintentar movería a otra.
    if (error.message === "invalid_transition") {
      refresh();
      return errorState({ to: parsed.data.to }, {}, "stage_changed");
    }
    return errorState({ to: parsed.data.to }, {}, "unknown");
  }

  scheduleOutboxFlush();
  refresh();
  return successState();
}

/**
 * Descarta a una persona con su devolución: qué se priorizó para el puesto (de 1 a 5, de la oferta, su
 * área o los criterios comunes) y el mensaje, que se arma con eso y la empresa puede editar.
 */
export async function rejectApplication(_prev: FormState, formData: FormData): Promise<FormState> {
  const applicationId = z.uuid().safeParse(formData.get("applicationId"));
  const rawMessage = formData.get("message");
  const message = normalizeNewlines(typeof rawMessage === "string" ? rawMessage : "").trim();
  if (!applicationId.success) return errorState({}, {}, "unknown");
  if (message.length > 1000) return errorState({ message }, { message: { code: "too_long", limit: 1000 } });

  const supabase = await createClient();
  const { data: application } = await supabase
    .from("applications")
    .select("job_id, jobs(area, language, job_requirements(name, years))")
    .eq("id", applicationId.data)
    .maybeSingle();
  if (!application?.jobs) return errorState({}, {}, "not_found");

  const feedback = parseFeedback(formData, application.jobs);
  if (!feedback) return errorState({ message }, { feedback: { code: "required" } });

  const { error } = await supabase.rpc("reject_application", {
    p_application_id: applicationId.data,
    p_message: message,
    p_skills: feedback.skills,
    p_criteria: feedback.criteria,
  });
  if (error) {
    // Ya no está abierta (cerrada): otra persona del equipo la descartó o la contrató, o un pedido anterior sí llegó y se
    // perdió solo la respuesta. Mover a otra etapa abierta no falla: se descarta igual. Se actualiza la lista (si no, la
    // tarjeta queda donde no está) y se dice lo que pasó, no «no se guardó».
    if (error.message === "invalid_transition") {
      refresh();
      return errorState({ message }, {}, "not_open");
    }
    return errorState({ message }, {}, "unknown");
  }

  // Si la bandera de emails de etapa está prendida, la función encoló el aviso: se envía apenas termina la respuesta.
  scheduleOutboxFlush();
  refresh();
  return successState();
}
