"use client";

import { SlidersHorizontal } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { filtersButtonClass } from "@/components/ui/filters-button";
import { cn } from "@/lib/utils";
import { NativeSelect } from "@/components/ui/native-select";
import { Link } from "@/i18n/navigation";

type Tab = "received" | "viewed" | "shortlisted" | "interview" | "closed";

/** Lo que hace falta de cada postulación para filtrar (se calcula en el servidor). */
export type ApplicantMeta = {
  id: string;
  tab: Tab;
  /** Las posiciones de los requisitos que cumple. */
  matched: number[];
  hasCv: boolean;
  immediate: boolean;
  salaryInRange: boolean;
  /** Pregunta → índice de la opción elegida. */
  answers: Record<string, number>;
};

type Question = { id: string; prompt: string; options: string[] };

// Los filtros viven en la dirección (se pueden compartir y sobreviven al cambiar de pestaña).
const PARAMS = { requirements: "requisitos", cv: "cv", immediate: "disponible", salary: "salario", answers: "respuestas" } as const;

function readFilters(search: URLSearchParams, questions: Question[]) {
  const list = (key: string) => (search.get(key) ?? "").split(",").filter(Boolean);
  const answers = new Map<string, number>();
  for (const pair of list(PARAMS.answers)) {
    const [question, option] = pair.split("-").map(Number);
    const q = questions[question!];
    if (q && Number.isInteger(option) && option! >= 0 && option! < q.options.length) answers.set(q.id, option!);
  }
  return {
    requirements: new Set(list(PARAMS.requirements).map(Number).filter(Number.isInteger)),
    cv: search.get(PARAMS.cv) === "1",
    immediate: search.get(PARAMS.immediate) === "1",
    salary: search.get(PARAMS.salary) === "1",
    answers,
  };
}
type Filters = ReturnType<typeof readFilters>;

/** Los filtros como parámetros de la dirección (solo los que están puestos). */
function toQuery(filters: Filters, questions: Question[]): Record<string, string> {
  const query: Record<string, string> = {};
  if (filters.requirements.size) query[PARAMS.requirements] = [...filters.requirements].sort((a, b) => a - b).join(",");
  if (filters.cv) query[PARAMS.cv] = "1";
  if (filters.immediate) query[PARAMS.immediate] = "1";
  if (filters.salary) query[PARAMS.salary] = "1";
  const answers = questions.flatMap((q, i) => (filters.answers.has(q.id) ? [`${i}-${filters.answers.get(q.id)}`] : []));
  if (answers.length) query[PARAMS.answers] = answers.join(",");
  return query;
}

function passes(meta: ApplicantMeta, filters: Filters) {
  for (const position of filters.requirements) if (!meta.matched.includes(position)) return false;
  if (filters.cv && !meta.hasCv) return false;
  if (filters.immediate && !meta.immediate) return false;
  if (filters.salary && !meta.salaryInRange) return false;
  for (const [question, option] of filters.answers) if (meta.answers[question] !== option) return false;
  return true;
}

/**
 * Las pestañas por estado, los filtros y la lista de postulantes. Al tildar un requisito (o cualquier
 * otro filtro) la lista se achica al instante: quedan quienes cumplen todo lo tildado.
 */
