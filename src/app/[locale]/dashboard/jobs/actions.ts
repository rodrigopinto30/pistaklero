"use server";

import { flash } from "@/lib/flash.server";
import { refresh } from "next/cache";
import { z } from "zod";
import { scheduleOutboxFlush } from "@/lib/email/outbox";
import { getCurrentRecruiter } from "@/lib/auth/recruiter";
import { dbErrorCode, errorState, type FormErrorCode, type FormState, formValues, successState, zodFieldErrors } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";
import { jobInputFromForm, jobSchema, requirementsFromForm } from "@/lib/validation/job";
import { redirect } from "@/i18n/navigation";
import { parseLocale } from "@/i18n/locale";

const DAY_MS = 24 * 60 * 60 * 1000;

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

  // Al editar, el vencimiento nunca supera los 90 días desde la creación (lo exige la base).
  let createdAt = Date.now();
  if (jobId) {
    const { data: existing } = await member.supabase.from("jobs").select("created_at").eq("id", jobId.data).single();
    if (!existing) return errorState(values, {}, "not_found");
    createdAt = new Date(existing.created_at).getTime();
  }
  const validThrough = new Date(Math.min(Date.now() + Number(d.validDays) * DAY_MS, createdAt + 90 * DAY_MS - 60_000));

  const hasSalary = d.salaryMin !== undefined && d.salaryMax !== undefined;
  const row = {
    title: d.title,
    description: d.description,
    language: d.language,
    seniority: d.seniority,
    employment_type: d.employmentType,
    work_mode: d.workMode,
    countries: d.countryScope === "countries" ? d.countries : [],
    is_global: d.countryScope === "global",
    city: d.city || null,
    // Sin salario, la oferta dice "a convenir" (y no se guardan moneda, período ni bruto/neto).
    salary_min: hasSalary ? d.salaryMin! : null,
    salary_max: hasSalary ? d.salaryMax! : null,
    salary_currency: hasSalary ? d.salaryCurrency : null,
    salary_period: hasSalary ? d.salaryPeriod : null,
    salary_basis: hasSalary ? d.salaryBasis : null,
    salary_negotiable: hasSalary && d.salaryNegotiable,
    valid_through: validThrough.toISOString(),
    // Con link externo, "Postularme" lleva a ese sitio; sin link, se postula acá (postulación rápida).
    external_url: d.applyMode === "external" ? (d.externalUrl ?? null) : null,
  };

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
  // Con postulaciones, las preguntas quedan fijas (las respuestas dejarían de tener sentido).
  const { count: applications } = await member.supabase
    .from("applications")
    .select("id", { count: "exact", head: true })
    .eq("job_id", id);
  const questions = d.applyMode === "external" ? [] : [d.question1, d.question2].filter((q) => q.type !== "none");
  if (!applications) await member.supabase.from("job_questions").delete().eq("job_id", id);
  if (!applications && questions.length > 0) {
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
      seniority: job.seniority,
      employment_type: job.employment_type,
      work_mode: job.work_mode,
      countries: job.countries,
      is_global: job.is_global,
      city: job.city,
      salary_min: job.salary_min,
      salary_max: job.salary_max,
      salary_currency: job.salary_currency,
      salary_period: job.salary_period,
      salary_basis: job.salary_basis,
      salary_negotiable: job.salary_negotiable,
      valid_through: new Date(Date.now() + 30 * DAY_MS).toISOString(),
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

export async function setJobStatus(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await requireMember();
  const jobId = z.uuid().safeParse(formData.get("jobId"));
  const status = z.enum(["published", "closed"]).safeParse(formData.get("status"));
  if (!member || !jobId.success || !status.success) return errorState({}, {}, "unknown");

  const { error } = await member.supabase.from("jobs").update({ status: status.data }).eq("id", jobId.data);
  if (error) return errorState({}, {}, jobErrorCode(error));

  refresh();
  return successState();
}

export async function deleteDraft(formData: FormData) {
  const member = await requireMember();
  const jobId = z.uuid().safeParse(formData.get("jobId"));
  const locale = parseLocale(formData.get("locale"));
  if (!member || !jobId.success) return;
  await member.supabase.from("jobs").delete().eq("id", jobId.data).eq("status", "draft");
  await flash("removed");
  refresh();
  redirect({ href: "/dashboard/jobs", locale });
}

/**
 * Finalizar la búsqueda (definitivo): cubrimos el puesto o la cancelamos. La base cierra las
 * postulaciones abiertas como "Búsqueda finalizada" y le avisa a cada persona (campana y email).
 */
export async function endJobSearch(formData: FormData) {
  const member = await requireMember();
  const jobId = z.uuid().safeParse(formData.get("jobId"));
  const reason = z.enum(["filled", "cancelled"]).safeParse(formData.get("reason"));
  if (!member || !jobId.success || !reason.success) return;
  const { error } = await member.supabase.rpc("end_job_search", { p_job_id: jobId.data, p_reason: reason.data });
  if (!error) {
    scheduleOutboxFlush();
    await flash("jobEnded");
  }
  refresh();
}

/** Ocultar (pausar) o volver a mostrar una oferta desde el menú ⋮ de su tarjeta. Ocultarla avisa a los postulantes. */
export async function setJobVisibilityFromCard(formData: FormData) {
  const member = await requireMember();
  const jobId = z.uuid().safeParse(formData.get("jobId"));
  const visibility = z.enum(["published", "closed"]).safeParse(formData.get("visibility"));
  if (!member || !jobId.success || !visibility.success) return;
  const { error } = await member.supabase
    .from("jobs")
    .update({ status: visibility.data })
    .eq("id", jobId.data)
    .eq("status", visibility.data === "closed" ? "published" : "closed");
  if (!error) await flash(visibility.data === "closed" ? "jobPaused" : "jobShown");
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
  }
  refresh();
}
