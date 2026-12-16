"use client";

import { ArrowRight, CircleCheck, Loader2, Send, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { ReadPostingState } from "@/app/[locale]/dashboard/jobs/import-actions";
import { PostingInputs, ReviewList } from "@/app/[locale]/dashboard/jobs/_components/job-import";
import { type ConfirmContext, PositionsDialog } from "@/app/[locale]/dashboard/jobs/_components/positions-dialog";
import { CountryScopeFields } from "@/app/[locale]/dashboard/jobs/_components/country-scope-fields";
import { parseRequirements, RequirementsEditor } from "@/app/[locale]/dashboard/jobs/_components/requirements-editor";
import type { PostingPrefill } from "@/lib/job-import/normalize";
import { Field, FieldGrid, FormMessage, useFocusFirstError, valueOf } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { RichTextarea } from "@/components/editor/rich-textarea";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { type FieldError, idleState } from "@/lib/forms";
import { ClosingDateField } from "@/components/forms/closing-date-field";
import { EMPLOYMENT_TYPES, requirementsFromForm, SENIORITIES, WORK_MODES } from "@/lib/validation/job";
import { CURRENCIES, SALARY_BASES, SALARY_PERIODS } from "@/lib/validation/profile";
import { checkImportedJob, type PublishedJob, publishImportedJob, publishImportedJobs, readImportPosting } from "./actions";

type Option = { code: string; name: string };
type Values = Record<string, string>;

/**
 * Los campos de una oferta importada. Los usan el formulario de una posición y el asistente de varias.
 * `v` da el valor inicial de cada campo; `prefix` hace únicos los ids.
 */
function ImportFields({ prefix, v, errors, countries }: { prefix: string; v: (name: string) => string; errors: Record<string, FieldError>; countries: Option[] }) {
  const t = useTranslations("Import");
  const tj = useTranslations("Jobs");
  const tForm = useTranslations("Form");
  const [confidential, setConfidential] = useState(v("confidential") === "on");
  const id = (name: string) => `${prefix}-${name}`;

  const select = (name: string, options: readonly string[], label: (o: string) => string, empty?: string) =>
    function SelectControl(p: object) {
      return (
        <NativeSelect {...p} defaultValue={v(name)}>
          {empty !== undefined && <option value="">{empty}</option>}
          {options.map((o) => (
            <option key={o} value={o}>
              {label(o)}
            </option>
          ))}
        </NativeSelect>
      );
    };

  return (
    <div className="flex flex-col gap-4">
      {/* Sin empresa en el posteo: "Empresa confidencial" (sin nombre, logo ni página). */}
      <div className="flex items-start gap-3">
        <input
          id={id("confidential")}
          type="checkbox"
          name="confidential"
          value="on"
          checked={confidential}
          onChange={(event) => setConfidential(event.currentTarget.checked)}
          aria-describedby={id("confidential-hint")}
          className="mt-0.5 size-4 shrink-0 accent-primary"
        />
        <div className="flex flex-col gap-1">
          <label htmlFor={id("confidential")} className="text-sm font-medium">
            {t("confidential")}
          </label>
          <p id={id("confidential-hint")} className="text-sm text-muted-foreground">
            {t("confidentialHint")}
          </p>
        </div>
      </div>
      {/* Escondidos (no desmontados) al marcar confidencial: si se desmarca, lo escrito sigue ahí. */}
      <div hidden={confidential}>
        <FieldGrid className="sm:grid-cols-2">
          <Field id={id("companyName")} name="companyName" label={t("companyName")} required error={errors.companyName}>
            {(p) => <Input {...p} maxLength={80} defaultValue={v("companyName")} disabled={confidential} />}
          </Field>
          <Field id={id("companyWebsite")} name="companyWebsite" label={t("companyWebsite")} hint={t("companyWebsiteHint")} error={errors.companyWebsite}>
            {(p) => <Input {...p} type="url" inputMode="url" defaultValue={v("companyWebsite")} disabled={confidential} />}
          </Field>
        </FieldGrid>
      </div>
      <Field id={id("externalUrl")} name="externalUrl" label={t("externalUrl")} required hint={t("externalUrlHint")} error={errors.externalUrl}>
        {(p) => <Input {...p} type="url" inputMode="url" defaultValue={v("externalUrl")} />}
      </Field>
      <Field id={id("title")} name="title" label={tj("title")} required error={errors.title}>
        {(p) => <Input {...p} maxLength={100} defaultValue={v("title")} />}
      </Field>
      <Field id={id("summary")} name="summary" label={t("summary")} required hint={t("summaryHint")} error={errors.summary}>
        {(p) => <RichTextarea {...p} className="min-h-56" maxLength={8000} defaultValue={v("summary")} />}
      </Field>
      <fieldset className="flex flex-col gap-3 rounded-xl bg-muted/60 p-4">
        <legend className="px-1 font-medium">{tj("sections.requirements")}</legend>
        <p id={id("requirements-hint")} className="text-sm text-muted-foreground">
          {tj("requirements.hint")}
        </p>
        {errors.requirements && (
          <p id={id("requirements-error")} className="text-sm text-destructive">{tForm(`errors.${errors.requirements.code}`, { limit: errors.requirements.limit ?? 0 })}</p>
        )}
        {/* Se vuelve a montar con lo enviado: así, después de un error, cada fila conserva lo escrito. */}
        <RequirementsEditor key={v("requirements")} initial={parseRequirements(v("requirements"))} invalid={Boolean(errors.requirements)} hintId={errors.requirements ? `${id("requirements-error")} ${id("requirements-hint")}` : id("requirements-hint")} />
      </fieldset>
      <FieldGrid className="sm:grid-cols-4">
        <Field id={id("language")} name="language" label={tj("language")} required>
          {select("language", ["es", "en"], (o) => (o === "es" ? "Español" : "English"))}
        </Field>
        <Field id={id("seniority")} name="seniority" label={tj("seniority")} required>
          {select("seniority", SENIORITIES, (o) => tj(`seniorityOptions.${o as (typeof SENIORITIES)[number]}`))}
        </Field>
        <Field id={id("employmentType")} name="employmentType" label={tj("employmentType")} required>
          {select("employmentType", EMPLOYMENT_TYPES, (o) => tj(`employmentOptions.${o as (typeof EMPLOYMENT_TYPES)[number]}`))}
        </Field>
        <Field id={id("workMode")} name="workMode" label={tj("workMode")} required>
          {select("workMode", WORK_MODES, (o) => tj(`workModeOptions.${o as (typeof WORK_MODES)[number]}`))}
        </Field>
      </FieldGrid>
      <CountryScopeFields prefix={prefix} v={v} errors={errors} countries={countries} />
      <FieldGrid className="sm:grid-cols-2">
        <Field id={id("city")} name="city" label={tj("city")} error={errors.city}>
          {(p) => <Input {...p} maxLength={80} defaultValue={v("city")} />}
        </Field>
        <ClosingDateField id={id("validThrough")} defaultValue={v("validThrough")} error={errors.validThrough} />
      </FieldGrid>
      <fieldset className="flex flex-col gap-3 rounded-xl bg-muted/60 p-4">
        <legend className="px-1 font-medium">{t("salary")}</legend>
        <p className="text-sm text-muted-foreground">{t("salaryHint")}</p>
        <FieldGrid className="sm:grid-cols-5">
          <Field id={id("salaryMin")} name="salaryMin" label={tj("salaryMin")} error={errors.salaryMin}>
            {(p) => <Input {...p} type="number" inputMode="decimal" min="1" step="any" defaultValue={v("salaryMin")} />}
          </Field>
          <Field id={id("salaryMax")} name="salaryMax" label={tj("salaryMax")} error={errors.salaryMax}>
            {(p) => <Input {...p} type="number" inputMode="decimal" min="1" step="any" defaultValue={v("salaryMax")} />}
          </Field>
          <Field id={id("salaryCurrency")} name="salaryCurrency" label={tj("salaryCurrency")} error={errors.salaryCurrency}>
            {select("salaryCurrency", CURRENCIES, (o) => o, "—")}
          </Field>
          <Field id={id("salaryPeriod")} name="salaryPeriod" label={tj("salaryPeriod")} error={errors.salaryPeriod}>
            {select("salaryPeriod", SALARY_PERIODS, (o) => tj(`periodShort.${o as (typeof SALARY_PERIODS)[number]}`), "—")}
          </Field>
          <Field id={id("salaryBasis")} name="salaryBasis" label={tj("salaryBasis")} error={errors.salaryBasis}>
            {select("salaryBasis", SALARY_BASES, (o) => tj(`basisShort.${o as (typeof SALARY_BASES)[number]}`), "—")}
          </Field>
        </FieldGrid>
      </fieldset>
    </div>
  );
}

/** Revisar y publicar una sola posición (o una cargada a mano). Al publicar, `onPublished` muestra el resultado. */
function ReviewForm({ proposed, countries, onPublished }: { proposed: Values; countries: Option[]; onPublished: (jobs: PublishedJob[]) => void }) {
  const t = useTranslations("Import");
  const [state, action] = useActionState(publishImportedJob, idleState);
  const formRef = useFocusFirstError(state);
  const errors = state.status === "error" ? state.fieldErrors : {};
  const jobs = state.status === "success" ? ((state as { jobs?: PublishedJob[] }).jobs ?? null) : null;
  useEffect(() => {
    if (jobs) onPublished(jobs);
  }, [jobs, onPublished]);

  return (
    <form ref={formRef} action={action} noValidate className="flex flex-col gap-4">
      <ImportFields prefix="imp" v={(name) => valueOf(state, name, proposed[name] ?? "")} errors={errors} countries={countries} />
      <SubmitButton label={t("publish")} requireChanges={false} className="self-start" />
      {/* Lo publicado lo muestra la pantalla de "¡Listo!" (sin toast): acá solo los errores. */}
      {state.status === "error" && <FormMessage state={state} />}
    </form>
  );
}

/**
 * Terminó: reemplaza toda la importación (arriba de todo, con el foco en el título) para que no quede
 * dudas de qué pasó. Lista lo publicado con su enlace, y "Importar otra oferta".
 */
function Published({ jobs, total, onAnother }: { jobs: PublishedJob[]; total: number; onAnother: () => void }) {
  const t = useTranslations("Import.done");
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus();
    title.current?.scrollIntoView({ block: "center" });
  }, []);
  return (
    <section aria-labelledby="import-done" className="flex flex-col gap-5 rounded-2xl bg-card p-6 shadow-soft">
      <div className="flex items-start gap-3">
        <CircleCheck aria-hidden="true" className="size-8 shrink-0 text-primary" />
        <div className="flex flex-col gap-1">
          <h2 ref={title} tabIndex={-1} id="import-done" className="scroll-mt-44 text-xl font-semibold focus:outline-none">
            {t("title", { count: jobs.length })}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t("hint", { count: jobs.length })}
            {total > jobs.length && <> {t("discarded", { count: total - jobs.length })}</>}
          </p>
        </div>
      </div>
      <ul className="flex flex-col gap-2">
        {jobs.map((job) => (
          <li key={job.slug} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-secondary p-3">
            <span className="min-w-0 text-sm font-medium">{job.title}</span>
            <Link
              href={{ pathname: "/jobs/[slug]", params: { slug: job.slug } }}
              aria-label={`${t("view")}: ${job.title}`}
              className={buttonVariants({ variant: "ghost", size: "sm", className: "ml-auto" })}
            >
              {t("view")}
              <ArrowRight aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
      <Button type="button" onClick={onAnother} className="self-start">
        {t("another")}
      </Button>
    </section>
  );
}

type Batch = { attempt: number; positions: PostingPrefill[] };

/**
 * "Importar una oferta": Claude lee la captura, el PDF o el texto del posteo y propone los campos.
 * - Una posición (o carga a mano): un formulario para revisar y publicar.
 * - Varias: el mismo asistente que el de las empresas, en un modal (cada posición, y al final se
 *   publican juntas). La empresa y el enlace que se corrigen pasan a las posiciones siguientes.
 * Cada visita empieza limpia (ver `FreshOnVisit` en la página).
 */
export function ImportForm({ aiEnabled, countries, locale }: { aiEnabled: boolean; countries: Option[]; locale: string }) {
  const t = useTranslations("Import");
  const [batch, setBatch] = useState<Batch | null>(null);
  const [done, setDone] = useState<{ jobs: PublishedJob[]; total: number } | null>(null);
  const [manual, setManual] = useState(0);
  // "Importar otra": se limpian también el archivo y el texto de arriba, y el foco vuelve ahí.
  const [inputs, setInputs] = useState(0);
  const readTitle = useRef<HTMLHeadingElement>(null);
  const another = () => {
    setBatch(null);
    setDone(null);
    setManual((n) => n + 1);
    setInputs((n) => n + 1);
    requestAnimationFrame(() => readTitle.current?.focus());
  };
  const handle = (state: ReadPostingState) => {
    if (state.status !== "ok") return;
    setBatch({ attempt: state.attempt, positions: state.positions });
  };
  const many = batch && batch.positions.length > 1 ? batch : null;
  const defaults = { language: locale, seniority: "junior", employmentType: "full_time", workMode: "remote", countryScope: "unspecified" };

  const publishedOne = useCallback((jobs: PublishedJob[]) => setDone({ jobs, total: jobs.length }), []);

  if (done) return <Published jobs={done.jobs} total={done.total} onAnother={another} />;

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="import-ai" className="flex flex-col gap-4 rounded-2xl bg-card p-5 shadow-soft">
        <h2 ref={readTitle} tabIndex={-1} id="import-ai" className="flex items-center gap-2 text-lg font-semibold focus:outline-none">
          <Sparkles aria-hidden="true" className="size-5 text-primary" />
          {t("readTitle")}
        </h2>
        {aiEnabled ? (
          <PostingInputs key={inputs} locale={locale} read={readImportPosting} onResult={handle} target={{ anchor: "#import-review", announceMany: false, listReview: false }} />
        ) : (
          <p className="text-sm text-muted-foreground">{t("aiDisabled")}</p>
        )}
      </section>

      <section id="import-review" tabIndex={-1} aria-labelledby="import-review-title" className="flex scroll-mt-44 flex-col gap-3 rounded-2xl bg-card p-5 shadow-soft focus:outline-none">
        <h2 id="import-review-title" className="text-lg font-semibold">
          {t("reviewTitle")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("reviewHint")}</p>
        {/* Cada lectura nueva vuelve a montar el formulario con los valores propuestos. */}
        <SinglePosition
          key={batch && !many ? batch.attempt : `manual-${manual}`}
          prefill={batch && !many ? batch.positions[0] : { values: defaults, review: [] }}
          countries={countries}
          onPublished={publishedOne}
        />
      </section>

      {many && (
        <ImportWizard
          key={many.attempt}
          positions={many.positions}
          countries={countries}
          onClose={() => setBatch(null)}
          onPublished={(jobs) => {
            setBatch(null);
            setDone({ jobs, total: many.positions.length });
          }}
        />
      )}
    </div>
  );
}