export function ApplicantsBoard({
  jobId,
  tab,
  tabs,
  requirements,
  questions,
  salaryFilter,
  metas,
  cards,
}: {
  jobId: string;
  tab: Tab;
  tabs: { key: Tab; label: string }[];
  requirements: { position: number; label: string }[];
  questions: Question[];
  salaryFilter: boolean;
  metas: ApplicantMeta[];
  cards: Record<string, ReactNode>;
}) {
  const t = useTranslations("Applicants");
  const tf = useTranslations("Applicants.filters");
  const search = useSearchParams();
  // Estado propio (la casilla responde al instante) y copia en la dirección, para compartir o recargar.
  const [filters, setFilters] = useState(() => readFilters(new URLSearchParams(search.toString()), questions));
  const titleId = useId();
  const hintId = useId();
  const panelId = useId();
  // En pantallas chicas el panel se pliega (para que las tarjetas queden a la vista); en grandes va al costado.
  const [open, setOpen] = useState(false);

  const apply = (next: Filters) => {
    setFilters(next);
    const params = new URLSearchParams(window.location.search);
    for (const key of Object.values(PARAMS)) params.delete(key);
    for (const [key, value] of Object.entries(toQuery(next, questions))) params.set(key, value);
    const query = params.toString();
    window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname);
  };
  const toggleRequirement = (position: number) => {
    const requirements = new Set(filters.requirements);
    if (!requirements.delete(position)) requirements.add(position);
    apply({ ...filters, requirements });
  };
  const toggleFlag = (key: "cv" | "immediate" | "salary", on: boolean) => apply({ ...filters, [key]: on });
  const setAnswer = (questionId: string, option: string) => {
    const answers = new Map(filters.answers);
    if (option === "") answers.delete(questionId);
    else answers.set(questionId, Number(option));
    apply({ ...filters, answers });
  };
  const clear = () => apply({ requirements: new Set(), cv: false, immediate: false, salary: false, answers: new Map() });

  const activeCount =
    filters.requirements.size + Number(filters.cv) + Number(filters.immediate) + Number(filters.salary) + filters.answers.size;
  const active = activeCount > 0;
  const inTab = metas.filter((meta) => meta.tab === tab);
  const shown = inTab.filter((meta) => passes(meta, filters));
  // Los filtros siguen al pasar de pestaña.
  const filterQuery = toQuery(filters, questions);

  return (
    <>
      <nav aria-label={t("tabsLabel")}>
        <ul className="flex flex-wrap gap-2">
          {tabs.map(({ key, label }) => {
            const count = metas.filter((meta) => meta.tab === key && passes(meta, filters)).length;
            return (
              <li key={key}>
                <Link
                  href={{ pathname: "/dashboard/jobs/[id]/applicants", params: { id: jobId }, query: { ...filterQuery, estado: key } }}
                  aria-current={key === tab ? "page" : undefined}
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-secondary px-4 text-sm font-medium aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
                >
                  {label}
                  <span className="rounded-full bg-muted px-2 text-xs text-foreground">{count}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {metas.length > 0 && (
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls={panelId}
          className={filtersButtonClass({ active: open || active, className: "self-start lg:hidden" })}
        >
          <SlidersHorizontal aria-hidden="true" className="size-4" />
          {tf("toggle")}
          {active && (
            <>
              <span aria-hidden="true" className="inline-flex size-5 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">
                {activeCount}
              </span>
              <span className="sr-only">{tf("activeCount", { count: activeCount })}</span>
            </>
          )}
        </button>
      )}

      <div className={cn("flex flex-col gap-6", metas.length > 0 && "lg:grid lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start")}>
        {metas.length > 0 && (
          <section
            id={panelId}
            aria-labelledby={titleId}
            className={cn(open ? "flex" : "hidden", "flex-col gap-4 rounded-2xl bg-card p-5 shadow-soft lg:flex")}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id={titleId} className="flex items-center gap-2 text-lg font-semibold">
                <SlidersHorizontal aria-hidden="true" className="size-5 text-primary" />
                {tf("title")}
              </h2>
              {active && (
                <Button type="button" variant="ghost" size="sm" onClick={clear}>
                  {tf("clear")}
                </Button>
              )}
            </div>

            {requirements.length > 0 && (
              <fieldset className="flex flex-col gap-2" aria-describedby={hintId}>
                <legend className="mb-1 text-sm font-medium">{tf("requirements")}</legend>
                <p id={hintId} className="text-sm text-muted-foreground">
                  {tf("requirementsHint")}
                </p>
                <div className="flex flex-wrap gap-2">
                  {requirements.map((r) => (
                    <Toggle
                      key={r.position}
                      label={r.label}
                      count={inTab.filter((meta) => meta.matched.includes(r.position)).length}
                      checked={filters.requirements.has(r.position)}
                      onChange={() => toggleRequirement(r.position)}
                    />
                  ))}
                </div>
              </fieldset>
            )}

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-medium">{tf("others")}</legend>
              <div className="flex flex-wrap gap-2">
                <Toggle
                  label={tf("withCv")}
                  count={inTab.filter((meta) => meta.hasCv).length}
                  checked={filters.cv}
                  onChange={(on) => toggleFlag("cv", on)}
                />
                <Toggle
                  label={tf("immediate")}
                  count={inTab.filter((meta) => meta.immediate).length}
                  checked={filters.immediate}
                  onChange={(on) => toggleFlag("immediate", on)}
                />
                {salaryFilter && (
                  <Toggle
                    label={tf("salary")}
                    count={inTab.filter((meta) => meta.salaryInRange).length}
                    checked={filters.salary}
                    onChange={(on) => toggleFlag("salary", on)}
                  />
                )}
              </div>
            </fieldset>

            {questions.length > 0 && (
              <div className="flex flex-col gap-3">
                {questions.map((question) => (
                  <AnswerFilter
                    key={question.id}
                    question={question}
                    value={filters.answers.get(question.id)}
                    anyLabel={tf("anyAnswer")}
                    countOf={(option) => inTab.filter((meta) => meta.answers[question.id] === option).length}
                    onChange={(option) => setAnswer(question.id, option)}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        <div className="flex min-w-0 flex-col gap-3">
        <p role="status" className="text-sm text-muted-foreground empty:hidden">
          {active && inTab.length > 0 ? tf("showing", { shown: shown.length, total: inTab.length }) : ""}
        </p>

        {inTab.length === 0 ? (
          <p className="rounded-2xl bg-card p-6 text-muted-foreground shadow-soft">{t("empty")}</p>
        ) : shown.length === 0 ? (
          <div className="flex flex-col items-start gap-3 rounded-2xl bg-card p-6 shadow-soft">
            <p className="text-muted-foreground">{tf("noneMatch")}</p>
            <Button type="button" variant="outline" size="sm" onClick={clear}>
              {tf("clear")}
            </Button>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {shown.map((meta) => (
              <li key={meta.id} className="rounded-2xl bg-card p-5 shadow-soft">
                {cards[meta.id]}
              </li>
            ))}
          </ul>
        )}
        </div>
      </div>
    </>
  );
}

/** Una casilla con forma de píldora, con cuántas personas de la pestaña la cumplen. */
function Toggle({ label, count, checked, onChange }: { label: string; count: number; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full bg-secondary px-3.5 py-2 text-sm has-checked:bg-primary/10 has-checked:text-primary">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.currentTarget.checked)} className="size-4 shrink-0 accent-primary" />
      <span>
        {label} <span className="text-muted-foreground">({count})</span>
      </span>
    </label>
  );
}

function AnswerFilter({
  question,
  value,
  anyLabel,
  countOf,
  onChange,
}: {
  question: Question;
  value: number | undefined;
  anyLabel: string;
  countOf: (option: number) => number;
  onChange: (option: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {question.prompt}
      </label>
      <NativeSelect id={id} value={value ?? ""} onChange={(event) => onChange(event.currentTarget.value)}>
        <option value="">{anyLabel}</option>
        {question.options.map((option, index) => (
          <option key={index} value={index}>
            {option} ({countOf(index)})
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}
