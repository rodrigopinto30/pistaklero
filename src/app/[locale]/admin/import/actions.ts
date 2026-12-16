"use server";

import { flash } from "@/lib/flash.server";
import { refresh } from "next/cache";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/session";
import { BOARD_TOKEN, PROVIDERS } from "@/lib/import/providers";
import { syncImportSource } from "@/lib/import/sync";
import { extractImport, isJobImportEnabled } from "@/lib/ai/extract-posting";
import { normalizeImport } from "@/lib/job-import/normalize-import";
import { postingSourceFromForm } from "@/lib/job-import/source.server";
import type { ReadPostingErrorCode, ReadPostingState } from "@/app/[locale]/dashboard/jobs/import-actions";
import { dbErrorCode, errorState, type FieldError, type FormErrorCode, type FormState, formValues, successState, zodFieldErrors } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";
import { importedJobSchema } from "@/lib/validation/import";
import { toValidThrough } from "@/lib/jobs/closing-date";
import { requirementsFromForm } from "@/lib/validation/job";


async function isAdmin() {
  const profile = await getCurrentProfile();
  return profile?.role === "admin" && !profile.suspended_at;
}

/**
 * Paso 1: Claude lee la oferta (captura, PDF o texto pegado) y propone, por posición, los campos del
 * formulario de revisión. Nada se publica todavía. Sin tope diario: solo lo usa el admin.
 */
export async function readImportPosting(_prev: ReadPostingState, formData: FormData): Promise<ReadPostingState> {
  const attempt = Date.now();
  const fail = (code: ReadPostingErrorCode): ReadPostingState => ({ status: "error", attempt, code });
  if (!(await isAdmin())) return fail("failed");
  if (!isJobImportEnabled()) return fail("disabled");
  const read = await postingSourceFromForm(formData);
  if (!read.ok) return fail(read.code);
  const result = await extractImport(read.source);
  if (!result.ok) return fail(result.code);
  return { status: "ok", attempt, positions: normalizeImport(result.posting) };
}

type ImportedJob = z.infer<typeof importedJobSchema>;
type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * No se crea ninguna empresa: la oferta queda a nombre de la oficial y lleva escrito de quién es (o nada:
 * "Empresa confidencial"). Si el dominio es de una empresa registrada en el sitio, no se importan ofertas a
 * su nombre (`company_exists`).
 */
async function employerError(supabase: Supabase, d: ImportedJob): Promise<FormErrorCode | null> {
  if (d.confidential || !d.companyWebsite) return null;
  const { data, error } = await supabase.rpc("admin_employer_registered", { p_website_url: d.companyWebsite });
  if (error) return dbErrorCode(error);
  return data ? "company_exists" : null;
}

function jobRow(d: ImportedJob, officialId: string) {
  return {
    company_id: officialId,
    external_employer: true,
    employer_name: d.confidential ? null : d.companyName,
    employer_website: d.confidential ? null : (d.companyWebsite ?? null),
    source: "imported" as const,
    status: "published" as const,
    external_provider: "manual" as const,
    external_url: d.externalUrl,
    title: d.title,
    summary: d.summary,
    language: d.language,
    seniority: d.seniority,
    employment_type: d.employmentType,
    work_mode: d.workMode,
    countries: d.countryScope === "countries" ? d.countries : [],
    regions: d.countryScope === "countries" ? d.regions : [],
    is_global: d.countryScope === "global",
    city: d.city || null,
    salary_min: d.salaryMin ?? null,
    salary_max: d.salaryMax ?? null,
    salary_currency: d.salaryCurrency ?? null,
    salary_period: d.salaryPeriod ?? null,
    salary_basis: d.salaryBasis ?? null,
    valid_through: toValidThrough(d.validThrough),
  };
}

/**
 * Las habilidades de las ofertas recién publicadas, en un solo insert. Si falla, no queda nada publicado a
 * medias: se borran las ofertas y el admin reintenta.
 */
