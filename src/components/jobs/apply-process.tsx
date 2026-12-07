import { getTranslations } from "next-intl/server";
import { responseTime } from "@/lib/jobs/response-time";

/**
 * "Cómo sigue": el proceso antes de postularse, para que nadie se postule a ciegas.
 * En Pistaklero: los pasos y, al final, cuánto suele tardar la empresa según su historial (no se
 * promete un plazo ni se cierra nada solo). En otro sitio: que el seguimiento se lleva igual acá.
 */
export async function ApplyProcess({ external, medianHours }: { external: boolean; medianHours: number | null | undefined }) {
  const t = await getTranslations("Jobs.process");
  const time = external ? null : responseTime(medianHours);
  const steps = external
    ? [t("external.apply"), t("external.confirm"), t("external.track")]
    : [
        t("native.apply"),
        t("native.review"),
        t("native.interview"),
        time ? (time.unit === "hours" ? t("native.answerHours") : t("native.answerDays", { days: time.days })) : t("native.answerNew"),
      ];
  return (
    <section aria-labelledby="job-process" className="flex flex-col gap-2 border-t border-border pt-3">
      <h2 id="job-process" className="text-sm font-semibold">
        {t("title")}
      </h2>
      <ol className="flex flex-col gap-2">
        {steps.map((step, index) => (
          <li key={index} className="flex gap-2.5 text-sm text-muted-foreground">
            <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-secondary-foreground">
              {index + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
