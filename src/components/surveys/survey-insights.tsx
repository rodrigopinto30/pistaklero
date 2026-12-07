import { getTranslations } from "next-intl/server";
import { Emoji } from "@/components/emoji";
import { SURVEYS, type SurveyAudience, YEARS_MAX } from "@/lib/surveys/questions";

type RangeCount = { min: number; max: number; count: number };
/** Lo que devuelven candidate_survey_stats / company_survey_stats: totales, sin datos de quién. */
export type SurveyStats = { n: number } & Record<string, RangeCount[] | Record<string, number> | number>;

/** Cuántas opciones se muestran por pregunta (las más elegidas). */
const TOP = 3;

/**
 * Los totales anónimos de un cuestionario, para el otro lado: a las empresas, lo que esperan quienes
 * buscan trabajo (al armar una oferta). Cada pregunta, con sus opciones más elegidas y el porcentaje
 * de quienes las eligieron (en las de varias opciones suman más de 100).
 */
export async function SurveyInsights({ audience, stats }: { audience: SurveyAudience; stats: SurveyStats }) {
  const t = await getTranslations("Surveys");
  const tAudience = await getTranslations(`Surveys.${audience}`);
  // Las claves salen de la configuración de las preguntas (src/lib/surveys/questions.ts).
  const tq = tAudience as unknown as (key: string, values?: Record<string, string | number>) => string;
  const pct = (count: number) => Math.round((count / stats.n) * 100);
  const years = (n: number) => (n >= YEARS_MAX ? t("range.yearsOrMore", { count: n }) : t("range.years", { count: n }));
  const span = (r: RangeCount) => (r.min === r.max ? years(r.min) : t("range.span", { from: r.min, to: years(r.max) }));
  const questions = SURVEYS[audience].flatMap((s) => s.questions);

  return (
    <section aria-labelledby={`insights-${audience}`} className="flex flex-col gap-4 rounded-2xl bg-card p-5 shadow-soft">
      <div className="flex flex-col gap-1">
        <h2 id={`insights-${audience}`} className="font-semibold">
          {tq("insights.title")} <Emoji symbol="💬" />
        </h2>
        <p className="text-sm text-muted-foreground">{tq("insights.hint")}</p>
      </div>

      <ul className="flex flex-col gap-1 text-sm">
        {questions
          .filter((q) => q.type === "range")
          .map((q) => {
            const top = (stats[q.id] as RangeCount[] | undefined)?.[0];
            if (!top) return null;
            return <li key={q.id}>{tq("insights.rangeLine", { pct: pct(top.count), level: tq(`insights.levels.${q.id}`), span: span(top) })}</li>;
          })}
      </ul>

      <div className="grid gap-5 sm:grid-cols-2">
        {questions
          .filter((q) => q.type !== "range")
          .map((q) => {
            const counts = (stats[q.id] ?? {}) as Record<string, number>;
            const top = Object.entries(counts)
              .sort(([, a], [, b]) => b - a)
              .slice(0, TOP);
            if (top.length === 0) return null;
            return (
              <div key={q.id} className="flex flex-col gap-2">
                <h3 className="text-sm font-medium">{tq(`insights.headings.${q.id}`)}</h3>
                <ul className="flex flex-col gap-2">
                  {top.map(([key, count]) => {
                    const label = tq(`questions.${q.id}.options.${key}`);
                    return (
                      <li key={key} className="flex flex-col gap-1 text-sm" aria-label={t("insights.barLabel", { label, pct: pct(count) })}>
                        <span aria-hidden="true" className="flex justify-between gap-3">
                          <span>{label}</span>
                          <span className="font-medium tabular-nums">{t("insights.percent", { pct: pct(count) })}</span>
                        </span>
                        <span aria-hidden="true" className="h-1.5 rounded-full bg-muted">
                          <span className="block h-full rounded-full bg-primary" style={{ width: `${pct(count)}%` }} />
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
      </div>

      <p className="text-xs text-muted-foreground">{t("insights.basedOn", { count: stats.n })}</p>
    </section>
  );
}
