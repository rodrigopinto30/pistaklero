import { getFormatter } from "next-intl/server";
import { cn } from "@/lib/utils";

export type TimelineEvent = { stage: string; at: string };

/**
 * Una postulación como línea de tiempo: las etapas principales en orden, con la fecha de cada una.
 * Si se cerró (una etapa final), la línea se corta ahí. Las etapas salteadas quedan marcadas.
 * La usan las postulaciones de Pistaklero y las de otros sitios (con sus propias etapas).
 */
export async function StageTimeline({
  main,
  terminal,
  negative,
  current,
  startedAt,
  events,
  label,
  stageLabel,
  pendingLabel,
  skippedLabel,
}: {
  /** Las etapas del camino, en orden; la primera es la de inicio (fecha = startedAt). */
  main: readonly string[];
  /** Las etapas que cierran la postulación. */
  terminal: readonly string[];
  /** Las finales que se marcan en rojo (por ejemplo, "No seleccionada"). */
  negative: readonly string[];
  current: string;
  startedAt: string;
  events: TimelineEvent[];
  label: string;
  stageLabel: (stage: string) => string;
  pendingLabel: string;
  skippedLabel: string;
}) {
  const format = await getFormatter();
  const date = (value: string) => format.dateTime(new Date(value), { day: "numeric", month: "short" });

  const reached = new Map<string, string>([[main[0], startedAt]]);
  for (const event of [...events].sort((a, b) => a.at.localeCompare(b.at))) {
    if (!reached.has(event.stage)) reached.set(event.stage, event.at);
  }
  const closed = terminal.includes(current);
  const last = Math.max(...main.map((stage, index) => (reached.has(stage) ? index : -1)));

  type Step = { key: string; state: "done" | "skipped" | "pending" | "closed"; at?: string };
  const steps: Step[] = main.flatMap((stage, index): Step[] => {
    if (reached.has(stage)) return [{ key: stage, state: "done", at: reached.get(stage) }];
    if (index < last) return [{ key: stage, state: "skipped" }];
    return closed ? [] : [{ key: stage, state: "pending" }];
  });
  if (closed) steps.push({ key: current, state: "closed", at: reached.get(current) });

  return (
    <ol aria-label={label} className="flex flex-col gap-3 sm:flex-row sm:gap-0">
      {steps.map((step, index) => {
        const isCurrent = step.key === current;
        const next = steps[index + 1];
        return (
          <li key={step.key} aria-current={isCurrent ? "step" : undefined} className="flex items-start gap-2.5 sm:min-w-0 sm:flex-1 sm:flex-col sm:gap-2">
            <span aria-hidden="true" className="flex items-center pt-1 sm:w-full sm:pt-0">
              <span
                className={cn(
                  "size-3 shrink-0 rounded-full",
                  step.state === "done" && "bg-primary",
                  step.state === "closed" && (negative.includes(step.key) ? "bg-destructive" : "bg-muted-foreground"),
                  step.state === "skipped" && "border-2 border-dashed border-muted-foreground/60",
                  step.state === "pending" && "border-2 border-border",
                  isCurrent && "ring-4 ring-primary/20"
                )}
              />
              {next && <span className={cn("ml-1 hidden h-0.5 flex-1 rounded-full sm:block", next.state === "done" || next.state === "closed" ? "bg-primary/60" : "bg-border")} />}
            </span>
            <span className="flex min-w-0 flex-col pr-2 text-sm">
              <span className={cn(step.state === "done" || step.state === "closed" ? "font-medium" : "text-muted-foreground")}>{stageLabel(step.key)}</span>
              <span className="text-xs text-muted-foreground">
                {step.at ? <time dateTime={step.at}>{date(step.at)}</time> : step.state === "skipped" ? skippedLabel : pendingLabel}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
