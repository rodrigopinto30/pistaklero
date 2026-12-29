"use server";

import { flash } from "@/lib/flash.server";
import { refresh } from "next/cache";
import { z } from "zod";
import { scheduleOutboxFlush } from "@/lib/email/outbox";
import { getCurrentRecruiter } from "@/lib/auth/recruiter";
import { dbErrorCode, errorState, type FormErrorCode, type FormState, formValues, normalizeNewlines, successState, zodFieldErrors } from "@/lib/forms";
import { parseFeedback } from "@/lib/applications/feedback-server";
import { createClient } from "@/lib/supabase/server";
import { jobInputFromForm, jobSchema, requirementsFromForm } from "@/lib/validation/job";
import { jobRow } from "@/lib/jobs/row";
import { NO_CLOSING_DATE } from "@/lib/jobs/closing-date";
import { redirect } from "@/i18n/navigation";
import { parseLocale } from "@/i18n/locale";


async function requireMember() {
  const recruiter = await getCurrentRecruiter();
  if (!recruiter || recruiter.company.status !== "active") return null;
  return { ...recruiter, supabase: await createClient() };
}

function jobErrorCode(error: { message?: string; code?: string }): FormErrorCode {
  if (error.message === "unverified_limit" || error.message === "expired") return error.message;
  return dbErrorCode(error);
}

export async function saveJob(_prev: FormState, formData: FormData): Promise<FormState> {
  const values: Record<string, string> = {
    ...formValues(formData),
    requirements: JSON.stringify(requirementsFromForm(formData)),
    countries: formData.getAll("countries").map(String).join(","),
  };
  const locale = parseLocale(formData.get("locale"));
  const member = await requireMember();
  if (!member) return errorState(values, {}, "unknown");

  const jobId = values.jobId ? z.uuid().safeParse(values.jobId) : null;
  if (jobId && !jobId.success) return errorState(values, {}, "unknown");
  const publish = values.intent === "publish";

  const parsed = jobSchema.safeParse(jobInputFromForm(formData));
  if (!parsed.success) return errorState(values, zodFieldErrors(parsed.error));
  const d = parsed.data;

  if (jobId) {
    const { data: existing } = await member.supabase.from("jobs").select("id").eq("id", jobId.data).single();
    if (!existing) return errorState(values, {}, "not_found");
  }

  const row = jobRow(d);

  let id = jobId?.data;
  if (id) {
    const { error } = await member.supabase
      .from("jobs")
      .update(publish ? { ...row, status: "published" } : row)
      .eq("id", id);
    if (error) return errorState(values, {}, jobErrorCode(error));
  } else {
    const { data, error } = await member.supabase
      .from("jobs")
      .insert({ ...row, company_id: member.company.id, source: "native", status: publish ? "published" : "draft" })
      .select("id")
      .single();
    if (error || !data) return errorState(values, {}, error ? jobErrorCode(error) : "unknown");
    id = data.id;
  }

  // Requisitos y preguntas: se reemplazan por los del formulario.
  await member.supabase.from("job_requirements").delete().eq("job_id", id);
  if (d.requirements.length > 0) {
    const { error } = await member.supabase
      .from("job_requirements")
      .insert(d.requirements.map((r, index) => ({ job_id: id!, position: index + 1, name: r.name, years: r.years ?? null })));
    if (error) return errorState(values, {}, dbErrorCode(error));
  }
  // Con postulaciones, las preguntas quedan fijas (las respuestas dejarían de tener sentido). El formulario lo avisa
  // (`questionsLocked`, con las preguntas bloqueadas y sin enviarse); si el conteo falla, tampoco se toca nada.
  const { count: applications, error: countError } = await member.supabase
    .from("applications")
    .select("id", { count: "exact", head: true })
    .eq("job_id", id);
  const keepQuestions = values.questionsLocked === "1" || countError !== null || Boolean(applications);
  const questions = d.applyMode === "external" ? [] : [d.question1, d.question2].filter((q) => q.type !== "none");
  if (!keepQuestions) await member.supabase.from("job_questions").delete().eq("job_id", id);
  if (!keepQuestions && questions.length > 0) {
    const { error } = await member.supabase.from("job_questions").insert(
      questions.map((q, index) => ({
        job_id: id!,
        position: index + 1,
        type: q.type as "short_text" | "single_choice",
        prompt: q.prompt,
        options: q.type === "single_choice" ? q.optionList : null,
      }))
    );
    if (error) return errorState(values, {}, dbErrorCode(error));
  }

  refresh();
  // Al crearla (o al publicar un borrador) vuelve a "Mis ofertas", con la oferta resaltada como nueva.
  if (!jobId || publish) {
    await flash(publish ? "jobPublished" : "jobDrafted");
    redirect({ href: { pathname: "/dashboard/jobs", query: { nueva: id! } }, locale });
  }
  return successState();
}

