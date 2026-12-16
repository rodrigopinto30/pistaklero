import type { Metadata } from "next";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ApplicationStatusBadge } from "@/components/applications/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { FileText } from "lucide-react";
import { getCurrentProfile, getCurrentUser } from "@/lib/auth/session";
import { employerOf } from "@/lib/jobs/employer";
import { timeAgo } from "@/lib/jobs/time";
import { createClient } from "@/lib/supabase/server";
import { getPathname, Link, redirect } from "@/i18n/navigation";
import { withdrawApplication } from "./actions";
import { removeExternalApplication, setExternalStage } from "@/lib/applications/actions";
import { isStaleExternal } from "@/lib/applications/stale";
import { EXTERNAL_STAGES, ExternalStageBadge, ExternalTimeline } from "@/components/applications/external-timeline";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Emoji } from "@/components/emoji";
import { ConfirmButton } from "@/components/confirm-button";
import { BackLink } from "@/components/back-link";
import { ApplicationTimeline } from "@/components/applications/timeline";
import { type SurveyStats, SurveyInsights } from "@/components/surveys/survey-insights";
import { COMPANY_SURVEY_ENABLED } from "@/lib/surveys/questions";
import { FEEDBACK_CRITERIA, type FeedbackCriterion } from "@/lib/applications/feedback";

const OPEN = ["received", "viewed", "in_review", "shortlisted", "interview"];

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Applications");
  return { title: t("metaTitle"), robots: { index: false } };
}

