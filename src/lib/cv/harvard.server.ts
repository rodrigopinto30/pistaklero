import "server-only";
import { getTranslations } from "next-intl/server";
import type { AppLocale } from "@/i18n/routing";
import { loadCvFonts } from "@/lib/cv/fonts";
import { type CvData, renderCv } from "@/lib/cv/render";
import { plainForPdf } from "@/lib/editor/text";
import { countryName, formatMonth } from "@/lib/geo";
import { describeLanguages } from "@/lib/languages";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * El CV en formato Harvard (PDF) armado desde el perfil. Lo usa la propia persona (con su email) y la
 * empresa donde se postuló cuando no subió un CV propio (sin email: se contactan por mensajes). Lee
 * con el cliente de quien pide, así que las reglas de la base deciden qué puede ver.
 */
export async function harvardCv(supabase: Supabase, candidateId: string, locale: AppLocale, email: string | null) {
  const t = await getTranslations({ locale, namespace: "Cv" });
  const [candidate, experiences, education, projects, certifications, skills, achievements] = await Promise.all([
    supabase.from("candidates").select("*, people(full_name)").eq("user_id", candidateId).single(),
    supabase.from("candidate_experiences").select("*").eq("candidate_id", candidateId).order("start_date", { ascending: false }),
    supabase.from("candidate_education").select("*").eq("candidate_id", candidateId).order("start_date", { ascending: false }),
    supabase.from("candidate_projects").select("*").eq("candidate_id", candidateId).order("created_at", { ascending: false }),
    supabase.from("candidate_certifications").select("*").eq("candidate_id", candidateId).order("issued_on", { ascending: false, nullsFirst: false }),
    supabase.from("candidate_skills").select("level, skills(name_es, name_en)").eq("candidate_id", candidateId),
    supabase
      .from("candidate_achievements")
      .select("*")
      .eq("candidate_id", candidateId)
      .order("achieved_on", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false }),
  ]);
  const c = candidate.data;
  if (!c) return null;

  const period = (start: string, end: string | null) => `${formatMonth(start, locale)} – ${end ? formatMonth(end, locale) : t("present")}`;
  const tLevels = await getTranslations({ locale, namespace: "Languages.levels" });
  const tProfile = await getTranslations({ locale, namespace: "Profile" });
  const data: CvData = {
    fullName: c.people?.full_name ?? "",
    headline: c.headline,
    bio: plainForPdf(c.bio),
    location: [c.city, countryName(c.country, locale)].filter(Boolean).join(", ") || null,
    email,
    links: [c.website_url, c.linkedin_url, c.github_url].filter((url): url is string => Boolean(url)),
    languages: describeLanguages(c.languages, locale, (level) => tLevels(level)).map((language) => language.text),
    skills: (skills.data ?? []).map((s) => (locale === "en" ? s.skills?.name_en : s.skills?.name_es)).filter((name): name is string => Boolean(name)),
    experiences: (experiences.data ?? []).map((e) => ({ title: e.title, company: e.company_name, period: period(e.start_date, e.end_date), description: plainForPdf(e.description) })),
    education: (education.data ?? []).map((e) => ({ degree: e.degree, institution: e.institution, period: period(e.start_date, e.end_date) })),
    projects: (projects.data ?? []).map((p) => ({
      title: p.title,
      links: [p.url, p.repo_url].filter((url): url is string => Boolean(url)),
      description: plainForPdf(p.description),
    })),
    achievements: (achievements.data ?? []).map((a) => ({
      title: a.title,
      detail: [tProfile(`entries.achievement.contexts.${a.context}`), a.achieved_on ? formatMonth(a.achieved_on, locale) : null].filter(Boolean).join(" · "),
      description: plainForPdf(a.description),
      result: a.result,
      url: a.url,
    })),
    certifications: (certifications.data ?? []).map((cert) => ({
      name: cert.name,
      detail: [cert.issuer, cert.issued_on ? formatMonth(cert.issued_on, locale) : null].filter(Boolean).join(" · "),
      url: cert.credential_url,
    })),
  };

  const pdf = await renderCv(
    data,
    {
      about: t("about"),
      experience: t("experience"),
      education: t("education"),
      projects: t("projects"),
      certifications: t("certifications"),
      achievements: t("achievements"),
      result: t("result"),
      skills: t("skills"),
      languages: t("languages"),
      skillsSection: t("skillsSection"),
    },
    locale,
    await loadCvFonts()
  );

  return { pdf, slug: c.slug };
}
