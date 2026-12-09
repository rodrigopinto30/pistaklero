import type { Metadata } from "next";
import { parseLanguages } from "@/lib/languages";
import { getLocale, getTranslations } from "next-intl/server";
import { Download, Eye, FileText } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentProfile, getCurrentUser } from "@/lib/auth/session";
import { countryOptions, formatMonth, languageOptions } from "@/lib/geo";
import { createClient } from "@/lib/supabase/server";
import { getPathname, Link, redirect } from "@/i18n/navigation";
import { AvatarForm } from "@/components/account/avatar-form";
import { MyCoverForm } from "@/components/account/cover-form";
import { PersonalForm } from "@/components/account/personal-form";
import { BasicsForm } from "./_components/basics-form";
import { CandidateSetupForm } from "./_components/candidate-setup-form";
import { BlockedCompanies } from "./_components/blocked-companies";
import { EntriesSection, type EntryItem } from "./_components/entries-section";
import { PreferencesForm } from "./_components/preferences-form";
import { SalaryForm } from "./_components/salary-form";
import { SectionCard as Section } from "@/components/section-card";
import { SkillsSection } from "./_components/skills-section";
import { Emoji } from "@/components/emoji";
import { avatarUrl, candidateCoverUrl } from "@/lib/storage";
import { BackLink } from "@/components/back-link";
import { CvImport } from "./_components/cv-import";
import { StoredCv } from "./_components/stored-cv";
import { MAX_ACHIEVEMENTS } from "@/lib/validation/profile";
import { isCvImportEnabled } from "@/lib/ai/extract-cv";
import { SurveySection } from "@/components/surveys/survey-section";
import { AreasForm } from "./_components/areas-form";
import type { Area } from "@/lib/areas";
import { SurveyCheck } from "@/components/surveys/survey-check";

// "Completar con mi CV" espera a que Claude lea el PDF (puede tardar cerca de un minuto).
export const maxDuration = 120;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Profile");
  return { title: t("metaTitle"), robots: { index: false } };
}

/** Las fechas van tal cual ("2024-03-01"): el campo de fecha las muestra con el formato del idioma. */
const toMonth = (date: string | null) => date ?? "";

