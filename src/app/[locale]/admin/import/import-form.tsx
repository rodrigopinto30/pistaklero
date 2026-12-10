"use client";

import { SkipForward, Sparkles } from "lucide-react";
import { CountryPicker } from "@/components/forms/country-picker";
import { useTranslations } from "next-intl";
import { useActionState, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { ReadPostingState } from "@/app/[locale]/dashboard/jobs/import-actions";
import { PostingInputs, ReviewList } from "@/app/[locale]/dashboard/jobs/_components/job-import";
import type { PostingPrefill } from "@/lib/job-import/normalize";
import { Field, FieldGrid, FormMessage, useFocusFirstError, valueOf } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { idleState } from "@/lib/forms";
import { EMPLOYMENT_TYPES, SENIORITIES, VALID_DAYS, WORK_MODES } from "@/lib/validation/job";
import { CURRENCIES, SALARY_BASES, SALARY_PERIODS } from "@/lib/validation/profile";
import { publishImportedJob, readImportPosting } from "./actions";

type Option = { code: string; name: string };

/**
 * Revisar y publicar una posición. `onPublished` recibe lo publicado (en el asistente, la empresa y el
 * enlace pasan a la posición siguiente). Sin `onPublished`, muestra el aviso y "Importar otra".
 */
function ReviewForm({
  proposed,
  countries,
  onPublished,
  onAnother,
  onSkip,
}: {
  proposed: Record<string, string>;
  countries: Option[];
  onPublished?: (values: Record<string, string>) => void;
  onAnother?: () => void;
  /** En el asistente de varias posiciones: "Saltear esta posición", al lado de publicar. */
  onSkip?: () => void;
}) {
  const t = useTranslations("Import");
  const tj = useTranslations("Jobs");
  const [confidential, setConfidential] = useState(proposed.confidential === "on");
  const [state, action] = useActionState(async (prev: Awaited<ReturnType<typeof publishImportedJob>>, formData: FormData) => {
    const result = await publishImportedJob(prev, formData);
    if (result.status === "success") onPublished?.(Object.fromEntries([...formData.entries()].filter((entry): entry is [string, string] => typeof entry[1] === "string")));
    return result;
  }, idleState);
  const formRef = useFocusFirstError(state);
  const errors = state.status === "error" ? state.fieldErrors : {};
  const v = (name: string, fallback = "") => valueOf(state, name, proposed[name] ?? fallback);
  const published = useRef<HTMLParagraphElement>(null);
  const done = state.status === "success" && !onPublished;
  // El formulario largo se reemplaza por el aviso: el foco va ahí (si no, queda en la nada).
  useEffect(() => {
    if (done) published.current?.focus();
  }, [done]);

  if (done) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p ref={published} tabIndex={-1} role="status" className="w-full rounded-xl bg-primary/10 p-4 text-primary focus:outline-none">
          {t("published")}
        </p>
        {onAnother && (
          <Button type="button" variant="outline" onClick={onAnother}>
            {t("another")}
          </Button>
        )}
      </div>
    );
  }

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
    <form ref={formRef} action={action} noValidate className="flex flex-col gap-4">
      {/* Sin empresa en el posteo: "Empresa confidencial" (sin nombre, logo ni página). */}
      <div className="flex items-start gap-3">
        <input
          id="imp-confidential"
          type="checkbox"
          name="confidential"
          value="on"
          checked={confidential}
          onChange={(event) => setConfidential(event.currentTarget.checked)}
          aria-describedby="imp-confidential-hint"
          className="mt-0.5 size-4 shrink-0 accent-primary"
        />
        <div className="flex flex-col gap-1">
          <label htmlFor="imp-confidential" className="text-sm font-medium">
            {t("confidential")}
          </label>
          <p id="imp-confidential-hint" className="text-sm text-muted-foreground">
            {t("confidentialHint")}
          </p>
        </div>
      </div>
      {/* Escondidos (no desmontados) al marcar confidencial: si se desmarca, lo escrito sigue ahí. */}
      <div hidden={confidential}>
        <FieldGrid className="sm:grid-cols-2">
          <Field id="imp-companyName" name="companyName" label={t("companyName")} required error={errors.companyName}>
            {(p) => <Input {...p} maxLength={80} defaultValue={v("companyName")} disabled={confidential} />}
          </Field>
          <Field id="imp-companyWebsite" name="companyWebsite" label={t("companyWebsite")} error={errors.companyWebsite}>
            {(p) => <Input {...p} type="url" inputMode="url" defaultValue={v("companyWebsite")} disabled={confidential} />}
          </Field>
        </FieldGrid>
      </div>
      <Field id="imp-externalUrl" name="externalUrl" label={t("externalUrl")} required hint={t("externalUrlHint")} error={errors.externalUrl}>
        {(p) => <Input {...p} type="url" inputMode="url" defaultValue={v("externalUrl")} />}
      </Field>
      <Field id="imp-title" name="title" label={tj("title")} required error={errors.title}>
        {(p) => <Input {...p} maxLength={100} defaultValue={v("title")} />}
      </Field>
      <Field id="imp-summary" name="summary" label={t("summary")} required hint={t("summaryHint")} error={errors.summary}>
        {(p) => <Textarea {...p} maxLength={600} defaultValue={v("summary")} />}
      </Field>
      <FieldGrid className="sm:grid-cols-4">
        <Field id="imp-language" name="language" label={tj("language")} required>
          {select("language", ["es", "en"], (o) => (o === "es" ? "Español" : "English"))}
        </Field>
        <Field id="imp-seniority" name="seniority" label={tj("seniority")} required>
          {select("seniority", SENIORITIES, (o) => tj(`seniorityOptions.${o as (typeof SENIORITIES)[number]}`))}
        </Field>
        <Field id="imp-employmentType" name="employmentType" label={tj("employmentType")} required>
          {select("employmentType", EMPLOYMENT_TYPES, (o) => tj(`employmentOptions.${o as (typeof EMPLOYMENT_TYPES)[number]}`))}
        </Field>
        <Field id="imp-workMode" name="workMode" label={tj("workMode")} required>
          {select("workMode", WORK_MODES, (o) => tj(`workModeOptions.${o as (typeof WORK_MODES)[number]}`))}
        </Field>
      </FieldGrid>
      <FieldGrid className="sm:grid-cols-3">
        <Field id="imp-country" name="country" label={tj("country")} error={errors.country}>
          {(p) => (
            <CountryPicker {...p} options={countries} defaultValue={v("country")} emptyLabel={tj("noCountry")} />
          )}
        </Field>
        <Field id="imp-city" name="city" label={tj("city")} error={errors.city}>
          {(p) => <Input {...p} maxLength={80} defaultValue={v("city")} />}
        </Field>
        <Field id="imp-validDays" name="validDays" label={tj("validDays")} required>
          {select("validDays", VALID_DAYS, (o) => tj("validDaysOption", { days: o }))}
        </Field>
      </FieldGrid>
      <fieldset className="flex flex-col gap-3 rounded-xl bg-muted/60 p-4">
        <legend className="px-1 font-medium">{t("salary")}</legend>
        <p className="text-sm text-muted-foreground">{t("salaryHint")}</p>
        <FieldGrid className="sm:grid-cols-5">
          <Field id="imp-salaryMin" name="salaryMin" label={tj("salaryMin")} error={errors.salaryMin}>
            {(p) => <Input {...p} type="number" inputMode="decimal" min="1" step="any" defaultValue={v("salaryMin")} />}
          </Field>
          <Field id="imp-salaryMax" name="salaryMax" label={tj("salaryMax")} error={errors.salaryMax}>
            {(p) => <Input {...p} type="number" inputMode="decimal" min="1" step="any" defaultValue={v("salaryMax")} />}
          </Field>
          <Field id="imp-salaryCurrency" name="salaryCurrency" label={tj("salaryCurrency")}>
            {select("salaryCurrency", CURRENCIES, (o) => o, "—")}
          </Field>
          <Field id="imp-salaryPeriod" name="salaryPeriod" label={tj("salaryPeriod")}>
            {select("salaryPeriod", SALARY_PERIODS, (o) => tj(`periodShort.${o as (typeof SALARY_PERIODS)[number]}`), "—")}
          </Field>
          <Field id="imp-salaryBasis" name="salaryBasis" label={tj("salaryBasis")}>
            {select("salaryBasis", SALARY_BASES, (o) => tj(`basisShort.${o as (typeof SALARY_BASES)[number]}`), "—")}
          </Field>
        </FieldGrid>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton label={t("publish")} requireChanges={false} />
        {onSkip && (
          <Button type="button" variant="outline" onClick={onSkip}>
            <SkipForward aria-hidden="true" />
            {t("skip")}
          </Button>
        )}
      </div>
      <FormMessage state={state} success="published" />
    </form>
  );
}

