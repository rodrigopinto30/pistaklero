"use client";

import { useTranslations } from "next-intl";
import { useActionState, useId, useRef, useState } from "react";
import { Field, FieldGrid, FormMessage, useFocusFirstError, valueOf } from "@/components/forms/field";
import type { FieldError } from "@/lib/forms";
import { Button } from "@/components/ui/button";
import { keepOnFailure } from "@/components/forms/keep-on-failure";
import { useFormChanged } from "@/components/forms/use-form-changed";
import { CountryPicker } from "@/components/forms/country-picker";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { idleState } from "@/lib/forms";
import { CURRENCIES, SALARY_BASES, SALARY_PERIODS } from "@/lib/validation/profile";
import { EMPLOYMENT_TYPES, QUESTION_TYPES, APPLY_MODES, SENIORITIES, WORK_MODES, jobFormValues } from "@/lib/validation/job";
import { saveJob } from "../actions";
import { ClosingDateField } from "@/components/forms/closing-date-field";
import { RichTextarea } from "@/components/editor/rich-textarea";
import { Tip } from "@/components/tip";
import { parseRequirements, RequirementsEditor } from "./requirements-editor";
import type { Option } from "@/lib/search-options";
import { CountryScopeFields } from "./country-scope-fields";
import { AREAS } from "@/lib/areas";
import { useKeepOnReset } from "@/components/forms/use-keep-on-reset";

export type JobFormValues = Record<string, string>;

