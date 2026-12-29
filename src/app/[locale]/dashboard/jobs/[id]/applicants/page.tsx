import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { ApplicationStatusBadge, type ApplicationStatus } from "@/components/applications/status-badge";
import { requireRecruiterPage } from "@/lib/auth/guards";
import { timeAgo } from "@/lib/jobs/time";
import { createClient } from "@/lib/supabase/server";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { StatusForm } from "./_components/status-form";
import { ViewedMarker } from "./_components/viewed-marker";
import { ApplicationTimeline } from "@/components/applications/timeline";
import { MessageButton } from "@/components/messages/message-button";
import { Button, buttonVariants } from "@/components/ui/button";
import { Check, Download, FileX, X } from "lucide-react";
import { languageName } from "@/lib/geo";
import { type ApplicantProfile, type MatchSource, matchRequirement, salaryInRange } from "@/lib/applicants/match";
import { type ApplicantMeta, ApplicantsBoard } from "./_components/applicants-board";
import { MeetingBadge } from "./_components/meeting-badge";
import { ScheduleMeeting } from "./_components/schedule-meeting";
import { TeamFeedback, type TeamSummary } from "./_components/team-feedback";
import { CALENDAR_ENABLED } from "@/lib/calendar/enabled";
import { type NextMeeting, nextMeeting } from "@/lib/calendar/invitations";

const TABS = {
  received: ["received"],
  viewed: ["viewed", "in_review"],
  shortlisted: ["shortlisted"],
  interview: ["interview"],
  closed: ["hired", "rejected", "no_response", "withdrawn", "job_closed"],
} as const satisfies Record<string, readonly ApplicationStatus[]>;
type Tab = keyof typeof TABS;
const OPEN = ["received", "viewed", "in_review", "shortlisted", "interview"] as const;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Applicants");
  return { title: t("metaTitle"), robots: { index: false } };
}

