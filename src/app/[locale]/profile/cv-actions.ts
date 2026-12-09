"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { parseLocale } from "@/i18n/locale";
import { extractCv, isCvImportEnabled } from "@/lib/ai/extract-cv";
import { getCurrentProfile } from "@/lib/auth/session";
import { type CvPrefill, hasAnything, missingFromProfile, normalizeCv } from "@/lib/cv-import/normalize";
import { flash } from "@/lib/flash.server";
import { LANGUAGE_LEVELS, MAX_LANGUAGES, parseLanguages } from "@/lib/languages";
import { checkCvFile } from "@/lib/cv-import/file";
import { storeCv } from "@/lib/cv/stored.server";
import { writeEntry } from "@/lib/profile/write-entry";
import { createClient } from "@/lib/supabase/server";
import { ACHIEVEMENT_CONTEXTS, basicsSchema, type EntryBlock } from "@/lib/validation/profile";

export type ReadCvState =
  | { status: "idle" }
  | { status: "ok"; cv: CvPrefill; attempt: number; kept?: boolean }
  | { status: "error"; attempt: number; kept?: boolean; code: "disabled" | "no_file" | "not_pdf" | "too_large" | "too_many_pages" | "limit" | "site_limit" | "refused" | "not_a_cv" | "failed" | "nothing_new" };

async function requireCandidate() {
  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "candidate" || profile.suspended_at) return null;
  return { supabase: await createClient(), userId: profile.id };
}

/**
 * Lee el CV en PDF con Claude y devuelve los datos limpios para completar el formulario. No guarda
 * datos: en el alta completa el formulario; en el perfil muestra lo que falta para elegir qué agregar.
 * El archivo se guarda solo si la persona marcó "Guardar este CV en mi perfil".
 */
