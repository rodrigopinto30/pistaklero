"use server";

import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { parseLocale } from "@/i18n/locale";
import { extractPosting, isJobImportEnabled, type PostingSource } from "@/lib/ai/extract-posting";
import { getCurrentRecruiter } from "@/lib/auth/recruiter";
import { flash } from "@/lib/flash.server";
import { checkPostingFile, POSTING_MAX_CHARS, POSTING_MIN_CHARS } from "@/lib/job-import/file";
import { MAX_POSITIONS, normalizePosition, type PostingPrefill } from "@/lib/job-import/normalize";
import { jobRow } from "@/lib/jobs/row";
import { createClient } from "@/lib/supabase/server";
import { jobInputFromForm, jobSchema } from "@/lib/validation/job";
import { type FieldError, zodFieldErrors } from "@/lib/forms";

export type ReadPostingErrorCode =
  | "disabled"
  | "no_input"
  | "bad_type"
  | "too_large"
  | "too_many_pages"
  | "too_short"
  | "company_limit"
  | "site_limit"
  | "refused"
  | "not_a_posting"
  | "failed";

export type ReadPostingState =
  | { status: "idle" }
  | { status: "ok"; attempt: number; positions: PostingPrefill[] }
  | { status: "error"; attempt: number; code: ReadPostingErrorCode };

async function requireMember() {
  const recruiter = await getCurrentRecruiter();
  if (!recruiter || recruiter.company.status !== "active") return null;
  return { ...recruiter, supabase: await createClient() };
}

/**
 * Lee una oferta (imagen, PDF o texto pegado) con Claude y devuelve sus posiciones listas para el
 * formulario. No guarda nada: con una posición se completa el formulario; con varias, la empresa elige
 * cuáles crear como borradores.
 */
export async function readPosting(_prev: ReadPostingState, formData: FormData): Promise<ReadPostingState> {
  const attempt = Date.now();
  const fail = (code: ReadPostingErrorCode): ReadPostingState => ({ status: "error", attempt, code });
  const member = await requireMember();
  if (!member) return fail("failed");
  if (!isJobImportEnabled()) return fail("disabled");

  // Lo mismo que revisa el navegador antes de habilitar el botón, otra vez acá por si lo saltean.
  let source: PostingSource;
  if (formData.get("source") === "text") {
    const text = String(formData.get("text") ?? "").trim();
    if (!text) return fail("no_input");
    if (text.length < POSTING_MIN_CHARS) return fail("too_short");
    source = { kind: "text", text: text.slice(0, POSTING_MAX_CHARS) };
  } else {
    const file = formData.get("posting");
    if (!(file instanceof File) || file.size === 0) return fail("no_input");
    const check = await checkPostingFile(file);
    if (check.status !== "ok") return fail(check.status);
    source = { kind: "file", mediaType: check.mediaType, data: Buffer.from(await file.arrayBuffer()), name: file.name };
  }

  // 10 por empresa y 200 en todo el sitio por día: el gasto en la API tiene techo.
  const { data: slot, error: slotError } = await member.supabase.rpc("take_job_import_slot");
  if (slotError) return fail("failed");
  if (slot === "company_limit") return fail("company_limit");
  if (slot !== "ok") return fail("site_limit");

  const result = await extractPosting(source);
  if (!result.ok) return fail(result.code);
  return { status: "ok", attempt, positions: result.posting.positions.map(normalizePosition) };
}

const DAY_MS = 24 * 60 * 60 * 1000;
const valuesSchema = z.record(z.string(), z.string().max(20_000));
const payloadSchema = z.array(valuesSchema).min(1).max(MAX_POSITIONS);

