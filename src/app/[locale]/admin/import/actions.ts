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
import { dbErrorCode, errorState, type FormState, formValues, successState, zodFieldErrors } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";
import { importedJobSchema } from "@/lib/validation/import";

const DAY_MS = 86_400_000;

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

/** Paso 2: el admin revisa y publica cada posición. La empresa se crea sin reclamar si no existe. */
export async function publishImportedJob(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData);
  if (!(await isAdmin())) return errorState(values, {}, "unknown");

  const parsed = importedJobSchema.safeParse(values);
  if (!parsed.success) return errorState(values, zodFieldErrors(parsed.error));
  const d = parsed.data;

  const supabase = await createClient();
  // Sin empresa en el posteo: la confidencial (no tiene página). Si no, la del nombre, sin reclamar.
  const { data: companyId, error: companyError } = d.confidential
    ? await supabase.rpc("admin_confidential_company")
    : await supabase.rpc("admin_upsert_unclaimed_company", { p_name: d.companyName, p_website_url: d.companyWebsite ?? "" });
  // El dominio ya es de una empresa registrada: no se importan ofertas a su nombre.
  if (companyError?.message === "company_exists") return errorState(values, { companyWebsite: { code: "invalid" } }, "company_exists");
  if (companyError || !companyId) return errorState(values, {}, dbErrorCode(companyError));

  const { error } = await supabase.from("jobs").insert({
    company_id: companyId,
    source: "imported",
    status: "published",
    external_provider: "manual",
    external_url: d.externalUrl,
    title: d.title,
    summary: d.summary,
    language: d.language,
    seniority: d.seniority,
    employment_type: d.employmentType,
    work_mode: d.workMode,
    countries: d.country ? [d.country] : [],
    city: d.city || null,
    salary_min: d.salaryMin ?? null,
    salary_max: d.salaryMax ?? null,
    salary_currency: d.salaryCurrency ?? null,
    salary_period: d.salaryPeriod ?? null,
    salary_basis: d.salaryBasis ?? null,
    valid_through: new Date(Date.now() + Number(d.validDays) * DAY_MS).toISOString(),
  });
  if (error) return errorState(values, {}, dbErrorCode(error));
  return successState();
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