export default async function ProfilePage() {
  const locale = await getLocale();
  if (!(await getCurrentUser())) {
    redirect({ href: { pathname: "/sign-in", query: { next: getPathname({ locale, href: "/profile" }) } }, locale });
  }
  const profile = await getCurrentProfile();
  if (!profile) redirect({ href: "/welcome", locale });
  if (profile?.role !== "candidate") redirect({ href: "/", locale });
  const userId = profile!.id;

  const supabase = await createClient();
  const [person, candidate, catalog, skills, experiences, education, certifications, projects, salary, blocked, survey, storedCv, achievements] = await Promise.all([
    supabase.from("people").select("first_name, middle_name, last_name, full_name, avatar_path").eq("user_id", userId).single(),
    supabase.from("candidates").select("*").eq("user_id", userId).single(),
    supabase.from("skills").select("id, name_es, name_en, category").order("slug"),
    supabase.from("candidate_skills").select("skill_id, level, skills(name_es, name_en)").eq("candidate_id", userId),
    supabase.from("candidate_experiences").select("*").eq("candidate_id", userId).order("start_date", { ascending: false }),
    supabase.from("candidate_education").select("*").eq("candidate_id", userId).order("start_date", { ascending: false }),
    supabase.from("candidate_certifications").select("*").eq("candidate_id", userId).order("issued_on", { ascending: false, nullsFirst: false }),
    supabase.from("candidate_projects").select("*").eq("candidate_id", userId).order("created_at", { ascending: false }),
    supabase.from("candidate_salary_expectations").select("*").eq("candidate_id", userId).maybeSingle(),
    supabase.from("candidate_blocked_companies").select("company_id, companies(name)").eq("candidate_id", userId),
    supabase.from("candidate_surveys").select("user_id").eq("user_id", userId).maybeSingle(),
    supabase.from("candidate_cvs").select("file_name, uploaded_at").eq("candidate_id", userId).maybeSingle(),
    supabase
      .from("candidate_achievements")
      .select("*")
      .eq("candidate_id", userId)
      .order("achieved_on", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false }),
  ]);

  const t = await getTranslations("Profile");
  const tCv = await getTranslations("CvImport");
  const c = candidate.data!;
  const skillName = (s: { name_es: string; name_en: string } | null) => (locale === "en" ? s?.name_en : s?.name_es) ?? "";
  const period = (start: string | null, end: string | null) =>
    start ? `${formatMonth(start, locale)} – ${end ? formatMonth(end, locale) : t("entries.present")}` : null;

  const entries: Record<"experience" | "education" | "certification" | "project" | "achievement", EntryItem[]> = {
    experience: (experiences.data ?? []).map((e) => ({
      id: e.id,
      heading: e.title,
      subheading: e.company_name,
      period: period(e.start_date, e.end_date),
      values: { title: e.title, companyName: e.company_name, startDate: toMonth(e.start_date), endDate: toMonth(e.end_date), description: e.description },
    })),
    education: (education.data ?? []).map((e) => ({
      id: e.id,
      heading: e.degree,
      subheading: e.institution,
      period: period(e.start_date, e.end_date),
      values: { degree: e.degree, institution: e.institution, startDate: toMonth(e.start_date), endDate: toMonth(e.end_date) },
    })),
    certification: (certifications.data ?? []).map((e) => ({
      id: e.id,
      heading: e.name,
      subheading: e.issuer,
      period: formatMonth(e.issued_on, locale),
      values: { name: e.name, issuer: e.issuer, issuedOn: toMonth(e.issued_on), credentialUrl: e.credential_url ?? "" },
    })),
    project: (projects.data ?? []).map((e) => ({
      id: e.id,
      heading: e.title,
      subheading: e.description,
      period: null,
      values: { title: e.title, description: e.description, url: e.url ?? "", repoUrl: e.repo_url ?? "" },
    })),
    achievement: (achievements.data ?? []).map((e) => ({
      id: e.id,
      heading: e.title,
      subheading: t(`entries.achievement.contexts.${e.context}`),
      period: formatMonth(e.achieved_on, locale),
      values: { title: e.title, context: e.context, description: e.description, result: e.result, achievedOn: toMonth(e.achieved_on), url: e.url ?? "" },
    })),
  };

  const countries = countryOptions(locale);
  const basicsSaved = {
    headline: c.headline,
    bio: c.bio,
    country: c.country ?? "",
    city: c.city ?? "",
    languages: JSON.stringify(parseLanguages(c.languages)),
    githubUrl: c.github_url ?? "",
    linkedinUrl: c.linkedin_url ?? "",
    websiteUrl: c.website_url ?? "",
  };

  // Recién creada la cuenta: todo el perfil en un solo formulario y un solo "Finalizar registro".
  if (!c.setup_completed_at) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8">
        <BackLink fallback="/" />
        <div className="flex flex-col gap-1">
          <h1 className="text-3xl font-semibold tracking-tight">
            {t("setup.title")} <Emoji symbol="🙋" />
          </h1>
          <p className="text-muted-foreground">{t("setup.subtitle")}</p>
        </div>
        <CandidateSetupForm
          locale={locale}
          name={person.data?.full_name ?? ""}
          saved={basicsSaved}
          countries={countries}
          languages={languageOptions(locale)}
          skills={(catalog.data ?? []).map((s) => ({ id: s.id, name: skillName(s) }))}
          cvImport={isCvImportEnabled()}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8">
      <SurveyCheck />
      <BackLink fallback="/" />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-3xl font-semibold tracking-tight">{t("title")} <Emoji symbol="🙋" /></h1>
          <p className="text-muted-foreground">{t("subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* El CV en formato Harvard: verlo en el navegador o descargarlo (la ruta arma el PDF). */}
          <a href={`/api/me/cv?lang=${locale}&view=1`} target="_blank" rel="noopener" className={buttonVariants({ variant: "outline" })}>
            <FileText aria-hidden="true" />
            {t("previewCv")}
            <span className="sr-only"> {t("newTab")}</span>
          </a>
          <a href={`/api/me/cv?lang=${locale}`} download className={buttonVariants({ variant: "outline" })}>
            <Download aria-hidden="true" />
            {t("downloadCv")}
          </a>
          <Link href={{ pathname: "/p/[slug]", params: { slug: c.slug } }} className={buttonVariants({ variant: "outline" })}>
            <Eye aria-hidden="true" />
            {t("viewPublic")}
          </Link>
          <p className="w-full text-sm text-muted-foreground">{t("cvHint")}</p>
        </div>
      </div>

      {isCvImportEnabled() && (
        <Section id="cv-import" title={tCv("title")}>
          <CvImport mode="profile" locale={locale} />
        </Section>
      )}

      {/* Dos columnas que crecen por separado: el contenido principal a la izquierda y las preferencias a la derecha. */}
      <div className="grid items-start gap-6 lg:grid-cols-3">
        <Section id="person" className="lg:col-span-3" title={t("person.title")} description={t("person.hint")}>
          <AvatarForm photoUrl={avatarUrl(person.data?.avatar_path)} name={person.data?.full_name ?? ""} />
          <MyCoverForm coverUrl={candidateCoverUrl(c.cover_path)} />
          <PersonalForm
            saved={{
              firstName: person.data?.first_name ?? "",
              middleName: person.data?.middle_name ?? "",
              lastName: person.data?.last_name ?? "",
            }}
          />
        </Section>
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Section id="basics" title={t("basics.title")}>
            <BasicsForm
              saved={{
                headline: c.headline,
                bio: c.bio,
                country: c.country ?? "",
                city: c.city ?? "",
                languages: JSON.stringify(parseLanguages(c.languages)),
                githubUrl: c.github_url ?? "",
                linkedinUrl: c.linkedin_url ?? "",
                websiteUrl: c.website_url ?? "",
              }}
              countries={countryOptions(locale)}
              languages={languageOptions(locale)}
            />
          </Section>
          <Section id="skills" title={t("skills.title")}>
            <SkillsSection
              catalog={(catalog.data ?? []).map((s) => ({ id: s.id, name: skillName(s), category: s.category }))}
              selected={(skills.data ?? []).map((s) => ({ skillId: s.skill_id, name: skillName(s.skills), level: s.level }))}
            />
          </Section>
          <Section id="projects" title={t("entries.project.title")}>
            <EntriesSection block="project" entries={entries.project} />
          </Section>
          <Section id="achievements" title={t("entries.achievement.title")}>
            <EntriesSection block="achievement" entries={entries.achievement} max={MAX_ACHIEVEMENTS} />
          </Section>
          <Section id="experience" title={t("entries.experience.title")}>
            <EntriesSection block="experience" entries={entries.experience} />
          </Section>
          <Section id="education" title={t("entries.education.title")}>
            <EntriesSection block="education" entries={entries.education} />
          </Section>
          <Section id="certifications" title={t("entries.certification.title")}>
            <EntriesSection block="certification" entries={entries.certification} />
          </Section>
        </div>
        <div className="flex flex-col gap-6">
          <Section id="cv-file" title={t("storedCv.title")}>
            <StoredCv saved={storedCv.data ? { fileName: storedCv.data.file_name, uploadedAt: storedCv.data.uploaded_at } : null} />
          </Section>
          <Section id="areas" title={t("areas.title")}>
            {c.areas.length === 0 && (
              <p className="rounded-xl bg-warn/10 p-3 text-sm">{t("areas.missing")}</p>
            )}
            <AreasForm saved={(c.areas[0] as Area | undefined) ?? null} />
          </Section>
          {/* Se responde una sola vez: después de enviarlo, la sección ya no aparece. */}
          {!survey.data && (
            <Section id="survey" title={t("survey.title")} description={t("survey.hint")}>
              <SurveySection audience="candidate" />
            </Section>
          )}
          <Section id="preferences" title={t("preferences.title")}>
            <PreferencesForm availability={c.availability} visibility={c.visibility} />
          </Section>
          <Section id="salary" title={t("salary.title")} description={t("salary.hint")}>
            <SalaryForm
              saved={
                salary.data
                  ? {
                      amount: String(salary.data.amount),
                      currency: salary.data.currency,
                      period: salary.data.period,
                      basis: salary.data.basis,
                      salaryVisibility: salary.data.visibility,
                    }
                  : null
              }
            />
          </Section>
          <Section id="blocked" title={t("blocked.title")} description={t("blocked.hint")}>
            <BlockedCompanies
              blocked={(blocked.data ?? []).map((b) => ({ id: b.company_id, name: b.companies?.name ?? "" }))}
            />
          </Section>
        </div>
      </div>
    </div>
  );
}
