import { getTranslations } from "next-intl/server";
import { StageTimeline } from "./stage-timeline";
import type { ApplicationStatus } from "./status-badge";

const MAIN = ["received", "viewed", "shortlisted", "interview", "hired"] as const;
const TERMINAL: ApplicationStatus[] = ["rejected", "no_response", "withdrawn", "job_closed"];
type Event = { to_status: ApplicationStatus; created_at: string };

/** "En revisión" (de antes) cuenta como "Vista". */
const normalize = (status: ApplicationStatus): ApplicationStatus => (status === "in_review" ? "viewed" : status);

/**
 * La postulación como línea de tiempo: Recibida → Vista → Preseleccionada → Entrevista → Contratada,
 * con la fecha de cada etapa. Si se cerró (no seleccionada, sin respuesta, retirada o búsqueda
 * finalizada), la línea se corta ahí. Las etapas que la empresa salteó quedan marcadas como salteadas.
 */
export async function ApplicationTimeline({ status, createdAt, events }: { status: ApplicationStatus; createdAt: string; events: Event[] }) {
  const t = await getTranslations("Applications");
  return (
    <StageTimeline
      main={MAIN}
      terminal={TERMINAL}
      negative={["rejected"]}
      current={normalize(status)}
      startedAt={createdAt}
      events={events.map((event) => ({ stage: normalize(event.to_status), at: event.created_at }))}
      label={t("timeline.label")}
      stageLabel={(stage) => t(`status.${stage as ApplicationStatus}`)}
      pendingLabel={t("timeline.pending")}
      skippedLabel={t("timeline.skipped")}
    />
  );
}