async function saveRequirements(supabase: Supabase, ids: string[], jobs: ImportedJob[]) {
  const rows = ids.flatMap((job_id, i) => jobs[i]!.requirements.map((r, n) => ({ job_id, position: n + 1, name: r.name, years: r.years ?? null })));
  if (rows.length === 0) return true;
  const { error } = await supabase.from("job_requirements").insert(rows);
  if (!error) return true;
  await Promise.all(ids.map((id) => supabase.rpc("admin_delete_job", { p_job_id: id })));
  return false;
}

/** Lo publicado, para mostrarlo con su enlace al terminar. */
export type PublishedJob = { title: string; slug: string };
export type PublishImportedJobState = FormState | { status: "success"; savedAt: number; jobs: PublishedJob[] };

/** Paso 2 (una posición): el admin la revisa y la publica. */
export async function publishImportedJob(_prev: PublishImportedJobState, formData: FormData): Promise<PublishImportedJobState> {
  // Un campo por país: van juntos, separados por comas (así también se vuelven a mostrar si hay errores).
  const values = {
    ...formValues(formData),
    countries: formData.getAll("countries").map(String).join(","),
    regions: formData.getAll("regions").map(String).join(","),
    requirements: JSON.stringify(requirementsFromForm(formData)),
  };
  if (!(await isAdmin())) return errorState(values, {}, "unknown");

  const parsed = importedJobSchema.safeParse(values);
  if (!parsed.success) return errorState(values, zodFieldErrors(parsed.error));

  const supabase = await createClient();
  const code = await employerError(supabase, parsed.data);
  if (code) return errorState(values, code === "company_exists" ? { companyWebsite: { code: "invalid" } } : {}, code);
  const { data: officialId } = await supabase.rpc("official_company_id");
  if (!officialId) return errorState(values, {}, "unknown");

  const { data, error } = await supabase.from("jobs").insert(jobRow(parsed.data, officialId)).select("id, title, slug").single();
  if (error || !data) return errorState(values, {}, dbErrorCode(error));
  if (!(await saveRequirements(supabase, [data.id], [parsed.data]))) return errorState(values, {}, "unknown");
  return { ...successState(), jobs: [{ title: data.title, slug: data.slug }] } as PublishImportedJobState;
}

// El campo más largo es la descripción: 8000 visibles, hasta el triple con las etiquetas de formato.
const valuesSchema = z.record(z.string(), z.string().max(24000));
/** Una oferta trae pocas posiciones: el tope evita pedidos enormes. */
const MAX_POSITIONS = 20;

/** Paso 2 (varias posiciones), al pasar de una a la siguiente en el asistente: solo valida. */
export async function checkImportedJob(values: Record<string, string>): Promise<{ ok: true } | { ok: false; fieldErrors: Record<string, FieldError> }> {
  const input = valuesSchema.safeParse(values);
  if (!input.success || !(await isAdmin())) return { ok: false, fieldErrors: {} };
  const parsed = importedJobSchema.safeParse(input.data);
  return parsed.success ? { ok: true } : { ok: false, fieldErrors: zodFieldErrors(parsed.error) };
}

export type PublishImportedJobsState =
  | { status: "idle" }
  | { status: "done"; run: number; jobs: PublishedJob[] }
  | { status: "error"; run: number; code: string; index?: number; fieldErrors?: Record<string, FieldError> };

/**
 * Paso 3 (varias posiciones): publica las que el admin confirmó. Primero se valida todo; después las
 * ofertas se insertan juntas, así no quedan publicadas a medias.
 * `index` dice cuál posición del lote falló (para volver a ella con el campo marcado).
 */