export default async function ApplicantsPage({ params, searchParams }: PageProps<"/[locale]/dashboard/jobs/[id]/applicants">) {
  const { id } = await params;
  const locale = (await getLocale()) as AppLocale;
  const { company } = await requireRecruiterPage(locale, { pathname: "/dashboard/jobs/[id]/applicants", params: { id } });
  if (!z.uuid().safeParse(id).success) notFound();

  const supabase = await createClient();
  const { data: job } = await supabase.from("jobs").select("id, title, language, area, slug, status, valid_through, salary_min, salary_max, salary_currency, salary_period, salary_basis, job_requirements(name, years, position)").eq("id", id).eq("company_id", company.id).eq("external_employer", false).maybeSingle();
  if (!job) notFound();

  const { estado } = await searchParams;
  const tab: Tab = (Object.keys(TABS) as Tab[]).find((key) => key === estado) ?? "received";

  const [{ data: applications, error: applicationsError }, { data: questions }, { data: teamRows }, t, tTabs, tProfile, format] = await Promise.all([
    supabase
      .from("applications")
      // Con el perfil, para ver qué requisitos cumple (las reglas de la base dejan leer el de quien se postuló).
      .select(
        "id, status, created_at, candidate_id, application_cvs(application_id), application_answers(question_id, answer_text, answer_option), application_events(to_status, created_at), candidates(headline, slug, availability, languages, people(full_name), candidate_skills(skills(name_es, name_en)), candidate_experiences(title, company_name, description), candidate_projects(title, description), candidate_achievements(title, description, result), candidate_education(degree, institution))"
      )
      .eq("job_id", id)
      .order("created_at", { ascending: true }),
    supabase.from("job_questions").select("id, type, prompt, options").eq("job_id", id).order("position"),
    // Notas y calificaciones del equipo: una fila por postulación donde corresponde mostrar el botón (la base excluye las
    // retiradas y las de quien bloqueó a la empresa). Si falla, las tarjetas quedan sin el botón: el tablero sigue andando.
    supabase.rpc("applicant_team_summary", { p_job_id: id }),
    getTranslations("Applicants"),
    getTranslations("Applicants.tabs"),
    getTranslations("Profile.preferences.availabilityOptions"),
    getFormatter(),
  ]);
  const [tJobs, tMatch] = await Promise.all([getTranslations("Jobs.requirements"), getTranslations("Applicants.matches")]);

  // Si la consulta falla no se muestra «sin postulantes»: sería mentirle a la empresa.
  if (applicationsError) throw new Error("No se pudieron cargar las postulaciones.");
  const all = applications ?? [];
  const visible = all.filter((a) => (TABS[tab] as readonly string[]).includes(a.status));
  // Solo vuelven las expectativas que la candidata eligió compartir con las empresas donde se postula (RLS).
  const { data: salaries } = all.length
    ? await supabase.from("candidate_salary_expectations").select("candidate_id, amount, currency, period, basis").in("candidate_id", all.map((a) => a.candidate_id))
    : { data: [] };

  const requirements = [...job.job_requirements].sort((a, b) => a.position - b.position);
  const teamSummaries = new Map<string, TeamSummary>(
    (teamRows ?? []).map((row) => [row.application_id, { notes: row.notes_count, counts: row.level_counts, mine: row.my_rating }])
  );
  const requirementLabel = (r: { name: string; years: number | null }) => (r.years ? `${r.name} · ${tJobs("years_count", { years: r.years })}` : r.name);
  const choiceQuestions = (questions ?? []).filter((q) => q.type === "single_choice" && (q.options ?? []).length > 0);
  const jobSalary = { min: job.salary_min, max: job.salary_max, currency: job.salary_currency, period: job.salary_period, basis: job.salary_basis };

  // La próxima reunión de cada postulación (la que organizó esta cuenta: la agenda es personal). Se pide aparte y solo con
  // el calendario prendido: así esta pantalla no depende de la tabla de invitaciones mientras está oculto.
  const { data: invitations } = CALENDAR_ENABLED && all.length
    ? await supabase.from("meeting_invitations").select("application_id, status, calendar_events(starts_at)").in("application_id", all.map((a) => a.id))
    : { data: [] };
  const nextMeetings = new Map<string, NextMeeting>();
  for (const application of all) {
    const next = nextMeeting((invitations ?? []).filter((invitation) => invitation.application_id === application.id));
    if (next) nextMeetings.set(application.id, next);
  }

  // Por cada postulación: qué requisitos cumple (y dónde) y los datos de los demás filtros.
  const sourcesById = new Map<string, (MatchSource | null)[]>();
  const metas: ApplicantMeta[] = all.map((application) => {
    const candidate = application.candidates;
    const profile: ApplicantProfile = {
      skills: (candidate?.candidate_skills ?? []).flatMap((s) => (s.skills ? [s.skills.name_es, s.skills.name_en] : [])),
      languages: ((candidate?.languages ?? []) as { code: string }[]).flatMap((l) => [languageName(l.code, "es"), languageName(l.code, "en")]),
      headline: candidate?.headline ?? "",
      experience: (candidate?.candidate_experiences ?? []).map((e) => `${e.title} ${e.company_name} ${e.description}`),
      project: (candidate?.candidate_projects ?? []).map((p) => `${p.title} ${p.description}`),
      achievement: (candidate?.candidate_achievements ?? []).map((a) => `${a.title} ${a.description} ${a.result}`),
      education: (candidate?.candidate_education ?? []).map((e) => `${e.degree} ${e.institution}`),
    };
    const sources = requirements.map((r) => matchRequirement(r.name, profile));
    sourcesById.set(application.id, sources);
    const salary = salaries?.find((s) => s.candidate_id === application.candidate_id) ?? null;
    return {
      id: application.id,
      tab: (Object.keys(TABS) as Tab[]).find((key) => (TABS[key] as readonly string[]).includes(application.status)) ?? "closed",
      matched: requirements.filter((_, i) => sources[i]).map((r) => r.position),
      hasCv: Boolean(application.application_cvs),
      immediate: candidate?.availability === "immediate",
      salaryInRange: salaryInRange(salary, jobSalary) === true,
      answers: Object.fromEntries(
        application.application_answers.filter((a) => a.answer_option != null).map((a) => [a.question_id, a.answer_option as number])
      ),
    };
  });
  // Para la devolución al descartar: el mensaje va en el idioma de la oferta (en el que la empresa le habla a quien se postula).
  const feedbackJob = {
    title: job.title,
    language: job.language === "en" ? ("en" as const) : ("es" as const),
    area: job.area,
    requirements: requirements.map(({ name, years }) => ({ name, years })),
  };

  return (
    <ApplicantsBoard
      jobId={id}
      tab={tab}
      tabs={(Object.keys(TABS) as Tab[]).map((key) => ({ key, label: tTabs(key) }))}
      requirements={requirements.map((r) => ({ position: r.position, label: requirementLabel(r) }))}
      questions={choiceQuestions.map((q) => ({ id: q.id, prompt: q.prompt, options: q.options ?? [] }))}
      salaryFilter={jobSalary.min != null || jobSalary.max != null}
      metas={metas}
      // Acciones masivas de la pestaña que se ve (Cerradas no tiene): nombre y si se le puede escribir de cada postulación.
      // Quien bloqueó a la empresa llega sin perfil: se puede mover o descartar, pero no escribirle.
      bulk={
        tab === "closed"
          ? undefined
          : {
              job: feedbackJob,
              people: Object.fromEntries(
                visible.map((application) => [
                  application.id,
                  { name: application.candidates?.people?.full_name ?? t("unavailable"), canMessage: Boolean(application.candidates) },
                ])
              ),
            }
      }
      cards={Object.fromEntries(
        visible.map((application) => {
          const candidate = application.candidates;
          const salary = salaries?.find((s) => s.candidate_id === application.candidate_id);
          const name = candidate?.people?.full_name ?? t("unavailable");
          const sources = sourcesById.get(application.id) ?? [];
          return [
            application.id,
              <Card key={application.id} viewedMarker={application.status === "received"} applicationId={application.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-col gap-1">
                  <h2 className="text-lg font-semibold">
                    {candidate ? (
                      <Link href={{ pathname: "/p/[slug]", params: { slug: candidate.slug } }} className="underline-offset-4 hover:underline">
                        {name}
                      </Link>
                    ) : (
                      name
                    )}
                  </h2>
                  {candidate?.headline && <p className="text-muted-foreground">{candidate.headline}</p>}
                  <p className="text-sm text-muted-foreground">
                    {candidate && t("availability", { value: tProfile(candidate.availability) })} ·{" "}
                    {t("appliedAgo", { when: timeAgo(application.created_at, locale) })}
                    {salary && (
                      <>
                        {" · "}
                        {t("expectation", {
                          value: format.number(salary.amount, { style: "currency", currency: salary.currency, maximumFractionDigits: 0 }),
                        })}
                      </>
                    )}
                  </p>
                </div>
                <ApplicationStatusBadge status={application.status} />
              </div>
              {requirements.length > 0 && (
                <RequirementMatches
                  summary={tMatch("summary", { matched: sources.filter(Boolean).length, total: requirements.length })}
                  items={requirements.map((r, i) => {
                    const source = sources[i];
                    return {
                      label: requirementLabel(r),
                      met: Boolean(source),
                      detail: source ? tMatch(`sources.${source}`) : tMatch("missing"),
                    };
                  })}
                />
              )}
              <ApplicationTimeline status={application.status} createdAt={application.created_at} events={application.application_events ?? []} />
              {/* Contactarla directo (una postulación de por medio: el mensaje le llega sin solicitud). */}
              <div className="flex flex-wrap items-center gap-2">
                {candidate && <MessageButton userId={application.candidate_id} name={name} />}
                {/* Agendar una reunión: solo mientras la postulación está activa (la base lo vuelve a comprobar). */}
                {CALENDAR_ENABLED && candidate && (OPEN as readonly string[]).includes(application.status) && (
                  <ScheduleMeeting applicationId={application.id} candidateName={name} jobTitle={job.title} />
                )}
                {/* Notas y calificación del equipo (la base decide si esta cuenta puede verlas: sin fila, no hay botón). */}
                {teamSummaries.has(application.id) && (
                  <TeamFeedback
                    applicationId={application.id}
                    candidateName={name}
                    requirements={requirements.map((r) => r.name)}
                    initial={teamSummaries.get(application.id)!}
                  />
                )}
                {/* Solo el CV que adjuntó al postularse; sin CV adjunto, el botón queda desactivado. */}
                {candidate &&
                  application.status !== "withdrawn" &&
                  (application.application_cvs ? (
                    <a
                      href={`/api/applications/${application.id}/cv`}
                      download
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                    >
                      <Download aria-hidden="true" />
                      {t("downloadCv")}
                      <span className="sr-only"> {t("cvOf", { name })}</span>
                    </a>
                  ) : (
                    <Button type="button" variant="outline" size="sm" disabled>
                      <FileX aria-hidden="true" />
                      {t("noCv")}
                    </Button>
                  ))}
              </div>

              {CALENDAR_ENABLED && nextMeetings.get(application.id) && <MeetingBadge {...nextMeetings.get(application.id)!} />}

              {(questions ?? []).length > 0 && (
                <dl className="flex flex-col gap-2 rounded-xl bg-muted/60 p-3 text-sm">
                  {questions!.map((question) => {
                    const answer = application.application_answers.find((a) => a.question_id === question.id);
                    const value = answer?.answer_text ?? (answer?.answer_option != null ? question.options?.[answer.answer_option] : null);
                    return (
                      <div key={question.id} className="flex flex-col gap-0.5">
                        <dt className="text-muted-foreground">{question.prompt}</dt>
                        <dd lang={job.language}>{value ?? "—"}</dd>
                      </div>
                    );
                  })}
                </dl>
              )}

              {(OPEN as readonly string[]).includes(application.status) && (
                <StatusForm
                  applicationId={application.id}
                  status={application.status as (typeof OPEN)[number]}
                  candidateName={name}
                  job={feedbackJob}
                />
              )}
              </Card>
          ];
        })
      )}
    />
  );
}

/** Qué requisitos de la oferta cumple (y dónde aparecen en su perfil) y cuáles no. */
function RequirementMatches({ summary, items }: { summary: string; items: { label: string; met: boolean; detail: string }[] }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium">{summary}</p>
      <ul className="flex flex-wrap gap-1.5">
        {items.map((item) => (
          <li
            key={item.label}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs ${item.met ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}
          >
            {item.met ? <Check aria-hidden="true" className="size-3.5" /> : <X aria-hidden="true" className="size-3.5" />}
            <span>
              {item.label}
              <span className={item.met ? "text-foreground" : undefined}>: {item.detail}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** La tarjeta de cada postulación; las nuevas se marcan como vistas cuando quedan a la vista. */
function Card({ viewedMarker, applicationId, children }: { viewedMarker: boolean; applicationId: string; children: React.ReactNode }) {
  return viewedMarker ? <ViewedMarker applicationId={applicationId}>{children}</ViewedMarker> : <div className="flex flex-col gap-4">{children}</div>;
}
