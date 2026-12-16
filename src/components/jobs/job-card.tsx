import { Building2, ExternalLink, Laptop, MapPin, Signal, Zap } from "lucide-react";
import { JobOwnerMenu } from "./job-owner-menu";
import { ImageTooltip } from "@/components/image-tooltip";
import { VerifiedBadge } from "@/components/verified-badge";
import { getTranslations } from "next-intl/server";
import { formatSalaryRange, jobLocation } from "@/lib/jobs/format";
import type { Region } from "@/lib/regions";
import { timeAgo } from "@/lib/jobs/time";
import { isConfidentialCompany } from "@/lib/jobs/confidential";
import { companyLogoUrl } from "@/lib/storage";
import type { Database } from "@/lib/supabase/database.types";
import { Bookmark } from "lucide-react";
import { getPathname, Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { GuestAction } from "@/components/pending/guest-action";
import { ExternalApplyLink } from "./external-apply-link";
import { AppliedLink } from "./applied-link";
import { RequirementChips } from "./requirement-chips";
import type { JobViewer } from "@/lib/jobs/viewer";
import { buttonVariants } from "@/components/ui/button";
import { QuickApplyButton } from "./quick-apply-button";
import { SaveJobButton } from "./save-job-button";
import { ResponseBadge } from "./response-badge";

export type JobCardData = Database["public"]["Functions"]["search_jobs"]["Returns"][number];

/** Tarjeta uniforme, escaneable en 3 segundos: puesto, empresa, sueldo, modalidad y antigüedad. */
/**
 * Guardar (arriba, a la derecha) y postularse (abajo), según quién mira.
 * Van por encima del enlace que cubre la tarjeta (z-10): un clic en ellos no abre la oferta.
 */
async function JobCardAction({ part, job, locale, viewer }: { part: "save" | "apply"; job: JobCardData; locale: string; viewer: JobViewer }) {
  const t = await getTranslations("Jobs.actions");
  const tApply = await getTranslations("Apply");
  const jobHref = { pathname: "/jobs/[slug]" as const, params: { slug: job.slug } };
  const companyName = isConfidentialCompany(job.company_slug) ? (await getTranslations("Jobs"))("confidentialCompany") : job.company_name;
  const applyLink = (href: Parameters<typeof Link>[0]["href"]) => (
    <Link href={href} aria-label={t("applyTo", { title: job.title })} className={buttonVariants({ className: "relative z-10 w-full gap-1.5 rounded-full" })}>
      <Zap aria-hidden="true" className="size-4" />
      {tApply("apply")}
    </Link>
  );

  // Dos botones y nada más: "⚡ Postulación rápida" (acá) y "Postularme ↗" (en otro sitio: importadas,
  // con link propio o posteos). El de afuera va con borde, para no confundirlos.
  const externalLink = (track: boolean) => (
    <ExternalApplyLink
      jobId={job.id}
      title={job.title}
      company={companyName}
      track={track}
      ariaLabel={t("applyExternalTo", { title: job.title })}
      className={buttonVariants({ variant: "outline-primary", className: "relative z-10 w-full gap-1.5 rounded-full" })}
    >
      {tApply("applyExternal")}
    </ExternalApplyLink>
  );

  if (viewer.mode === "none") return null;
  if (viewer.mode === "guest") {
    // Guardar queda pendiente y se hace solo al ingresar; postularse acá lleva a la oferta con el
    // formulario abierto (postularse se confirma siempre a mano). Afuera, se va directo.
    const jobPath = getPathname({ locale: locale as AppLocale, href: jobHref });
    if (part === "save") {
      return (
        <GuestAction
          kind="save-job"
          id={job.id}
          returnTo={getPathname({ locale: locale as AppLocale, href: "/" })}
          label={t("signInToSave", { title: job.title })}
          className="relative z-10 -m-2 inline-flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <Bookmark aria-hidden="true" className="size-5" />
        </GuestAction>
      );
    }
    return job.external_apply ? externalLink(true) : applyLink({ pathname: "/sign-in", query: { next: `${jobPath}?postular=1` } });
  }
  if (part === "save") return <SaveJobButton jobId={job.id} title={job.title} saved={viewer.saved.has(job.id)} className="-m-2" />;
  if (!job.external_apply) return <QuickApplyButton jobId={job.id} slug={job.slug} title={job.title} applied={viewer.applied.has(job.id)} />;
  return viewer.applied.has(job.id) ? <AppliedLink /> : externalLink(true);
}

export async function JobCard({ job, locale, index, viewer }: { job: JobCardData; locale: string; index?: number; viewer?: JobViewer }) {
  const t = await getTranslations("Jobs");
  const tImages = await getTranslations("Images");
  const salary = formatSalaryRange(job, locale, { upTo: (amount) => t("salaryUpTo", { amount }), from: (amount) => t("salaryFrom", { amount }) }, { compact: true });
  // Empresa confidencial (posteos que no dicen cuál es): sin nombre propio ni logo.
  const confidential = isConfidentialCompany(job.company_slug);
  const companyName = confidential ? t("confidentialCompany") : job.company_name;
  const logo = confidential ? null : companyLogoUrl(job.company_logo_path);
  const requirements = (job.requirements ?? []) as { name: string; years: number | null }[];
  const location = jobLocation(job, locale, { global: t("detail.global"), region: (code) => t(`regions.${code as Region}`) });
  // "+1" aparte, para que no se pierda si el nombre del lugar no entra.
  const [, place, extra] = location.short?.match(/^(.*?)( \+\d+)?$/) ?? [];

  return (
    // Todas miden lo mismo: cada renglón tiene un alto fijo y lo que no entra se corta (entero en la oferta).
    <article id={index ? `resultado-${index}` : undefined} aria-labelledby={`job-${job.id}`} className="relative flex h-full flex-col gap-3 rounded-2xl bg-card shadow-soft p-5 transition-[box-shadow,translate] hover:-translate-y-0.5 hover:shadow-soft-lg">
      <div className="flex items-center gap-3">
        {logo ? (
          <ImageTooltip label={tImages("logoOf", { name: companyName })} inCard>
            {/* eslint-disable-next-line @next/next/no-img-element -- WebP de 256 px ya optimizado, desde nuestro Storage. */}
            <img src={logo} alt="" width={40} height={40} className="size-10 shrink-0 rounded-lg bg-muted object-contain" />
          </ImageTooltip>
        ) : (
          <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted">
            <Building2 className="size-5 text-muted-foreground" />
          </span>
        )}
        <span className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
          <span className="truncate">{companyName}</span>
          {job.company_verified && !confidential && <VerifiedBadge label={t("verified")} />}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-2">
          {viewer && <JobCardAction part="save" job={job} locale={locale} viewer={viewer} />}
          {/* La empresa que la publicó la gestiona desde acá: editar, ocultar, eliminar. */}
          {viewer?.companySlug && viewer.companySlug === job.company_slug && job.source === "native" && (
            <JobOwnerMenu jobId={job.id} title={job.title} status="published" />
          )}
        </span>
      </div>
      <h3 id={`job-${job.id}`} lang={job.language} className="line-clamp-2 min-h-[2lh] text-lg leading-snug font-semibold break-words">
        {/* El enlace cubre toda la tarjeta con ::after, pero su nombre accesible es solo el puesto. */}
        <Link href={{ pathname: "/jobs/[slug]", params: { slug: job.slug } }} data-card-link
          // El foco se dibuja sobre toda la tarjeta: en el título se cortaría si ocupa más de dos renglones.
          className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
        >
          {job.title}
        </Link>
      </h3>
      {salary ? (
        // En un renglón: "≈" si es aproximado y el período aparte, para que nunca se corte.
        <p className="flex h-6 items-baseline gap-1 font-semibold text-primary">
          <span className="truncate">
            {job.salary_negotiable && (
              <>
                <span aria-hidden="true">≈ </span>
                <span className="sr-only">{t("salaryApprox")} </span>
              </>
            )}
            {salary}
          </span>
          <span className="shrink-0 text-sm font-normal">· {t(`periodShort.${job.salary_period!}`)}</span>
        </p>
      ) : (
        <p className="h-6 truncate text-sm leading-6 text-muted-foreground">
          {t(job.source === "imported" ? "detail.salaryNotReported" : "detail.salaryNotInformed")}
        </p>
      )}
      <ul className="flex h-5 gap-x-3 text-sm whitespace-nowrap text-muted-foreground">
        <li className="inline-flex shrink-0 items-center gap-1">
          <Laptop aria-hidden="true" className="size-4" />
          {t(`workModeOptions.${job.work_mode}`)}
        </li>
        <li className="inline-flex shrink-0 items-center gap-1">
          <Signal aria-hidden="true" className="size-4" />
          {t(`seniorityOptions.${job.seniority}`)}
        </li>
        {location.short && (
          <li className="flex min-w-0 items-center gap-1">
            <MapPin aria-hidden="true" className="size-4 shrink-0" />
            {/* "+1" a la vista; la lista entera al pasar el mouse y para lectores de pantalla. */}
            {location.short === location.full ? (
              <span className="truncate">{location.short}</span>
            ) : (
              <>
                {/* relative: por encima del enlace que cubre la tarjeta, para que el mouse llegue al title. */}
                <span aria-hidden="true" title={location.full ?? undefined} className="relative flex min-w-0 cursor-help">
                  <span className="truncate">{place}</span>
                  <span className="shrink-0 whitespace-pre">{extra}</span>
                </span>
                <span className="sr-only">{location.full}</span>
              </>
            )}
          </li>
        )}
      </ul>
      {requirements.length > 0 ? <RequirementChips items={requirements} language={job.language} label={t("detail.skills")} max={2} /> : <div aria-hidden="true" className="h-6" />}
      <div className="mt-auto flex h-6 items-center gap-2 overflow-hidden whitespace-nowrap">
        {job.published_at && (
          <p className="text-xs text-muted-foreground">
            <time dateTime={job.published_at}>{timeAgo(job.published_at, locale)}</time>
          </p>
        )}
        {job.source === "native" && <ResponseBadge badge={job.company_badge} compact />}
        {job.source === "imported" && (
          <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-secondary px-2 py-0.5 text-xs text-muted-foreground">
            <ExternalLink aria-hidden="true" className="size-3" />
            {t("detail.external")}
          </span>
        )}
      </div>
      {/* Postularse abajo, a todo el ancho y separado de la info por una línea. */}
      {viewer && viewer.mode !== "none" && (
        <div className="-mx-5 mt-1 border-t border-border px-5 pt-4">
          <JobCardAction part="apply" job={job} locale={locale} viewer={viewer} />
        </div>
      )}
    </article>
  );
}