export async function publishImportedJobs(_prev: PublishImportedJobsState, formData: FormData): Promise<PublishImportedJobsState> {
  const run = Date.now();
  const fail = (code: string, index?: number, fieldErrors?: Record<string, FieldError>): PublishImportedJobsState => ({ status: "error", run, code, index, fieldErrors });
  if (!(await isAdmin())) return fail("unknown");

  let payload: unknown;
  try {
    payload = JSON.parse(String(formData.get("payload") ?? ""));
  } catch {
    return fail("unknown");
  }
  const input = z.array(valuesSchema).min(1).max(MAX_POSITIONS).safeParse(payload);
  if (!input.success) return fail("unknown");

  const jobs: ImportedJob[] = [];
  for (const [index, values] of input.data.entries()) {
    const parsed = importedJobSchema.safeParse(values);
    if (!parsed.success) return fail("invalid", index, zodFieldErrors(parsed.error));
    jobs.push(parsed.data);
  }

  const supabase = await createClient();
  for (const [index, d] of jobs.entries()) {
    const code = await employerError(supabase, d);
    if (code) return fail(code, index, code === "company_exists" ? { companyWebsite: { code: "invalid" } } : undefined);
  }
  const { data: officialId } = await supabase.rpc("official_company_id");
  if (!officialId) return fail("unknown");
  const rows = jobs.map((d) => jobRow(d, officialId));

  // Las filas vuelven en el orden en que se insertaron: cada una con sus habilidades.
  const { data, error } = await supabase.from("jobs").insert(rows).select("id, title, slug");
  if (error || !data) return fail(dbErrorCode(error));
  if (!(await saveRequirements(supabase, data.map((job) => job.id), jobs))) return fail("unknown");
  return { status: "done", run, jobs: data.map(({ title, slug }) => ({ title, slug })) };
}

// ---------------------------------------------------------------------------
// Tableros sincronizados (Greenhouse, Lever, Ashby, Workable)
// ---------------------------------------------------------------------------

export type SourceState = { status: "idle" } | { status: "done"; run: number } | { status: "error"; code: string; run: number };

const sourceSchema = z.object({
  companyName: z.string().trim().min(2).max(80),
  websiteUrl: z.union([z.literal(""), z.url({ protocol: /^https$/ })]),
  provider: z.enum(PROVIDERS),
  boardToken: z.string().trim().regex(BOARD_TOKEN),
});

/** Agrega un tablero y lo sincroniza en el momento, para ver enseguida si el identificador es correcto. */
export async function addImportSource(_prev: SourceState, formData: FormData): Promise<SourceState> {
  const run = Date.now();
  if (!(await isAdmin())) return { status: "error", code: "unknown", run };
  const parsed = sourceSchema.safeParse({
    companyName: formData.get("companyName"),
    websiteUrl: String(formData.get("websiteUrl") ?? "").trim(),
    provider: formData.get("provider"),
    boardToken: formData.get("boardToken"),
  });
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return { status: "error", code: typeof field === "string" ? `invalid_${field}` : "unknown", run };
  }

  const supabase = await createClient();
  const { data: sourceId, error } = await supabase.rpc("admin_add_import_source", {
    p_company_name: parsed.data.companyName,
    p_website_url: parsed.data.websiteUrl,
    p_provider: parsed.data.provider,
    p_board_token: parsed.data.boardToken,
  });
  if (error || !sourceId) {
    const code = error?.message === "source_exists" || error?.message === "company_exists" ? error.message : "unknown";
    return { status: "error", code, run };
  }
  await syncImportSource(sourceId);
  refresh();
  return { status: "done", run };
}

export async function syncSourceNow(formData: FormData) {
  const sourceId = z.uuid().safeParse(formData.get("sourceId"));
  if (!(await isAdmin()) || !sourceId.success) return;
  await syncImportSource(sourceId.data);
  await flash("done");
  refresh();
}

export async function setSourceActive(formData: FormData) {
  const sourceId = z.uuid().safeParse(formData.get("sourceId"));
  if (!(await isAdmin()) || !sourceId.success) return;
  const supabase = await createClient();
  await supabase.rpc("admin_set_import_source_active", { p_source_id: sourceId.data, p_active: formData.get("active") === "true" });
  await flash("done");
  refresh();
}
