import { CalendarCheck, Circle, CircleCheck, CircleSlash, Clock, Gift, PhoneCall } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { Database } from "@/lib/supabase/database.types";
import { StageTimeline } from "./stage-timeline";

export type ExternalStage = Database["public"]["Enums"]["external_stage"];
export const EXTERNAL_STAGES: readonly ExternalStage[] = ["applied", "contacted", "interview", "offer", "hired", "rejected", "no_response"];

/** La línea de tiempo de una postulación en otro sitio, con las etapas que marcó la persona. */
export async function ExternalTimeline({ stage, createdAt, events }: { stage: ExternalStage; createdAt: string; events: { stage: ExternalStage; created_at: string }[] }) {
  const t = await getTranslations("Applications");
  return (
    <StageTimeline
      main={["applied", "contacted", "interview", "offer", "hired"]}
      terminal={["rejected", "no_response"]}
      negative={["rejected"]}
      current={stage}
      startedAt={createdAt}
      events={events.map((event) => ({ stage: event.stage, at: event.created_at }))}
      label={t("timeline.label")}
      stageLabel={(key) => t(`external.stages.${key as ExternalStage}`)}
      pendingLabel={t("timeline.pending")}
      skippedLabel={t("timeline.skipped")}
    />
  );
}

const ICONS = { applied: Circle, contacted: PhoneCall, interview: CalendarCheck, offer: Gift, hired: CircleCheck, rejected: CircleSlash, no_response: Clock } as const;
const TONES: Record<ExternalStage, string> = {
  applied: "bg-info/10 text-info",
  contacted: "bg-violet/10 text-violet",
  interview: "bg-warn/12 text-warn",
  offer: "bg-violet/15 text-violet",
  hired: "bg-primary/12 text-primary",
  rejected: "bg-destructive/10 text-destructive",
  no_response: "bg-muted text-muted-foreground",
};

/** La etapa actual, con ícono y texto (nunca solo color). */
export async function ExternalStageBadge({ stage }: { stage: ExternalStage }) {
  const t = await getTranslations("Applications.external.stages");
  const Icon = ICONS[stage];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium whitespace-nowrap ${TONES[stage]}`}>
      <Icon aria-hidden="true" className="size-4" />
      {t(stage)}
    </span>
  );
}
