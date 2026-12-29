"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { CountryScopeFields } from "@/app/[locale]/dashboard/jobs/_components/country-scope-fields";
import { parseRequirements, RequirementsEditor } from "@/app/[locale]/dashboard/jobs/_components/requirements-editor";
import { Field, FieldGrid } from "@/components/forms/field";
import { RichTextarea } from "@/components/editor/rich-textarea";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { FieldError } from "@/lib/forms";
import { ClosingDateField } from "@/components/forms/closing-date-field";
import { EMPLOYMENT_TYPES, SENIORITIES, WORK_MODES } from "@/lib/validation/job";
import { CURRENCIES, SALARY_BASES, SALARY_PERIODS } from "@/lib/validation/profile";

export type Option = { code: string; name: string };

/**
 * Los campos de una oferta importada. Los usan el formulario de una posición y el asistente de varias.
 * `v` da el valor inicial de cada campo; `prefix` hace únicos los ids.
 */
export function ImportFields({ prefix, v, errors, countries }: { prefix: string; v: (name: string) => string; errors: Record<string, FieldError>; countries: Option[] }) {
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