function SinglePosition({ prefill, countries, onPublished }: { prefill: PostingPrefill; countries: Option[]; onPublished: (jobs: PublishedJob[]) => void }) {
  const tFields = useTranslations("JobImport.fields");
  return (
    <div className="flex flex-col gap-4">
      {prefill.review.length > 0 && <ReviewList items={prefill.review} label={(field) => tFields(field)} />}
      <ReviewForm proposed={prefill.values} countries={countries} onPublished={onPublished} />
    </div>
  );
}

/** Lo que tiene cargado un paso del asistente. Los campos de la empresa, desactivados si es confidencial, quedan como estaban. */
function importValuesFrom(form: HTMLFormElement, previous: Values): Values {
  const data = new FormData(form);
  const values: Values = {};
  const apart = ["countries", "regions", "requirementName", "requirementYears"];
  for (const [key, value] of data.entries()) if (typeof value === "string" && !apart.includes(key)) values[key] = value;
  return {
    ...previous,
    ...values,
    confidential: data.get("confidential") === "on" ? "on" : "",
    countries: data.getAll("countries").map(String).join(","),
    regions: data.getAll("regions").map(String).join(","),
    requirements: JSON.stringify(requirementsFromForm(data)),
  };
}

/** Lo que se corrige de la empresa y del enlace en una posición pasa a las siguientes que lo compartían. */
const SHARED = ["confidential", "companyName", "companyWebsite", "externalUrl"] as const;
function carryShared(target: Values, before: Values, after: Values): Values {
  const next = { ...target };
  // Si la posición siguiente tenía lo mismo (o nada), toma lo corregido; si tenía algo propio (su
  // propio enlace, por ejemplo), no se pisa.
  for (const key of SHARED) if (!next[key] || next[key] === before[key]) next[key] = after[key] ?? "";
  return next;
}

