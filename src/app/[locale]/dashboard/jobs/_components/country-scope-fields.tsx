"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { CountryPicker } from "@/components/forms/country-picker";
import { Field } from "@/components/forms/field";
import type { FieldError } from "@/lib/forms";
import { REGION_CODES } from "@/lib/regions";
import { COUNTRY_SCOPES, MAX_COUNTRIES } from "@/lib/validation/job";

/**
 * "¿Dónde?" de una oferta: sin especificar, global, o regiones y países (por ejemplo, remota desde LATAM,
 * o desde Argentina, Uruguay y México). Las regiones y el selector no desaparecen: se habilitan con
 * "Elegir regiones o países".
 * Lo usan el formulario de las empresas, su asistente y "Importar una oferta" del admin.
 * Manda `countryScope`, un campo `regions` por región y un campo `countries` por país.
 */
export function CountryScopeFields({
  prefix,
  v,
  errors,
  countries,
}: {
  prefix: string;
  v: (name: string) => string;
  errors: Record<string, FieldError>;
  countries: { code: string; name: string }[];
}) {
  const t = useTranslations("Jobs");
  const [countryScope, setCountryScope] = useState(v("countryScope") || "unspecified");
  const chosenRegions = v("regions").split(",").filter(Boolean);
  const choosing = countryScope === "countries";
  return (
    <>
      <div role="radiogroup" aria-labelledby={`${prefix}-countryScope-label`} className="flex flex-col gap-2">
        <p id={`${prefix}-countryScope-label`} className="text-sm font-medium">
          {t("countryScope")}
        </p>
        <div className="flex flex-wrap gap-2">
          {COUNTRY_SCOPES.map((scope) => (
            <label
              key={scope}
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg bg-secondary px-3 text-sm has-checked:bg-primary/10 has-checked:text-primary has-focus-visible:outline-2 has-focus-visible:outline-ring"
            >
              <input
                type="radio"
                name="countryScope"
                value={scope}
                defaultChecked={countryScope === scope}
                onChange={() => setCountryScope(scope)}
                className="size-4 shrink-0 accent-primary"
              />
              {t(`countryScopes.${scope}`)}
            </label>
          ))}
        </div>
      </div>
      <fieldset disabled={!choosing} aria-describedby={`${prefix}-regions-hint`} className="flex flex-col gap-2 disabled:opacity-60">
        <legend className="mb-2 text-sm font-medium">{t("regionsLabel")}</legend>
        <div className="flex flex-wrap gap-2">
          {REGION_CODES.map((region) => (
            <label
              key={region}
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-secondary px-3 text-sm has-checked:bg-primary/10 has-checked:text-primary has-disabled:cursor-not-allowed has-focus-visible:outline-2 has-focus-visible:outline-ring"
            >
              <input type="checkbox" name="regions" value={region} defaultChecked={chosenRegions.includes(region)} className="size-4 shrink-0 accent-primary" />
              {t(`regions.${region}`)}
            </label>
          ))}
        </div>
        <p id={`${prefix}-regions-hint`} className="text-sm text-muted-foreground">
          {t("regionsHint")}
        </p>
      </fieldset>
      <Field id={`${prefix}-countries`} name="countries" label={t("countries")} required={choosing} hint={t("countriesHint")} error={errors.countries}>
        {(p) => (
          <CountryPicker
            {...p}
            multiple
            max={MAX_COUNTRIES}
            options={countries}
            defaultValue={v("countries").split(",").filter(Boolean)}
            disabled={!choosing}
          />
        )}
      </Field>
    </>
  );
}
