import { ChevronDown, FileText } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { requireRecruiterPage } from "@/lib/auth/guards";
import { findTemplate, JOB_TEMPLATES } from "@/lib/jobs/templates";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { loadJobFormOptions } from "../_components/form-data";
import { NewJobComposer } from "../_components/new-job-composer";
import { isJobImportEnabled } from "@/lib/ai/extract-posting";
import { Emoji } from "@/components/emoji";
import { BackLink } from "@/components/back-link";
import { type SurveyStats, SurveyInsights } from "@/components/surveys/survey-insights";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Jobs");
  return { title: t("metaNew"), robots: { index: false } };
}

const chip =
  "inline-flex min-h-10 items-center rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export default async function NewJobPage({ searchParams }: PageProps<"/[locale]/dashboard/jobs/new">) {
  const locale = (await getLocale()) as AppLocale;
  await requireRecruiterPage(locale, "/dashboard/jobs/new");
  const t = await getTranslations("Jobs");
  // Lo que esperan quienes buscan trabajo (totales anónimos; null hasta que haya respuestas suficientes).
  const [{ countries, timezones }, { data: stats }] = await Promise.all([loadJobFormOptions(locale), (await createClient()).rpc("candidate_survey_stats")]);
  const insights = stats ? (stats as unknown as SurveyStats) : null;
  const tInsights = await getTranslations("Surveys.candidate.insights");
  const template = findTemplate((await searchParams).plantilla);
  const copy = template?.[locale];

  return (
    <div className={`mx-auto flex w-full flex-col gap-6 px-4 py-8 ${insights ? "max-w-6xl" : "max-w-4xl"}`}>
      <BackLink fallback="/dashboard" />
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">{t("newTitle")} <Emoji symbol="📣" /></h1>
        <p className="text-muted-foreground">{t("newSubtitle")}</p>
      </div>

      {/* En celulares, plegado arriba (para no tener que bajar hasta el formulario); en pantallas anchas, al costado. */}
      {insights && (
        <details className="group rounded-2xl bg-card shadow-soft lg:hidden">
          <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3 p-5 font-semibold">
            <span>
              {tInsights("title")} <Emoji symbol="💬" />
            </span>
            <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
          </summary>
          <div className="px-5 pb-5">
            <SurveyInsights audience="candidate" stats={insights} variant="inline" idPrefix="insights-mobile" />
          </div>
        </details>
      )}

      <div className={insights ? "grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]" : "contents"}>
        <div className="flex min-w-0 flex-col gap-6">
        {/* La key rearma el formulario al cambiar de plantilla (los campos usan defaultValue); lo leído de una imagen o texto, también. */}
        <NewJobComposer
          formKey={template?.slug ?? "blank"}
          locale={locale}
          countries={countries}
          timezones={timezones}
          importEnabled={isJobImportEnabled()}
          saved={{
            language: locale,
            area: template?.area ?? "",
            seniority: template?.seniority ?? "junior",
            employmentType: "full_time",
            workMode: "remote",
            countryScope: "unspecified",
            salaryCurrency: "USD",
            salaryPeriod: "month",
            salaryBasis: "gross",
            applyMode: "pistaklero",
            question1Type: "none",
            question2Type: "none",
            ...(copy ? { title: copy.title, description: copy.description } : {}),
            requirements: JSON.stringify((template?.requirements ?? []).map((r) => ({ name: r[locale], years: "" }))),
          }}
        >
          <nav aria-labelledby="templates-title" className="flex flex-col gap-3 rounded-2xl bg-card shadow-soft p-5">
            <h2 id="templates-title" className="flex items-center gap-2 font-semibold">
              <FileText aria-hidden="true" className="size-4 text-primary" />
              {t("templates.title")}
            </h2>
            <p className="text-sm text-muted-foreground">{t("templates.hint")}</p>
            <ul className="flex flex-wrap gap-2">
              {JOB_TEMPLATES.map((item) => {
                const current = item.slug === template?.slug;
                return (
                  <li key={item.slug}>
                    <Link
                      href={{ pathname: "/dashboard/jobs/new", query: { plantilla: item.slug } }}
                      aria-current={current ? "true" : undefined}
                      className={`${chip} ${current ? "bg-primary text-primary-foreground" : "bg-secondary hover:bg-muted"}`}
                    >
                      {item[locale].title}
                    </Link>
                  </li>
                );
              })}
              {template && (
                <li>
                  <Link href="/dashboard/jobs/new" className={`${chip} text-muted-foreground underline underline-offset-4`}>
                    {t("templates.blank")}
                  </Link>
                </li>
              )}
            </ul>
          </nav>
        </NewJobComposer>
        </div>

        {insights && (
          // Se queda a la vista mientras se completa la oferta; si es más alta que la pantalla, se desplaza sola.
          <aside
            aria-labelledby="insights-side-candidate"
            tabIndex={0}
            className="hidden rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 lg:-m-3 lg:p-3 focus-visible:outline-ring lg:sticky lg:top-44 lg:block lg:max-h-[calc(100dvh-12rem)] lg:overflow-y-auto lg:overscroll-contain scrollbar-soft"
          >
            <SurveyInsights audience="candidate" stats={insights} variant="cards" idPrefix="insights-side" />
          </aside>
        )}
      </div>
    </div>
  );
}