/** Duplicar: una copia como borrador (con sus requisitos y preguntas), lista para editar. */
export async function duplicateJob(formData: FormData) {
  const member = await requireMember();
  const jobId = z.uuid().safeParse(formData.get("jobId"));
  const locale = parseLocale(formData.get("locale"));
  if (!member || !jobId.success) return;

  const { data: job } = await member.supabase.from("jobs").select("*").eq("id", jobId.data).eq("company_id", member.company.id).maybeSingle();
  if (!job || job.source !== "native") return;
  const { data: copy, error } = await member.supabase
    .from("jobs")
    .insert({
      company_id: member.company.id,
      source: "native",
      status: "draft",
      title: job.title,
      description: job.description,
      language: job.language,
      area: job.area,
      seniority: job.seniority,
      employment_type: job.employment_type,
      work_mode: job.work_mode,
      countries: job.countries,
      is_global: job.is_global,
      regions: job.regions,
      city: job.city,
      salary_min: job.salary_min,
      salary_max: job.salary_max,
      salary_currency: job.salary_currency,
      salary_period: job.salary_period,
      salary_basis: job.salary_basis,
      salary_negotiable: job.salary_negotiable,
      work_hours_start: job.work_hours_start,
      work_hours_end: job.work_hours_end,
      work_timezone: job.work_timezone,
      flexible_hours: job.flexible_hours,
      // La copia arranca sin fecha de cierre: se elige al revisarla.
      valid_through: NO_CLOSING_DATE,
      external_url: job.external_url,
    })
    .select("id")
    .single();
  if (error || !copy) return;

  const [{ data: requirements }, { data: questions }] = await Promise.all([
    member.supabase.from("job_requirements").select("position, name, years").eq("job_id", job.id),
    member.supabase.from("job_questions").select("position, type, prompt, options").eq("job_id", job.id),
  ]);
  if (requirements?.length) await member.supabase.from("job_requirements").insert(requirements.map((r) => ({ ...r, job_id: copy.id })));
  if (questions?.length) await member.supabase.from("job_questions").insert(questions.map((q) => ({ ...q, job_id: copy.id })));

  await flash("jobDuplicated");
  refresh();
  redirect({ href: { pathname: "/dashboard/jobs/[id]/edit", params: { id: copy.id } }, locale });
}

/**
 * Finalizar la búsqueda (definitivo): cubrimos el puesto o la cancelamos. La base cierra las
 * postulaciones abiertas como "Búsqueda finalizada" y le avisa a cada persona en la campana, con la
 * devolución (qué se priorizó, si se cubrió el puesto, y el mensaje) que ve en Mis postulaciones. El email de
 * ese aviso solo se encola si la bandera `status_emails` de la base está prendida (hoy apagada).
 */
export async function endJobSearch(formData: FormData) {
  const member = await requireMember();
  const jobId = z.uuid().safeParse(formData.get("jobId"));
  const reason = z.enum(["filled", "cancelled"]).safeParse(formData.get("reason"));
  if (!member || !jobId.success || !reason.success) return;
  const rawMessage = formData.get("message");
  const message = normalizeNewlines(typeof rawMessage === "string" ? rawMessage : "").trim().slice(0, 1000);
  let feedback: { skills: string[]; criteria: string[] } = { skills: [], criteria: [] };
  if (reason.data === "filled" && (formData.has("skills") || formData.has("criteria"))) {
    const { data: job } = await member.supabase
      .from("jobs")
      .select("area, language, job_requirements(name, years)")
      .eq("id", jobId.data)
      .maybeSingle();
    const parsed = job ? parseFeedback(formData, job) : null;
    if (!parsed) return;
    feedback = parsed;
  }
  const { error } = await member.supabase.rpc("finish_job_search", {
    p_job_id: jobId.data,
    p_reason: reason.data,
    p_message: message,
    p_skills: feedback.skills,
    p_criteria: feedback.criteria,
  });
  if (!error) {
    scheduleOutboxFlush();
    await flash("jobEnded");
  } else await flash("actionFailed");
  refresh();
}

/** Pausar o volver a publicar una oferta (menú ⋮ y encabezado de la oferta). Pausarla avisa a los postulantes. */
export async function setJobVisibilityFromCard(formData: FormData) {
  const member = await requireMember();
  const jobId = z.uuid().safeParse(formData.get("jobId"));
  const visibility = z.enum(["published", "closed"]).safeParse(formData.get("visibility"));
  if (!member || !jobId.success || !visibility.success) return;
  // Si no cambió nada (por ejemplo, ya se había pausado desde otra pestaña), se avisa que no se pudo.
  const { data: changed, error } = await member.supabase
    .from("jobs")
    .update({ status: visibility.data })
    .eq("id", jobId.data)
    .eq("status", visibility.data === "closed" ? "published" : "closed")
    .select("id");
  await flash(!error && changed?.length ? (visibility.data === "closed" ? "jobPaused" : "jobShown") : "actionFailed");
  refresh();
}

/** Eliminar una oferta desde el menú ⋮: se archiva (las postulaciones quedan) y se avisa a los postulantes. */
export async function deleteJobFromCard(formData: FormData) {
  const member = await requireMember();
  const jobId = z.uuid().safeParse(formData.get("jobId"));
  if (!member || !jobId.success) return;
  const { error } = await member.supabase.rpc("delete_my_job", { p_job_id: jobId.data });
  if (!error) {
    scheduleOutboxFlush();
    await flash("jobDeleted");
  } else await flash("actionFailed");
  refresh();
  // Desde la página de la oferta (que deja de existir), a Mis ofertas.
  if (!error && formData.has("leave")) redirect({ href: "/dashboard/jobs", locale: parseLocale(formData.get("leave")) });
}
