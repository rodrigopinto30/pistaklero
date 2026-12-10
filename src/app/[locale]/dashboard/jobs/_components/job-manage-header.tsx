import { ExternalLink } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { BackLink } from "@/components/back-link";
import { JobOwnerMenu } from "@/components/jobs/job-owner-menu";
import { JobStatusBadge, type JobStatus } from "@/components/jobs/job-status-badge";
import { buttonVariants } from "@/components/ui/button";
import { isExpired } from "@/lib/jobs/format";
import { Link } from "@/i18n/navigation";
import { JobTabs } from "./job-tabs";

type JobHead = { id: string; title: string; slug: string; status: JobStatus; valid_through: string; source: string; deleted_at: string | null };

/**
 * Encabezado de cada oferta en el panel, igual en las tres pestañas (lo pone el layout): volver a
 * "Mis ofertas", el puesto con su menú ⋮ (ocultar, finalizar, duplicar, eliminar), el estado con el
 * aviso público (si está publicado) y las pestañas Resumen · Postulantes · Editar. Compacto a propósito:
 * en el celular entra en pocas filas y deja ver el contenido.
 */
export async function JobManageHeader({ job }: { job: JobHead }) {
  const tJobs = await getTranslations("Jobs");
  const live = job.status === "published" && !isExpired(job.valid_through);

  return (
    <div className="flex flex-col gap-4">
      <BackLink fallback="/dashboard/jobs" />
      <div className="flex items-start justify-between gap-3">
        <h1 className="min-w-0 text-3xl font-semibold tracking-tight break-words">{job.title}</h1>
        {/* Una oferta eliminada ya no tiene acciones (una finalizada todavía se puede duplicar o eliminar). */}
        {!job.deleted_at && (
          <JobOwnerMenu jobId={job.id} title={job.title} status={job.status} edit={false} duplicate={job.source === "native"} leaveOnDelete className="mt-1.5 shrink-0" />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <JobStatusBadge status={job.status} validThrough={job.valid_through} />
        {live && (
          <Link href={{ pathname: "/jobs/[slug]", params: { slug: job.slug } }} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <ExternalLink aria-hidden="true" />
            {tJobs("viewPublic")}
          </Link>
        )}
      </div>
      <JobTabs jobId={job.id} />
    </div>
  );
}