function Fieldset({ legend, hint, disabled, children }: { legend: string; hint?: string; disabled?: boolean; children: React.ReactNode }) {
  const hintId = useId();
  return (
    // Bloqueado, el aviso explica por qué (lo lee también quien navega con lector de pantalla).
    <fieldset disabled={disabled} aria-describedby={disabled && hint ? hintId : undefined} className="flex flex-col gap-4 rounded-2xl bg-card shadow-soft p-5">
      <legend className="px-1 text-lg font-semibold">{legend}</legend>
      {hint && (
        <p id={hintId} className="-mt-2 text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      {children}
    </fieldset>
  );
}

// Sin red o con un corte, lo escrito queda en pantalla y se puede reintentar (ver keepOnFailure).
const save = keepOnFailure(saveJob, jobFormValues);

export function JobForm({
  locale,
  jobId,
  saved,
  countries,
  timezones,
  mode,
  questionsLocked = false,
}: {
  locale: string;
  jobId?: string;
  saved: JobFormValues;
  countries: Option[];
  timezones: Option[];
  /** La oferta ya tiene postulaciones: las preguntas quedan fijas (las respuestas dejarían de tener sentido). */
  questionsLocked?: boolean;
  /** "draft": se puede publicar o guardar como borrador. "live": ya salió; guardar no cambia el estado. */
  mode: "draft" | "live";
}) {
  const t = useTranslations("Jobs");
  const tForm = useTranslations("Form");
  const [state, action, pending] = useActionState(save, idleState);
  // Editando una oferta publicada, "Guardar cambios" se activa recién cuando algo cambió.
  const { button: saveButton, changed } = useFormChanged(mode !== "draft");
  const formRef = useFocusFirstError(state);
  const errors = state.status === "error" ? state.fieldErrors : {};
  // Las preguntas bloqueadas no se pueden cambiar (ni viajan en el envío): siempre se ven como están guardadas,
  // también después de un error de otro campo.
  const v = (name: string) => (questionsLocked && name.startsWith("question") ? (saved[name] ?? "") : valueOf(state, name, saved[name]));
  // Tras un error no se guardó nada: el botón sigue activo aunque el formulario ya muestre lo enviado.
  const canSave = changed || state.status === "error";

  return (
    <form ref={formRef} action={action} noValidate className="flex flex-col gap-6">
      <input type="hidden" name="locale" value={locale} />
      {jobId && <input type="hidden" name="jobId" value={jobId} />}

      <JobFields prefix="job" v={v} errors={errors} countries={countries} timezones={timezones} questionsLocked={questionsLocked} />

      <FormMessage state={state} success="jobSaved" />
      <div className="flex flex-wrap gap-2">
        {mode === "draft" ? (
          <>
            <Button type="submit" name="intent" value="publish" disabled={pending}>
              {t("publish")}
            </Button>
            <Button type="submit" name="intent" value="draft" variant="outline" disabled={pending}>
              {t("saveDraft")}
            </Button>
          </>
        ) : (
          <Tip label={canSave ? null : tForm("noChanges")}>
          <Button
            ref={saveButton}
            type="submit"
            name="intent"
            value="save"
            disabled={pending}
            aria-disabled={!canSave || undefined}
            onClick={(event) => {
              if (!canSave) event.preventDefault();
            }}
            className={canSave ? undefined : "cursor-not-allowed opacity-50"}
          >
            {t("saveChanges")}
          </Button>
          </Tip>
        )}
      </div>
    </form>
  );
}

/**
 * Los campos de una oferta (sin el <form> ni los botones). Los usa el formulario de la página y el
 * asistente de varias posiciones; `prefix` separa los ids cuando los dos están en la misma página.
 */
export function JobFields({
  prefix,
  v,
  errors,
  countries,
  timezones,
  questionsLocked = false,
}: {
  prefix: string;
  v: (name: string) => string;
  errors: Record<string, FieldError>;
  countries: Option[];
  timezones: Option[];
  questionsLocked?: boolean;
}) {
  const t = useTranslations("Jobs");
  const tForm = useTranslations("Form");
  const tAreas = useTranslations("Areas");
  const [applyMode, setApplyMode] = useState<(typeof APPLY_MODES)[number]>(v("applyMode") === "external" ? "external" : "pistaklero");

  const select = (name: string, options: readonly string[], label: (o: string) => string) =>
    function SelectControl(p: object) {
      return (
    <NativeSelect {...p} defaultValue={v(name)}>
      {options.map((o) => (
        <option key={o} value={o}>
          {label(o)}
        </option>
      ))}
    </NativeSelect>
      );
    };

  return (
    <>
        <Fieldset legend={t("sections.basics")}>
          <Field id={`${prefix}-title`} name="title" label={t("title")} required hint={t("titleHint")} error={errors.title}>
            {(p) => <Input {...p} maxLength={100} defaultValue={v("title")} />}
          </Field>
          <Field id={`${prefix}-description`} name="description" label={t("description")} required hint={t("descriptionHint")} error={errors.description}>
            {(p) => <RichTextarea {...p} className="min-h-56" maxLength={8000} placeholder={t("descriptionPlaceholder")} defaultValue={v("description")} />}
          </Field>
          <Field id={`${prefix}-area`} name="area" label={t("area")} required hint={t("areaHint")} error={errors.area}>
            {(p) => <AreaSelect {...p} initial={v("area")} placeholder={t("areaPlaceholder")} label={(area) => tAreas(area)} />}
          </Field>
          <Field id={`${prefix}-language`} name="language" label={t("language")} required error={errors.language}>
            {(p) => (
              <NativeSelect {...p} defaultValue={v("language")}>
                <option value="es" lang="es">Español</option>
                <option value="en" lang="en">English</option>
              </NativeSelect>
            )}
          </Field>
        </Fieldset>

        <Fieldset legend={t("sections.conditions")}>
          <FieldGrid className="sm:grid-cols-3">
            <Field id={`${prefix}-seniority`} name="seniority" label={t("seniority")} required error={errors.seniority}>
              {select("seniority", SENIORITIES, (o) => t(`seniorityOptions.${o as (typeof SENIORITIES)[number]}`))}
            </Field>
            <Field id={`${prefix}-employmentType`} name="employmentType" label={t("employmentType")} required error={errors.employmentType}>
              {select("employmentType", EMPLOYMENT_TYPES, (o) => t(`employmentOptions.${o as (typeof EMPLOYMENT_TYPES)[number]}`))}
            </Field>
            <Field id={`${prefix}-workMode`} name="workMode" label={t("workMode")} required error={errors.workMode}>
              {select("workMode", WORK_MODES, (o) => t(`workModeOptions.${o as (typeof WORK_MODES)[number]}`))}
            </Field>
          </FieldGrid>
          <CountryScopeFields prefix={prefix} v={v} errors={errors} countries={countries} />
          <FieldGrid className="sm:grid-cols-2">
            <Field id={`${prefix}-city`} name="city" label={t("city")} error={errors.city}>
              {(p) => <Input {...p} maxLength={80} defaultValue={v("city")} />}
            </Field>
            <ClosingDateField id={`${prefix}-validThrough`} defaultValue={v("validThrough")} error={errors.validThrough} />
          </FieldGrid>
        </Fieldset>

        <Fieldset legend={t("sections.schedule")} hint={t("scheduleHint")}>
          <FieldGrid className="grid-cols-2">
            <Field id={`${prefix}-workHoursStart`} name="workHoursStart" label={t("workHoursStart")} error={errors.workHoursStart}>
              {(p) => <Input {...p} type="time" defaultValue={v("workHoursStart")} />}
            </Field>
            <Field id={`${prefix}-workHoursEnd`} name="workHoursEnd" label={t("workHoursEnd")} error={errors.workHoursEnd}>
              {(p) => <Input {...p} type="time" defaultValue={v("workHoursEnd")} />}
            </Field>
          </FieldGrid>
          <Field id={`${prefix}-workTimezone`} name="workTimezone" label={t("workTimezone")} hint={t("workTimezoneHint")} error={errors.workTimezone}>
            {(p) => <CountryPicker {...p} kind="timezone" options={timezones} defaultValue={v("workTimezone")} emptyLabel={t("noTimezone")} />}
          </Field>
          <label className="inline-flex min-h-10 cursor-pointer items-start gap-3 self-start text-sm">
            <input type="checkbox" name="flexibleHours" defaultChecked={v("flexibleHours") === "on"} className="mt-0.5 size-4 shrink-0 accent-primary" />
            <span>
              <span className="font-medium">{t("flexibleHours")}</span>
              <span className="block text-muted-foreground">{t("flexibleHoursHint")}</span>
            </span>
          </label>
        </Fieldset>

        <Fieldset legend={t("sections.salary")} hint={t("salaryHint")}>
          <FieldGrid className="sm:grid-cols-2 lg:grid-cols-5">
            <Field id={`${prefix}-salaryMin`} name="salaryMin" label={t("salaryMin")} error={errors.salaryMin}>
              {(p) => <Input {...p} type="number" inputMode="decimal" min="1" step="any" defaultValue={v("salaryMin")} />}
            </Field>
            <Field id={`${prefix}-salaryMax`} name="salaryMax" label={t("salaryMax")} error={errors.salaryMax}>
              {(p) => <Input {...p} type="number" inputMode="decimal" min="1" step="any" defaultValue={v("salaryMax")} />}
            </Field>
            <Field id={`${prefix}-salaryCurrency`} name="salaryCurrency" label={t("salaryCurrency")} required error={errors.salaryCurrency}>
              {select("salaryCurrency", CURRENCIES, (o) => o)}
            </Field>
            <Field id={`${prefix}-salaryPeriod`} name="salaryPeriod" label={t("salaryPeriod")} required error={errors.salaryPeriod}>
              {select("salaryPeriod", SALARY_PERIODS, (o) => t(`periodShort.${o as (typeof SALARY_PERIODS)[number]}`))}
            </Field>
            <Field id={`${prefix}-salaryBasis`} name="salaryBasis" label={t("salaryBasis")} required error={errors.salaryBasis}>
              {select("salaryBasis", SALARY_BASES, (o) => t(`basisShort.${o as (typeof SALARY_BASES)[number]}`))}
            </Field>
          </FieldGrid>
          <label className="inline-flex min-h-10 cursor-pointer items-start gap-3 self-start text-sm">
            <input type="checkbox" name="salaryNegotiable" defaultChecked={v("salaryNegotiable") === "on"} className="mt-0.5 size-4 shrink-0 accent-primary" />
            <span>
              <span className="font-medium">{t("salaryNegotiable")}</span>
              <span className="block text-muted-foreground">{t("salaryNegotiableHint")}</span>
            </span>
          </label>
        </Fieldset>

        <Fieldset legend={t("sections.requirements")}>
          <p id={`${prefix}-requirements-hint`} className="-mt-2 text-sm text-muted-foreground">
            {t("requirements.hint")}
          </p>
          {errors.requirements && (
            <p id={`${prefix}-requirements-error`} className="text-sm text-destructive">{tForm(`errors.${errors.requirements.code}`, { limit: errors.requirements.limit ?? 0 })}</p>
          )}
          {/* Se vuelve a montar con lo enviado: así, después de un error, cada fila conserva lo escrito. */}
          <RequirementsEditor key={v("requirements")} initial={parseRequirements(v("requirements"))} invalid={Boolean(errors.requirements)} hintId={errors.requirements ? `${`${prefix}-requirements-error`} ${`${prefix}-requirements-hint`}` : `${prefix}-requirements-hint`} />
        </Fieldset>

        <Fieldset legend={t("sections.apply")} hint={t("applyHint")}>
          <div role="radiogroup" aria-label={t("sections.apply")} className="grid gap-2 sm:grid-cols-2">
            {APPLY_MODES.map((mode) => (
              <label
                key={mode}
                className="flex cursor-pointer flex-col gap-1 rounded-xl bg-muted/60 p-4 has-checked:bg-primary/10 has-checked:ring-2 has-checked:ring-primary has-focus-visible:outline-2 has-focus-visible:outline-ring"
              >
                <span className="flex items-center gap-2 font-medium">
                  <input
                    type="radio"
                    name="applyMode"
                    value={mode}
                    defaultChecked={v("applyMode") === mode || (mode === "pistaklero" && v("applyMode") !== "external")}
                    onChange={() => setApplyMode(mode)}
                    className="size-4 shrink-0 accent-primary"
                  />
                  {t(`applyModes.${mode}`)}
                </span>
                <span className="text-sm text-muted-foreground">{t(`applyModeHints.${mode}`)}</span>
              </label>
            ))}
          </div>
          {applyMode === "external" && (
            <Field id={`${prefix}-externalUrl`} name="externalUrl" label={t("externalUrl")} required hint={t("externalUrlHint")} error={errors.externalUrl}>
              {(p) => <Input {...p} type="url" inputMode="url" placeholder="https://" defaultValue={v("externalUrl")} />}
            </Field>
          )}
        </Fieldset>

        {/* Fuera del fieldset bloqueado (sus campos no se envían): le avisa al servidor que no toque las preguntas. */}
        {questionsLocked && <input type="hidden" name="questionsLocked" value="1" />}
        {applyMode === "pistaklero" && (
        <Fieldset legend={t("sections.questions")} hint={questionsLocked ? t("questionsLockedHint") : t("questionsHint")} disabled={questionsLocked}>
          {([1, 2] as const).map((n) => (
            <div key={n} role="group" aria-labelledby={`${prefix}-question${n}-title`} className="flex flex-col gap-3 rounded-xl bg-muted/60 p-4">
              <p id={`${prefix}-question${n}-title`} className="font-medium">
                {t("questionN", { n })}
              </p>
              <FieldGrid className="sm:grid-cols-[12rem_1fr]">
                <Field id={`${prefix}-question${n}Type`} name={`question${n}Type`} label={t("questionType")}>
                  {select(`question${n}Type`, QUESTION_TYPES, (o) => t(`questionTypes.${o as (typeof QUESTION_TYPES)[number]}`))}
                </Field>
                <Field id={`${prefix}-question${n}Prompt`} name={`question${n}Prompt`} label={t("questionPrompt")} error={errors[`question${n}Prompt`]}>
                  {(p) => <Input {...p} maxLength={200} defaultValue={v(`question${n}Prompt`)} />}
                </Field>
              </FieldGrid>
              <Field id={`${prefix}-question${n}Options`} name={`question${n}Options`} label={t("questionOptions")} error={errors[`question${n}Options`]}>
                {(p) => <Textarea {...p} className="min-h-20" maxLength={500} defaultValue={v(`question${n}Options`)} />}
              </Field>
            </div>
          ))}
        </Fieldset>
        )}
    </>
  );
}

/** El área de la oferta: se conserva después de un error (React reinicia el formulario tras cada envío). */
function AreaSelect({ initial, placeholder, label, ...props }: React.ComponentProps<"select"> & { initial: string; placeholder: string; label: (area: (typeof AREAS)[number]) => string }) {
  const [area, setArea] = useState(initial);
  const ref = useRef<HTMLSelectElement>(null);
  useKeepOnReset(ref, area);
  return (
    <NativeSelect {...props} ref={ref} value={area} onChange={(event) => setArea(event.target.value)}>
      <option value="">{placeholder}</option>
      {AREAS.map((option) => (
        <option key={option} value={option}>
          {label(option)}
        </option>
      ))}
    </NativeSelect>
  );
}