export async function readCv(mode: "setup" | "profile", _prev: ReadCvState, formData: FormData): Promise<ReadCvState> {
  const attempt = Date.now();
  let kept = false;
  const fail = (code: Extract<ReadCvState, { status: "error" }>["code"]): ReadCvState => ({ status: "error", attempt, code, kept });
  const auth = await requireCandidate();
  if (!auth) return fail("failed");
  if (!isCvImportEnabled()) return fail("disabled");

  const file = formData.get("cv");
  if (!(file instanceof File) || file.size === 0) return fail("no_file");
  // Lo mismo que revisa el navegador antes de habilitar el botón, otra vez acá por si lo saltean.
  const check = await checkCvFile(file);
  if (check !== "ok") return fail(check);
  const pdf = Buffer.from(await file.arrayBuffer());
  // Si marcó la casilla, también queda como su CV (lo descargan las empresas donde se postule).
  kept = formData.get("keep") === "on" && (await storeCv(auth.supabase, auth.userId, file)) === "ok";

  // 5 por persona y 200 en todo el sitio por día: el gasto en la API tiene techo.
  const { data: slot, error: slotError } = await auth.supabase.rpc("take_cv_import_slot");
  if (slotError) return fail("failed");
  if (slot === "user_limit") return fail("limit");
  if (slot !== "ok") return fail("site_limit");

  const result = await extractCv(pdf);
  if (!result.ok) return fail(result.code);

  const locale = parseLocale(formData.get("locale"));
  const { data: catalog } = await auth.supabase.from("skills").select("id, name_es, name_en");
  const cv = normalizeCv(result.cv, catalog ?? [], locale);
  if (mode === "setup") return hasAnything(cv) ? { status: "ok", cv, attempt, kept } : fail("not_a_cv");

  const missing = missingFromProfile(cv, await currentProfile(auth.supabase, auth.userId));
  return hasAnything(missing) ? { status: "ok", cv: missing, attempt, kept } : fail("nothing_new");
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

async function currentProfile(supabase: Supabase, userId: string) {
  const [candidate, skills, experiences, education, certifications, projects, achievements] = await Promise.all([
    supabase.from("candidates").select("headline, bio, country, city, github_url, linkedin_url, website_url, languages").eq("user_id", userId).single(),
    supabase.from("candidate_skills").select("skill_id").eq("candidate_id", userId),
    supabase.from("candidate_experiences").select("title, company_name").eq("candidate_id", userId),
    supabase.from("candidate_education").select("degree, institution").eq("candidate_id", userId),
    supabase.from("candidate_certifications").select("name").eq("candidate_id", userId),
    supabase.from("candidate_projects").select("title").eq("candidate_id", userId),
    supabase.from("candidate_achievements").select("title").eq("candidate_id", userId),
  ]);
  const c = candidate.data;
  return {
    basics: {
      headline: c?.headline ?? "",
      bio: c?.bio ?? "",
      country: c?.country ?? "",
      city: c?.city ?? "",
      githubUrl: c?.github_url ?? "",
      linkedinUrl: c?.linkedin_url ?? "",
      websiteUrl: c?.website_url ?? "",
    },
    languages: parseLanguages(c?.languages).map((l) => l.code),
    skillIds: (skills.data ?? []).map((s) => s.skill_id),
    experience: (experiences.data ?? []).map((e) => ({ title: e.title, companyName: e.company_name })),
    education: (education.data ?? []).map((e) => ({ degree: e.degree, institution: e.institution })),
    certification: certifications.data ?? [],
    project: projects.data ?? [],
    achievement: achievements.data ?? [],
  };
}

// ---------------------------------------------------------------------------
// Agregar al perfil lo elegido del CV
// ---------------------------------------------------------------------------

const text = z.string().max(2000);
const prefillSchema = z.object({
  basics: z.object({ headline: text, bio: text, country: text, city: text, githubUrl: text, linkedinUrl: text, websiteUrl: text }),
  languages: z.array(z.object({ code: z.string().max(3), level: z.enum(LANGUAGE_LEVELS).nullable() })).max(20),
  skills: z.array(z.object({ id: z.uuid(), name: text })).max(30),
  experience: z.array(z.object({ title: text, companyName: text, startDate: text, endDate: text, current: z.boolean(), description: text })).max(20),
  education: z.array(z.object({ degree: text, institution: text, startDate: text, endDate: text, current: z.boolean() })).max(10),
  certification: z.array(z.object({ name: text, issuer: text, issuedOn: text, credentialUrl: text })).max(20),
  project: z.array(z.object({ title: text, description: text, url: text, repoUrl: text })).max(12),
  achievement: z.array(z.object({ title: text, context: z.enum(ACHIEVEMENT_CONTEXTS), description: text, result: text, achievedOn: text, url: text })).max(10),
});

export type AddFromCvState = { status: "idle" } | { status: "done"; skipped: number } | { status: "error" };

/**
 * Agrega al perfil lo que la persona marcó de su CV. Cada dato se vuelve a validar como si lo hubiera
 * escrito a mano, y los datos básicos solo se completan si estaban vacíos: nada de lo cargado se pisa.
 */
export async function addFromCv(_prev: AddFromCvState, formData: FormData): Promise<AddFromCvState> {
  const auth = await requireCandidate();
  if (!auth) return { status: "error" };
  let payload: unknown;
  try {
    payload = JSON.parse(String(formData.get("payload") ?? ""));
  } catch {
    return { status: "error" };
  }
  const parsed = prefillSchema.safeParse(payload);
  if (!parsed.success) return { status: "error" };
  const cv = parsed.data;
  const picked = new Set(formData.getAll("pick").map(String));
  let skipped = 0;

  // Datos básicos e idiomas: sobre lo que ya hay, sin pisar nada.
  const current = await currentProfile(auth.supabase, auth.userId);
  const { data: row } = await auth.supabase.from("candidates").select("languages").eq("user_id", auth.userId).single();
  const basics = { ...current.basics };
  for (const [field, value] of Object.entries(cv.basics) as [keyof typeof basics, string][]) {
    if (value && !basics[field] && picked.has(`basics.${field}`)) basics[field] = value;
  }
  const languages = [
    ...parseLanguages(row?.languages).map((l) => ({ code: l.code, level: l.level ?? "" })),
    ...cv.languages.filter((l) => picked.has(`languages.${l.code}`) && !current.languages.includes(l.code)).map((l) => ({ code: l.code, level: l.level ?? "" })),
  ];
  const valid = basicsSchema.safeParse({ ...basics, languages: languages.slice(0, MAX_LANGUAGES) });
  if (valid.success) {
    const b = valid.data;
    await auth.supabase
      .from("candidates")
      .update({
        headline: b.headline,
        bio: b.bio,
        country: b.country ?? null,
        city: b.city || null,
        languages: b.languages,
        github_url: b.githubUrl ?? null,
        linkedin_url: b.linkedinUrl ?? null,
        website_url: b.websiteUrl ?? null,
      })
      .eq("user_id", auth.userId);
  } else {
    skipped++;
  }

  const skillIds = cv.skills.filter((s) => picked.has(`skills.${s.id}`)).map((s) => s.id);
  if (skillIds.length > 0) {
    await auth.supabase
      .from("candidate_skills")
      .upsert(skillIds.map((skill_id) => ({ candidate_id: auth.userId, skill_id, level: "intermediate" as const })), { ignoreDuplicates: true });
  }

  const entries: [EntryBlock, Record<string, string>[]][] = [
    ["experience", cv.experience.map((e) => ({ ...e, current: e.current ? "on" : "" }))],
    ["education", cv.education.map((e) => ({ ...e, current: e.current ? "on" : "" }))],
    ["certification", cv.certification],
    ["project", cv.project],
    ["achievement", cv.achievement],
  ];
  for (const [block, items] of entries) {
    for (const [index, values] of items.entries()) {
      if (!picked.has(`${block}.${index}`)) continue;
      try {
        const { error } = await writeEntry(auth.supabase, auth.userId, block, null, values);
        if (error) skipped++;
      } catch {
        // Le falta algo obligatorio (por ejemplo, la fecha de inicio): se carga a mano.
        skipped++;
      }
    }
  }

  await flash(skipped > 0 ? "cvAddedPartly" : "cvAdded");
  refresh();
  return { status: "done", skipped };
}
