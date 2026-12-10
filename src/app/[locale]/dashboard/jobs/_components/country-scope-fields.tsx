"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { CountryPicker } from "@/components/forms/country-picker";
import { Field } from "@/components/forms/field";
import type { FieldError } from "@/lib/forms";
import { COUNTRY_SCOPES } from "@/lib/validation/job";

/**
 * "¿Dónde?" de una oferta: sin especificar, global o uno o varios países (por ejemplo, remota desde
 * Argentina, Uruguay o México). El selector no desaparece: se habilita con "Elegir países".
 * Lo usan el formulario de las empresas, su asistente y "Importar una oferta" del admin.
 * Manda `countryScope` y un campo `countries` por país.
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
      <Field id={`${prefix}-countries`} name="countries" label={t("countries")} required={countryScope === "countries"} hint={t("countriesHint")} error={errors.countries}>
        {(p) => (
          <CountryPicker
            {...p}
            multiple
            options={countries}
            defaultValue={v("countries").split(",").filter(Boolean)}
            disabled={countryScope !== "countries"}
          />
        )}
      </Field>
    </>
  );
}