type Batch = { attempt: number; positions: PostingPrefill[] };

/**
 * "Importar una oferta": Claude lee la captura, el PDF o el texto del posteo y propone los campos.
 * - Una posición (o carga a mano): un formulario para revisar y publicar.
 * - Varias: se revisan de a una ("Posición 2 de 3"): publicar o saltear. La empresa y el enlace que se
 *   publicaron pasan a la siguiente, por si se corrigieron.
 */
export function ImportForm({ aiEnabled, countries, locale }: { aiEnabled: boolean; countries: Option[]; locale: string }) {
  const t = useTranslations("Import");
  const [batch, setBatch] = useState<Batch | null>(null);
  const [manual, setManual] = useState(0);
  // "Importar otra": se limpian también el archivo y el texto de arriba, y el foco vuelve ahí.
  const [inputs, setInputs] = useState(0);
  const readTitle = useRef<HTMLHeadingElement>(null);
  const another = () => {
    setBatch(null);
    setManual((n) => n + 1);
    setInputs((n) => n + 1);
    requestAnimationFrame(() => readTitle.current?.focus());
  };
  const handle = (state: ReadPostingState) => {
    if (state.status === "ok") setBatch({ attempt: state.attempt, positions: state.positions });
  };
  const defaults = { language: locale, seniority: "junior", employmentType: "full_time", workMode: "remote", validDays: "30" };

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="import-ai" className="flex flex-col gap-4 rounded-2xl bg-card p-5 shadow-soft">
        <h2 ref={readTitle} tabIndex={-1} id="import-ai" className="flex items-center gap-2 text-lg font-semibold focus:outline-none">
          <Sparkles aria-hidden="true" className="size-5 text-primary" />
          {t("readTitle")}
        </h2>
        {aiEnabled ? (
          <PostingInputs key={inputs} locale={locale} read={readImportPosting} onResult={handle} target={{ anchor: "#import-review", announceMany: true, listReview: false }} />
        ) : (
          <p className="text-sm text-muted-foreground">{t("aiDisabled")}</p>
        )}
      </section>

      <section id="import-review" tabIndex={-1} aria-labelledby="import-review-title" className="flex scroll-mt-44 flex-col gap-3 rounded-2xl bg-card p-5 shadow-soft focus:outline-none">
        <h2 id="import-review-title" className="text-lg font-semibold">
          {t("reviewTitle")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("reviewHint")}</p>
        {batch && batch.positions.length > 1 ? (
          <PositionSteps key={batch.attempt} positions={batch.positions} countries={countries} onAnother={another} />
        ) : (
          // Cada lectura nueva vuelve a montar el formulario con los valores propuestos.
          <SinglePosition
            key={batch ? batch.attempt : `manual-${manual}`}
            prefill={batch?.positions[0] ?? { values: defaults, review: [] }}
            countries={countries}
            onAnother={another}
          />
        )}
      </section>
    </div>
  );
}

