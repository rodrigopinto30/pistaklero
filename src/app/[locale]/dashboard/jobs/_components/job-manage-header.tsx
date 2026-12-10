import { ExternalLink } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { BackLink } from "@/components/back-link";
import { ConfirmButton } from "@/components/confirm-button";
import { JobOwnerMenu } from "@/components/jobs/job-owner-menu";
import { JobStatusBadge, type JobStatus } from "@/components/jobs/job-status-badge";
import { buttonVariants } from "@/components/ui/button";
import { isExpired } from "@/lib/jobs/format";
import { Link } from "@/i18n/navigation";
import { setJobVisibilityFromCard } from "../actions";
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
  const tMenu = await getTranslations("Jobs.ownerMenu");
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
      {/* Alto fijo: al pausar o publicar, el botón de al lado aparece o se va sin mover lo de abajo. */}
      <div className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-2">
        <JobStatusBadge status={job.status} validThrough={job.valid_through} />
        {/* Pausada, lo único que importa es volver a publicarla: a la vista, no escondido en el ⋮. */}
        {job.status === "closed" && !job.deleted_at && (
          <form action={setJobVisibilityFromCard}>
            <input type="hidden" name="jobId" value={job.id} />
            <input type="hidden" name="visibility" value="published" />
            <ConfirmButton variant="outline" size="sm" title={tMenu("show.title", { title: job.title })} description={tMenu("show.description")} confirmLabel={tMenu("show.confirm")}>
              {tMenu("showItem")}
            </ConfirmButton>
          </form>
        )}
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