/** Los valores de una posición como si vinieran del formulario (requisitos y países como listas). */
function asFormData(values: Record<string, string>) {
  const form = new FormData();
  for (const [key, value] of Object.entries(values)) {
    if (key !== "requirements" && key !== "countries") form.set(key, value);
  }
  for (const code of (values.countries ?? "").split(",").filter(Boolean)) form.append("countries", code);
  try {
    const rows = JSON.parse(values.requirements || "[]");
    for (const row of Array.isArray(rows) ? rows : []) {
      form.append("requirementName", String(row?.name ?? ""));
      form.append("requirementYears", String(row?.years ?? ""));
    }
  } catch {
    // Sin requisitos.
  }
  return form;
}

/** El paso "Siguiente" del asistente: revisa una posición con las mismas reglas que el formulario. */
export async function checkJobPosition(values: Record<string, string>): Promise<{ ok: true } | { ok: false; fieldErrors: Record<string, FieldError> }> {
  const parsed = valuesSchema.safeParse(values);
  if (!parsed.success || !(await requireMember())) return { ok: false, fieldErrors: {} };
  const job = jobSchema.safeParse(jobInputFromForm(asFormData(parsed.data)));
  return job.success ? { ok: true } : { ok: false, fieldErrors: zodFieldErrors(job.error) };
}

export type CreateJobsState = { status: "idle" } | { status: "error"; code: "failed" };

/**
 * Crea las posiciones que la empresa confirmó en el asistente: publicadas o como borradores. Cada una se
 * vuelve a validar como si la hubiera escrito a mano. Si alguna no se puede publicar (por ejemplo, la
 * empresa llegó al tope de ofertas activas), queda como borrador en vez de perderse.
 */
export async function createJobsFromPositions(_prev: CreateJobsState, formData: FormData): Promise<CreateJobsState> {
  const member = await requireMember();
  if (!member) return { status: "error", code: "failed" };
  let payload: unknown;
  try {
    payload = JSON.parse(String(formData.get("payload") ?? ""));
  } catch {
    return { status: "error", code: "failed" };
  }
  const parsed = payloadSchema.safeParse(payload);
  if (!parsed.success) return { status: "error", code: "failed" };
  const publish = formData.get("intent") === "publish";

  let created = 0;
  let asDraft = 0;
  for (const values of parsed.data) {
    const job = jobSchema.safeParse(jobInputFromForm(asFormData(values)));
    if (!job.success) continue;
    const d = job.data;
    const row = { ...jobRow(d, new Date(Date.now() + Number(d.validDays) * DAY_MS)), company_id: member.company.id, source: "native" as const };
    let result = await member.supabase.from("jobs").insert({ ...row, status: publish ? "published" : "draft" }).select("id").single();
    if (result.error && publish) {
      result = await member.supabase.from("jobs").insert({ ...row, status: "draft" }).select("id").single();
      if (!result.error) asDraft++;
    }
    if (result.error || !result.data) continue;
    const id = result.data.id;
    if (d.requirements.length > 0) {
      await member.supabase.from("job_requirements").insert(d.requirements.map((r, index) => ({ job_id: id, position: index + 1, name: r.name, years: r.years ?? null })));
    }
    const questions = d.applyMode === "external" ? [] : [d.question1, d.question2].filter((q) => q.type !== "none");
    if (questions.length > 0) {
      await member.supabase.from("job_questions").insert(
        questions.map((q, index) => ({
          job_id: id,
          position: index + 1,
          type: q.type as "short_text" | "single_choice",
          prompt: q.prompt,
          options: q.type === "single_choice" ? q.optionList : null,
        }))
      );
    }
    created++;
  }
  if (created === 0) return { status: "error", code: "failed" };

  const complete = created === parsed.data.length;
  if (publish) await flash(complete && asDraft === 0 ? "jobsPublished" : "jobsPublishedPartly");
  else await flash(complete ? "jobDraftsCreated" : "jobDraftsCreatedPartly");
  const locale = parseLocale(formData.get("locale"));
  if (publish && asDraft < created) redirect({ href: "/dashboard/jobs", locale });
  redirect({ href: { pathname: "/dashboard/jobs", query: { status: "draft" } }, locale });
  return { status: "idle" };
}
