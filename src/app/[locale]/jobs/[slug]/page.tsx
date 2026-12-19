import { Bookmark, Briefcase, CalendarClock, Clock, ExternalLink, Info, Laptop, MapPin, Shuffle, Signal } from "lucide-react";
import { ImageTooltip } from "@/components/image-tooltip";
import { VerifiedBadge } from "@/components/verified-badge";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ResponseBadge } from "@/components/jobs/response-badge";
import { PlaceList } from "@/components/jobs/places";
import { LocalHours } from "@/components/jobs/local-hours";
import { formatHours, toClock } from "@/lib/jobs/schedule";
import { canonicalTimeZone, timeZoneLabel } from "@/lib/timezones";
import { ApplyProcess } from "@/components/jobs/apply-process";
import { Markdown } from "@/components/markdown";
import { buttonVariants } from "@/components/ui/button";
import { Emoji } from "@/components/emoji";
import { formatMoney, formatSalaryRange, isExpired, jobLocation } from "@/lib/jobs/format";
import type { Region } from "@/lib/regions";
import { jobPostingJsonLd, serializeJsonLd } from "@/lib/jobs/json-ld";
import { getPublicEnv } from "@/lib/env";
import { getPathname } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { visibleText } from "@/lib/editor/text";
import { employerOf } from "@/lib/jobs/employer";
import { companyLogoUrl } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";
import { Link } from "@/i18n/navigation";
import { requireProfilePage } from "@/lib/auth/guards";
import { getCurrentUser, isActiveAdmin } from "@/lib/auth/session";
import { JobModeration } from "./job-moderation";
import { ApplyPanel } from "./apply-panel";
import { SaveJobButton } from "@/components/jobs/save-job-button";
import { GuestAction } from "@/components/pending/guest-action";
import { ExternalApplyLink } from "@/components/jobs/external-apply-link";
import { RequirementChips } from "@/components/jobs/requirement-chips";
import { CLOSING_TIME_ZONE, hasClosingDate } from "@/lib/jobs/closing-date";
import { ExternalApplied } from "@/components/jobs/mark-applied-button";
import { getJobViewer } from "@/lib/jobs/viewer";
import { ReportForm } from "./report-form";
import { BackLink } from "@/components/back-link";
import { Avatar } from "@/components/avatar";
import { JobViewBeacon } from "@/components/jobs/job-view-beacon";
import { MessageButton } from "@/components/messages/message-button";

async function loadJob(slug: string) {
  const supabase = await createClient();
  // RLS: el público solo ve ofertas publicadas y vigentes (la empresa ve también las suyas).
  const { data } = await supabase
    .from("jobs")
    .select("*, companies(id, name, slug, logo_path, verified_at, website_url, company_response_stats(badge, median_first_response_hours))")
    .eq("slug", slug)
    .maybeSingle();
  return data;
}

export async function generateMetadata({ params }: PageProps<"/[locale]/jobs/[slug]">): Promise<Metadata> {
  // El detalle es solo con sesión: a un visitante no se le adelanta nada (ni el título) y los buscadores no lo indexan.
  if (!(await getCurrentUser())) return { robots: { index: false } };
  const job = await loadJob((await params).slug);
  if (!job) return {};
  const t = await getTranslations("Jobs");
  const href = { pathname: "/jobs/[slug]" as const, params: { slug: job.slug } };
  const locale = (await getLocale()) as AppLocale;
  // Sin los símbolos de formato: es lo que muestran los buscadores y las vistas previas.
  const description = visibleText(job.summary || job.description).slice(0, 160);
  return {
    title: `${job.title} · ${employerOf(job, t("confidentialCompany")).name}`,
    description,
    alternates: {
      canonical: getPathname({ locale, href }),
      languages: { es: getPathname({ locale: "es", href }), en: getPathname({ locale: "en", href }) },
    },
    openGraph: { title: job.title, description, type: "article" },
    // Las importadas no se indexan al principio (contenido de terceros).
    robots: { index: job.source === "native" && job.status === "published", follow: true },
    other: { "job:seniority": t(`seniorityOptions.${job.seniority}`) },
  };
}