function SinglePosition({ prefill, countries, onAnother }: { prefill: PostingPrefill; countries: Option[]; onAnother: () => void }) {
  const tFields = useTranslations("JobImport.fields");
  return (
    <div className="flex flex-col gap-4">
      {prefill.review.length > 0 && <ReviewList items={prefill.review} label={(field) => tFields(field)} />}
      <ReviewForm proposed={prefill.values} countries={countries} onAnother={onAnother} />
    </div>
  );
}

/** Los campos de la empresa y del enlace que pasan de una posición publicada a la siguiente. */
const SHARED = ["confidential", "companyName", "companyWebsite", "externalUrl"] as const;

/**
 * La empresa que se publicó (por si se corrigió) pasa a la siguiente posición. El enlace, solo si la
 * posición no trae uno propio: si cada puesto tiene su formulario, no se pisa.
 */
function withShared(values: Record<string, string>, shared: Record<string, string>) {
  if (Object.keys(shared).length === 0) return values;
  return {
    ...values,
    confidential: shared.confidential,
    companyName: shared.companyName,
    companyWebsite: shared.companyWebsite,
    externalUrl: values.externalUrl || shared.externalUrl,
  };
}

function PositionSteps({ positions, countries, onAnother }: { positions: PostingPrefill[]; countries: Option[]; onAnother: () => void }) {
  const t = useTranslations("Import");
  const tFields = useTranslations("JobImport.fields");
  const [step, setStep] = useState(0);
  const [results, setResults] = useState<{ title: string; published: boolean }[]>([]);
  const [shared, setShared] = useState<Record<string, string>>({});
  const heading = useRef<HTMLHeadingElement>(null);
  const done = step >= positions.length;
  const last = results.at(-1);

  // Al pasar de posición, el foco va al título del paso (o al resumen final).
  useEffect(() => {
    if (results.length > 0) heading.current?.focus();
  }, [results.length]);

  const next = (published: boolean, values?: Record<string, string>) => {
    if (values) setShared(Object.fromEntries(SHARED.map((key) => [key, values[key] ?? ""])));
    setResults((list) => [...list, { title: values?.title ?? positions[step].values.title, published }]);
    setStep((n) => n + 1);
  };

  // Lo que pasó con la anterior va junto al título que recibe el foco (así se lee, en vez de un aviso aparte).
  const previous = last ? (last.published ? t("publishedOne", { title: last.title }) : t("skippedOne", { title: last.title })) : null;

  return (
    <div className="flex flex-col gap-4">
      {done ? (
        <div className="flex flex-col items-start gap-3">
          <h3 ref={heading} tabIndex={-1} aria-describedby={previous ? "import-previous" : undefined} className="font-semibold focus:outline-none">
            {t("batchDone", { published: results.filter((r) => r.published).length, total: positions.length })}
          </h3>
          {previous && (
            <p id="import-previous" className="text-sm text-muted-foreground">
              {previous}
            </p>
          )}
          <Button type="button" variant="outline" onClick={onAnother}>
            {t("another")}
          </Button>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-1">
            <h3 ref={heading} tabIndex={-1} aria-describedby={previous ? "import-previous" : undefined} className="font-semibold focus:outline-none">
              {t("step", { current: step + 1, total: positions.length, title: positions[step].values.title })}
            </h3>
            {previous && (
              <p id="import-previous" className="text-sm text-muted-foreground">
                {previous}
              </p>
            )}
          </div>
          {positions[step].review.length > 0 && <ReviewList items={positions[step].review} label={(field) => tFields(field)} />}
          <ReviewForm
            key={step}
            proposed={withShared(positions[step].values, shared)}
            countries={countries}
            onPublished={(values) => next(true, values)}
            onSkip={() => next(false)}
          />
        </>
      )}
    </div>
  );
}
