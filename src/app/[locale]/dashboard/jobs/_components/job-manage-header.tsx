import { ExternalLink } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { BackLink } from "@/components/back-link";
import { JobStatusBadge, type JobStatus } from "@/components/jobs/job-status-badge";
import { buttonVariants } from "@/components/ui/button";
import { isExpired } from "@/lib/jobs/format";
import { Link } from "@/i18n/navigation";
import { JobTabs } from "./job-tabs";
import { StatusControls } from "./status-controls";

type JobHead = { id: string; title: string; slug: string; status: JobStatus; valid_through: string; source: string };

/**
 * Encabezado de cada oferta en el panel, igual en las tres pestañas (lo pone el layout): volver a
 * "Mis ofertas", el puesto con su estado, el aviso público (si está publicado), pausar / finalizar /
 * duplicar y las pestañas Resumen · Postulantes · Editar.
 */
export async function JobManageHeader({ job, locale }: { job: JobHead; locale: string }) {
  const tJobs = await getTranslations("Jobs");
  const live = job.status === "published" && !isExpired(job.valid_through);

  return (
    <div className="flex flex-col gap-4">
      <BackLink fallback="/dashboard/jobs" />
      <div className="flex min-w-0 flex-col items-start gap-2">
        <h1 className="text-3xl font-semibold tracking-tight break-words">{job.title}</h1>
        <JobStatusBadge status={job.status} validThrough={job.valid_through} />
      </div>
      <div className="flex flex-wrap items-start gap-2">
        {live && (
          <Link href={{ pathname: "/jobs/[slug]", params: { slug: job.slug } }} className={buttonVariants({ variant: "outline" })}>
            <ExternalLink aria-hidden="true" />
            {tJobs("viewPublic")}
          </Link>
        )}
        <StatusControls jobId={job.id} title={job.title} status={job.status} locale={locale} canDuplicate={job.source === "native"} />
      </div>
      <JobTabs jobId={job.id} />
    </div>
  );
}