function ImportWizard({
  positions,
  countries,
  onClose,
  onPublished,
}: {
  positions: PostingPrefill[];
  countries: Option[];
  onClose: () => void;
  onPublished: (jobs: PublishedJob[]) => void;
}) {
  const t = useTranslations("Import");
  const tj = useTranslations("Jobs");
  return (
    <PositionsDialog
      positions={positions}
      intro={t("wizardIntro")}
      fields={({ prefix, values, errors }) => <ImportFields prefix={prefix} v={(name) => values[name] ?? ""} errors={errors} countries={countries} />}
      readValues={importValuesFrom}
      check={checkImportedJob}
      carry={carryShared}
      summary={(values) =>
        `${values.confidential === "on" ? tj("confidentialCompany") : values.companyName} · ${tj(`workModeOptions.${values.workMode as "remote"}`)}`
      }
      question={{ title: (count) => t("question", { count }), hint: (count) => t("questionHint", { count }) }}
      confirm={(context) => <PublishAll context={context} onPublished={onPublished} />}
      onClose={onClose}
    />
  );
}

function PublishAll({ context, onPublished }: { context: ConfirmContext; onPublished: (jobs: PublishedJob[]) => void }) {
  const t = useTranslations("Import");
  const tw = useTranslations("JobImport.wizard");
  const [state, action, pending] = useActionState(publishImportedJobs, { status: "idle" });
  const count = context.included.length;
  const handled = useRef(0);

  useEffect(() => {
    if (state.status === "idle" || handled.current === state.run) return;
    handled.current = state.run;
    if (state.status === "done") {
      // Desmonta el modal (se cierra sin preguntar).
      onPublished(state.jobs);
    } else if (state.index !== undefined) {
      // Vuelve a la posición rechazada, con el campo marcado.
      const step = context.included[state.index]?.index;
      if (step !== undefined) context.showStep(step, state.fieldErrors ?? {}, state.code === "company_exists" ? t("sources.errors.company_exists") : undefined);
    }
  }, [state, context, onPublished, t]);

  return (
    <form action={action} className="flex flex-col items-end gap-2">
      <input type="hidden" name="payload" value={JSON.stringify(context.included.map((item) => item.values))} />
      {state.status === "error" && state.index === undefined && (
        <p role="alert" className="text-sm text-destructive">
          {tw("failed")}
        </p>
      )}
      <Button type="submit" disabled={pending || count === 0} aria-busy={pending || undefined}>
        {pending ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : <Send aria-hidden="true" />}
        {tw("publish", { count })}
      </Button>
    </form>
  );
}
