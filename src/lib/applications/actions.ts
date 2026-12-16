"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { flash } from "@/lib/flash.server";
import { createClient } from "@/lib/supabase/server";

/** "Sí, me postulé" en otro sitio: queda en Mis postulaciones. */
export async function recordExternalApplication(jobId: string): Promise<{ ok: boolean }> {
  const id = z.uuid().safeParse(jobId);
  if (!id.success) return { ok: false };
  const supabase = await createClient();
  const { error } = await supabase.rpc("record_external_application", { p_job_id: id.data });
  // La oferta y las tarjetas pasan a decir "Te postulaste".
  if (!error) refresh();
  return { ok: !error };
}

const EXTERNAL_STAGES = ["applied", "contacted", "interview", "offer", "hired", "rejected", "no_response"] as const;

/** La persona actualiza cómo va su postulación en otro sitio (es su registro: puede corregirlo). */
export async function setExternalStage(formData: FormData) {
  const id = z.uuid().safeParse(formData.get("jobId"));
  const stage = z.enum(EXTERNAL_STAGES).safeParse(formData.get("stage"));
  if (!id.success || !stage.success) return;
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_external_stage", { p_job_id: id.data, p_stage: stage.data });
  if (!error) await flash("externalUpdated");
  refresh();
}

/** Quitar de la lista una postulación hecha en otro sitio (no la retira de ese sitio). */
export async function removeExternalApplication(formData: FormData) {
  const id = z.uuid().safeParse(formData.get("jobId"));
  if (!id.success) return;
  const supabase = await createClient();
  await supabase.from("external_applications").delete().eq("job_id", id.data);
  await flash("removed");
  refresh();
}