export default async function JobPage({ params, searchParams }: PageProps<"/[locale]/jobs/[slug]">) {
  // Si la oferta sigue abierta depende del momento del pedido.
  await connection();
  const { slug } = await params;
  const locale = (await getLocale()) as AppLocale;
  // El detalle de una oferta es solo con sesión: un visitante va a ingresar y vuelve acá.
  const postular = (await searchParams).postular === "1";
  await requireProfilePage(locale, { pathname: "/jobs/[slug]", params: { slug }, ...(postular && { query: { postular: "1" } }) }, "job");
  const job = await loadJob(slug);
  if (!job) notFound();

  const t = await getTranslations("Jobs");
  const tActions = await getTranslations("Jobs.actions");
  const tImages = await getTranslations("Images");
  const format = await getFormatter();
  const supabase = await createClient();
  const [{ data: requirements }, { data: posters }, { data: estimates }] = await Promise.all([
    supabase.from("job_requirements").select("name, years").eq("job_id", job.id).order("position"),
    supabase.rpc("job_poster", { p_job_id: job.id }),
    // Si no publica el salario: una referencia con ofertas parecidas (vacía si no hay suficientes).
    job.salary_currency == null ? supabase.rpc("job_salary_estimate", { p_job_id: job.id }) : Promise.resolve({ data: null }),
  ]);
  const estimate = estimates?.[0] ?? null;
  const poster = posters?.[0] ?? null;
  const viewerId = (await getCurrentUser())?.id ?? null;

  // De una empresa externa solo está lo escrito en la oferta: sin ficha, página ni logo.
  const { name: companyName, company } = employerOf(job, t("confidentialCompany"));
  const logo = companyLogoUrl(company?.logo_path ?? null);
  const salary = formatSalaryRange(job, locale, { upTo: (amount) => t("salaryUpTo", { amount }), from: (amount) => t("salaryFrom", { amount }) });
  // En el detalle, todos los países y regiones ("Argentina, Uruguay y México"), no "+1".
  const location = jobLocation(job, locale, { global: t("detail.global"), region: (code) => t(`regions.${code as Region}`) });
  // Horario: "09:00 – 18:00 · Buenos Aires (GMT-3)" o, sin horas, "Horario de Buenos Aires"; "Horario flexible" aparte.
  const zone = canonicalTimeZone(job.work_timezone);
  const [hoursStart, hoursEnd] = [toClock(job.work_hours_start), toClock(job.work_hours_end)];
  const schedule = zone
    ? hoursStart && hoursEnd
      ? t("detail.schedule.hoursIn", { hours: formatHours(hoursStart, hoursEnd, locale), zone: timeZoneLabel(zone, locale) })
      : t("detail.schedule.zoneOnly", { zone: timeZoneLabel(zone, locale) })
    : null;
  const isOpen = job.status === "published" && !isExpired(job.valid_through);
  const viewer = await getJobViewer([job.id]);
  const url = `${getPublicEnv().NEXT_PUBLIC_SITE_URL}${getPathname({ locale: locale as AppLocale, href: { pathname: "/jobs/[slug]", params: { slug: job.slug } } })}`;
  // Datos estructurados solo para ofertas nativas abiertas (Google Jobs).
  const jsonLd =
    job.source === "native" && isOpen && company
      ? serializeJsonLd(jobPostingJsonLd(job, { name: company.name, website_url: company.website_url, logoUrl: logo }, url))
      : null;

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-4 px-4 py-8 lg:grid-cols-3">
      <BackLink fallback="/" className="lg:col-span-3" />
      {(await isActiveAdmin()) && <JobModeration job={job} locale={locale} className="lg:col-span-3" />}
      {/* JSON (no se ejecuta) ya escapado por serializeJsonLd: es el único HTML crudo del sitio. */}
      {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />}
      <article className="flex flex-col gap-6 lg:col-span-2" aria-labelledby="job-title">
        <header className="flex flex-col gap-4 rounded-2xl bg-card shadow-soft p-6">
          <div className="flex items-center gap-3">
            {logo ? (
              <ImageTooltip label={tImages("logoOf", { name: company?.name ?? "" })}>
                {/* eslint-disable-next-line @next/next/no-img-element -- WebP de 256 px ya optimizado, desde nuestro Storage. */}
                <img src={logo} alt="" width={48} height={48} className="size-12 rounded-xl bg-muted object-contain" />
              </ImageTooltip>
            ) : null}
            {job.external_employer && (
              <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <span className="min-w-0 font-medium wrap-anywhere">{companyName}</span>
                {job.employer_name && <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-muted-foreground">{t("detail.externalEmployer")}</span>}
                {job.employer_website && (
                  <a href={job.employer_website} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-6 items-center gap-1 text-sm text-violet underline-offset-4 hover:underline">
                    {t("detail.employerWebsite")}
                    <ExternalLink aria-hidden="true" className="size-3.5" />
                    <span className="sr-only"> {t("detail.newTab")}</span>
                  </a>
                )}
              </span>
            )}
            {company && (
              <Link href={{ pathname: "/companies/[slug]", params: { slug: company.slug } }} className="inline-flex items-center gap-1 font-medium text-violet underline-offset-4 hover:underline">
                {company.name}
                {company.verified_at && <VerifiedBadge label={t("detail.verified")} />}
              </Link>
            )}
            {company && job.source === "native" && <ResponseBadge badge={company.company_response_stats?.badge ?? "new"} />}
          </div>
          <h1 id="job-title" lang={job.language} className="text-3xl font-semibold tracking-tight">
            {job.title}
          </h1>
          <p className="text-2xl font-semibold text-primary">
            {salary ? (
              <>
                {salary}{" "}
                <span className="text-base font-normal text-muted-foreground">
                  {job.salary_currency} · {t(`periodShort.${job.salary_period!}`)} · {t(`basisShort.${job.salary_basis!}`)}
                  {job.salary_negotiable && ` · ${t("detail.salaryNegotiable")}`}
                </span>
              </>
            ) : (
              <span className="text-base font-normal text-muted-foreground">{t(job.source === "imported" ? "detail.salaryNotReported" : "detail.salaryNotInformed")}</span>
            )}
          </p>
          {!salary && estimate && (
            // Siempre rotulada como referencia de Pistaklero: no es lo que ofrece la empresa.
            <section aria-labelledby="salary-estimate" className="flex flex-col gap-1 rounded-xl bg-violet/5 p-4 text-sm">
              <h2 id="salary-estimate" className="font-semibold">
                <Emoji symbol="💡" /> {t("detail.salaryEstimate.title")}
              </h2>
              <p className="text-base font-semibold">
                {estimate.salary_low === estimate.salary_high
                  ? t("detail.salaryEstimate.around", { median: formatMoney(estimate.salary_median, estimate.currency, locale) })
                  : t("detail.salaryEstimate.range", {
                      low: formatMoney(estimate.salary_low, estimate.currency, locale),
                      high: formatMoney(estimate.salary_high, estimate.currency, locale),
                    })}{" "}
                <Emoji symbol="💰" />
              </p>
              <p className="text-muted-foreground">
                {t("detail.salaryEstimate.details", {
                  currency: estimate.currency,
                  period: t(`periodShort.${estimate.period}`),
                  basis: t(`basisShort.${estimate.basis}`),
                  median: formatMoney(estimate.salary_median, estimate.currency, locale),
                })}
              </p>
              <p className="text-muted-foreground">
                {t("detail.salaryEstimate.basedOn", { count: estimate.sample, seniority: t(`seniorityOptions.${job.seniority}`) })}{" "}
                {t("detail.salaryEstimate.disclaimer")} <Emoji symbol="😉" />
              </p>
            </section>
          )}
          <ul className="flex flex-wrap gap-2 text-sm">
            <li className="inline-flex items-center gap-1 rounded-full bg-secondary px-3 py-1">
              <Laptop aria-hidden="true" className="size-4 text-meta-icon" />
              {t(`workModeOptions.${job.work_mode}`)}
            </li>
            <li className="inline-flex items-center gap-1 rounded-full bg-secondary px-3 py-1">
              <Signal aria-hidden="true" className="size-4 text-meta-icon" />
              {t(`seniorityOptions.${job.seniority}`)}
            </li>
            <li className="inline-flex items-center gap-1 rounded-full bg-secondary px-3 py-1">
              <Briefcase aria-hidden="true" className="size-4 text-meta-icon" />
              {t(`employmentOptions.${job.employment_type}`)}
            </li>
            {schedule && (
              <li className="inline-flex items-start gap-1 rounded-2xl bg-secondary px-3 py-1">
                <Clock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-meta-icon" />
                <span>{schedule}</span>
              </li>
            )}
            {job.flexible_hours && (
              <li className="inline-flex items-start gap-1 rounded-2xl bg-secondary px-3 py-1">
                <Shuffle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-meta-icon" />
                <span>{t("detail.schedule.flexible")}</span>
              </li>
            )}
            {location.full && (
              <li className="inline-flex items-start gap-1 rounded-2xl bg-secondary px-3 py-1">
                <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-meta-icon" />
                <PlaceList places={location.places} city={location.city} label={t("detail.location")} />
              </li>
            )}
          </ul>
          {zone && hoursStart && hoursEnd && <LocalHours start={hoursStart} end={hoursEnd} zone={zone} />}
        </header>

        {/* Lo que piden, a la vista antes de leer todo (en el costado, "Postularme" lo tapaba al hacer scroll). */}
        {(requirements ?? []).length > 0 && (
          <section aria-labelledby="job-skills" className="flex flex-col gap-3 rounded-2xl bg-card shadow-soft p-6">
            <h2 id="job-skills" className="text-lg font-semibold">
              {t("detail.skills")}
            </h2>
            <RequirementChips items={requirements!} language={job.language} />
          </section>
        )}

        <section aria-labelledby="job-about" className="flex flex-col gap-3 rounded-2xl bg-card shadow-soft p-6">
          <h2 id="job-about" className="text-lg font-semibold">
            {t("detail.about")}
          </h2>
          {job.source === "imported" && (
            // No la escribió la empresa acá: es un resumen de lo que publicó en otro lado.
            <p className="flex items-start gap-2 rounded-xl bg-muted/60 p-3 text-sm">
              <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-violet" />
              {t("detail.importedNotice")}
            </p>
          )}
          <Markdown lang={job.language}>{job.source === "imported" ? job.summary : job.description}</Markdown>
        </section>

        {/* Quién publicó la oferta (como "Conocé al equipo de contratación" en LinkedIn). */}
        {poster && company && (
          <section aria-labelledby="job-poster" className="flex flex-col gap-3 rounded-2xl bg-card p-6 shadow-soft">
            <h2 id="job-poster" className="text-lg font-semibold">
              {t("detail.poster.title")}
            </h2>
            <div className="flex items-center gap-3">
              <Avatar path={poster.avatar_path} name={poster.full_name} size="md" />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium">{poster.full_name}</span>
                <span className="text-sm text-muted-foreground">
                  {poster.job_title ? t("detail.poster.role", { title: poster.job_title, company: company.name }) : t("detail.poster.fallbackRole", { company: company.name })}
                </span>
              </div>
              {viewerId !== poster.user_id && <MessageButton userId={poster.user_id} name={poster.full_name} />}
            </div>
          </section>
        )}
      </article>
      {isOpen && <JobViewBeacon jobId={job.id} />}

      <aside className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 rounded-2xl bg-card shadow-soft p-5 lg:sticky lg:top-44">
          {!isOpen ? (
            <p className="text-sm text-muted-foreground">{t(job.status === "ended" ? "detail.ended" : "detail.closed")}</p>
          ) : job.external_url ? (
            // Pasa por nuestra ruta para contar el interés (la URL de destino sale de la base). Al volver
            // se pregunta si se postuló (menos a empresas y admins).
            <div className="flex flex-col gap-2">
              <ExternalApplyLink
                jobId={job.id}
                title={job.title}
                company={companyName}
                // Si ya la anotó, no se vuelve a preguntar.
                track={viewer.mode !== "none" && !viewer.applied.has(job.id)}
                className={buttonVariants({ variant: "outline-primary", size: "lg", className: "w-full gap-2" })}
              >
                {t("detail.applyExternal")}
                {/* Un posteo (LinkedIn, X…) dice ahí cómo postularse: no es un formulario. */}
                <span className="sr-only"> {t(job.external_is_post ? "detail.newTabPost" : "detail.newTab")}</span>
              </ExternalApplyLink>
              {viewer.mode === "candidate" && <ExternalApplied jobId={job.id} applied={viewer.applied.has(job.id)} />}
            </div>
          ) : (
            <ApplyPanel jobId={job.id} slug={job.slug} autoOpen={postular} />
          )}
          {viewer.mode === "candidate" && isOpen && <SaveJobButton jobId={job.id} title={job.title} saved={viewer.saved.has(job.id)} variant="full" />}
          {viewer.mode === "guest" && isOpen && (
            <GuestAction
              kind="save-job"
              id={job.id}
              returnTo={getPathname({ locale: locale as AppLocale, href: { pathname: "/jobs/[slug]", params: { slug: job.slug } } })}
              label={tActions("signInToSave", { title: job.title })}
              labelIsVisible
              className="inline-flex h-10 items-center justify-center gap-2 self-start rounded-full bg-action px-4 text-sm font-medium text-action-foreground transition-colors hover:bg-action-hover"
            >
              <Bookmark aria-hidden="true" className="size-5" />
              {tActions("saveLabel")}
            </GuestAction>
          )}
          {isOpen && (job.external_url || job.source === "native") && (
            <ApplyProcess external={Boolean(job.external_url)} post={Boolean(job.external_is_post)} medianHours={company?.company_response_stats?.median_first_response_hours} />
          )}
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CalendarClock aria-hidden="true" className="size-4 text-meta-icon" />
            {job.published_at && t("detail.postedOn", { date: format.dateTime(new Date(job.published_at), { dateStyle: "medium" }) })}
          </p>
          {hasClosingDate(job.valid_through) && (
            <p className="text-sm text-muted-foreground">
              {t("detail.validThrough", { date: format.dateTime(new Date(job.valid_through), { dateStyle: "medium", timeZone: CLOSING_TIME_ZONE }) })}
            </p>
          )}
          {isOpen && (await getCurrentUser()) && <ReportForm jobId={job.id} />}
        </div>
      </aside>
    </div>
  );
}