export default async function MyApplicationsPage() {
  const locale = await getLocale();
  if (!(await getCurrentUser())) {
    redirect({ href: { pathname: "/sign-in", query: { next: getPathname({ locale, href: "/my-applications" }) } }, locale });
  }
  const profile = await getCurrentProfile();
  if (!profile) redirect({ href: "/welcome", locale });
  if (profile?.role !== "candidate") redirect({ href: "/", locale });

  const t = await getTranslations("Applications");
  const tConfirm = await getTranslations("Confirm");
  const tFeedback = await getTranslations("Feedback");
  const tJobs = await getTranslations("Jobs");
  const format = await getFormatter();
  const supabase = await createClient();
  const { data: applications } = await supabase
    .from("applications")
    .select("id, status, created_at, status_changed_at, rejection_message, rejection_reason, feedback_skills, feedback_criteria, jobs(title, slug, language, end_reason, external_employer, employer_name, companies(name, slug)), application_events(to_status, created_at), application_cvs(file_name)")
    .eq("candidate_id", profile!.id)
    .order("created_at", { ascending: false });
  // Las que contó que hizo en el sitio de la empresa ("¿Te postulaste?" → "Sí").
  const { data: external } = await supabase
    .from("external_applications")
    .select("job_id, created_at, stage, stage_changed_at, jobs(title, slug, language, external_employer, employer_name, companies(name, slug)), external_application_events(stage, created_at)")
    .order("created_at", { ascending: false });
  // Cómo contratan las empresas (totales anónimos; el cuestionario de empresas todavía no se muestra).
  const companyStats = COMPANY_SURVEY_ENABLED ? (await supabase.rpc("company_survey_stats")).data : null;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8">
      <BackLink fallback="/" />
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">{t("title")} <Emoji symbol="📬" /></h1>
        <p className="text-muted-foreground">{t("subtitle")}</p>
      </div>

      {companyStats && <SurveyInsights audience="company" stats={companyStats as unknown as SurveyStats} />}

      {(applications ?? []).length === 0 && (external ?? []).length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-2xl bg-card shadow-soft p-6">
          <p>{t("empty")}</p>
          <Link href="/" className={buttonVariants()}>
            {t("browse")}
          </Link>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {applications!.map((application) => {
            const job = application.jobs;
            const employer = job ? employerOf(job, tJobs("confidentialCompany")) : null;
            return (
              <li key={application.id} className="flex flex-col gap-3 rounded-2xl bg-card shadow-soft p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-col gap-1">
                    <h2 lang={job?.language} className="text-lg font-semibold">
                      {job ? (
                        <Link href={{ pathname: "/jobs/[slug]", params: { slug: job.slug } }} className="underline-offset-4 hover:underline">
                          {job.title}
                        </Link>
                      ) : (
                        t("removedJob")
                      )}
                    </h2>
                    {employer?.company ? (
                      <Link
                        href={{ pathname: "/companies/[slug]", params: { slug: employer.company.slug } }}
                        className="inline-flex min-h-6 items-center self-start text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                      >
                        {employer.name}
                      </Link>
                    ) : (
                      employer && <span className="text-sm text-muted-foreground">{employer.name}</span>
                    )}
                  </div>
                  <ApplicationStatusBadge status={application.status} />
                </div>
                <p className="text-sm text-muted-foreground">
                  {t("appliedOn", { date: format.dateTime(new Date(application.created_at), { dateStyle: "medium" }) })} ·{" "}
                  {t("lastChange", { when: timeAgo(application.status_changed_at, locale) })}
                </p>
                {application.status === "rejected" && application.rejection_reason && (
                  <p className="text-sm">
                    <span className="font-medium">{t("reasonLabel")}:</span> {t(`reasons.${application.rejection_reason}`)}
                  </p>
                )}
                {application.status === "job_closed" && (
                  <p className="text-sm">{t(`endReasons.${job?.end_reason ?? "cancelled"}`)}</p>
                )}
                {(application.status === "rejected" || application.status === "job_closed") &&
                  application.feedback_skills.length + application.feedback_criteria.length > 0 && (
                    <div className="flex flex-col gap-1.5">
                      <p id={`prioritized-${application.id}`} className="text-sm font-medium">
                        {t("prioritizedLabel")}
                      </p>
                      <ul aria-labelledby={`prioritized-${application.id}`} className="flex flex-wrap gap-1.5">
                        {[
                          ...application.feedback_skills,
                          ...application.feedback_criteria
                            .filter((key): key is FeedbackCriterion => (FEEDBACK_CRITERIA as readonly string[]).includes(key))
                            .map((key) => tFeedback(`criteria.${key}`)),
                        ].map((label) => (
                          <li key={label} className="rounded-full bg-secondary px-2.5 py-1 text-xs">
                            {label}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                {(application.status === "rejected" || application.status === "job_closed") && application.rejection_message && (
                  <blockquote className="border-l-2 border-input pl-4 text-sm whitespace-pre-line">{application.rejection_message}</blockquote>
                )}
                <ApplicationTimeline status={application.status} createdAt={application.created_at} events={application.application_events ?? []} />
                {/* El CV que le llegó a la empresa (una copia: no cambia aunque cambie "Mi CV"). */}
                {application.application_cvs && (
                  <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    <FileText aria-hidden="true" className="size-4 shrink-0" />
                    {t("cvSent")}{" "}
                    <a href={`/api/applications/${application.id}/cv`} className="font-medium text-foreground underline-offset-4 hover:underline">
                      {application.application_cvs.file_name}
                    </a>
                  </p>
                )}
                {OPEN.includes(application.status) && (
                  <form action={withdrawApplication}>
                    <input type="hidden" name="applicationId" value={application.id} />
                    <ConfirmButton variant="ghost" ariaLabel={t("withdrawFrom", { job: job?.title ?? "" })} title={tConfirm("withdraw.title", { job: job?.title ?? "" })} description={tConfirm("withdraw.description")} confirmLabel={tConfirm("withdrawConfirm")}>
                      {t("withdraw")}
                    </ConfirmButton>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {(external ?? []).length > 0 && (
        <section aria-labelledby="external-title" className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h2 id="external-title" className="text-xl font-semibold tracking-tight">
              {t("external.title")} <Emoji symbol="🌐" />
            </h2>
            <p className="text-sm text-muted-foreground">{t("external.hint")}</p>
          </div>
          <ul className="flex flex-col gap-3">
            {external!.map((item) => (
              <li key={item.job_id} className="flex flex-col gap-4 rounded-2xl bg-card p-5 shadow-soft">
                <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-col gap-1">
                  {item.jobs ? (
                    <Link href={{ pathname: "/jobs/[slug]", params: { slug: item.jobs.slug } }} lang={item.jobs.language} className="font-semibold underline-offset-4 hover:underline">
                      {item.jobs.title}
                    </Link>
                  ) : (
                    <span className="font-semibold">{t("removedJob")}</span>
                  )}
                  <span className="text-sm text-muted-foreground">
                    {item.jobs && employerOf(item.jobs, tJobs("confidentialCompany")).name}
                    {" · "}
                    {t("external.appliedOn", { date: format.dateTime(new Date(item.created_at), { dateStyle: "medium" }) })}
                  </span>
                </div>
                <ExternalStageBadge stage={item.stage} />
                </div>
                <ExternalTimeline stage={item.stage} createdAt={item.created_at} events={item.external_application_events ?? []} />
                {/* Pasado un mes sin novedades, la sugerencia de un clic. */}
                {isStaleExternal(item.stage, item.stage_changed_at) && (
                  <form action={setExternalStage} className="flex flex-col gap-3 rounded-xl bg-warn/10 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <input type="hidden" name="jobId" value={item.job_id} />
                    <input type="hidden" name="stage" value="no_response" />
                    <p className="text-sm">{t("external.staleHint")}</p>
                    <Button type="submit" variant="secondary" className="shrink-0">
                      {t("external.markNoResponse")}
                      <span className="sr-only">: {item.jobs?.title}</span>
                    </Button>
                  </form>
                )}
                <div className="flex flex-wrap items-end justify-between gap-3">
                <form action={setExternalStage} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="jobId" value={item.job_id} />
                  <div className="flex flex-col gap-2">
                    <label htmlFor={`stage-${item.job_id}`} className="text-sm font-medium">
                      {t("external.howIsItGoing")}
                      <span className="sr-only"> ({item.jobs?.title})</span>
                    </label>
                    <NativeSelect id={`stage-${item.job_id}`} name="stage" defaultValue={item.stage} className="w-56">
                      {EXTERNAL_STAGES.map((stage) => (
                        <option key={stage} value={stage}>
                          {t(`external.stages.${stage}`)}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                  <Button type="submit" variant="secondary">
                    {t("external.update")}
                  </Button>
                </form>
                <form action={removeExternalApplication}>
                  <input type="hidden" name="jobId" value={item.job_id} />
                  <ConfirmButton variant="destructive" ariaLabel={t("external.removeFrom", { job: item.jobs?.title ?? "" })} title={t("external.removeTitle", { job: item.jobs?.title ?? "" })} description={t("external.removeHint")} confirmLabel={tConfirm("remove")}>
                    {t("external.remove")}
                  </ConfirmButton>
                </form>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
