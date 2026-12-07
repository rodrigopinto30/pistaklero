"use client";

import { Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { CountryPicker } from "@/components/forms/country-picker";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { LANGUAGE_LEVELS, MAX_LANGUAGES } from "@/lib/languages";

type Row = { key: number; code: string; level: string };

/**
 * Idiomas con su nivel (como en LinkedIn): una fila por idioma, tantas como haga falta. El idioma se
 * busca en la lista completa; el nivel puede quedar "Sin especificar".
 * - Los campos no se controlan con estado (React reinicia el formulario después de enviarlo): cada
 *   fila arranca con lo que se envió, así nada se borra si hay un error.
 * - Al quitar una fila, el foco pasa a la anterior o a "Agregar idioma".
 */
export function LanguagesEditor({
  idPrefix,
  initial,
  options,
  invalid,
}: {
  idPrefix: string;
  initial: { code: string; level: string | null }[];
  options: { code: string; name: string }[];
  invalid?: boolean;
}) {
  const t = useTranslations("Languages");
  const next = useRef(initial.length);
  const [rows, setRows] = useState<Row[]>(() =>
    (initial.length > 0 ? initial : [{ code: "", level: "" }]).map((row, key) => ({ key, code: row.code, level: row.level ?? "" }))
  );
  const list = useRef<HTMLOListElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const full = rows.length >= MAX_LANGUAGES;

  const focusRow = (index: number) =>
    requestAnimationFrame(() => list.current?.querySelectorAll<HTMLInputElement>("input[role=combobox]")[index]?.focus());

  const add = () => {
    if (full) return;
    setRows((current) => [...current, { key: ++next.current, code: "", level: "" }]);
    focusRow(rows.length);
  };

  const remove = (index: number) => {
    setRows((current) => current.filter((_, i) => i !== index));
    if (index > 0) focusRow(index - 1);
    else requestAnimationFrame(() => addButton.current?.focus());
  };

  return (
    <div className="flex flex-col gap-3">
      <div aria-hidden="true" className="hidden grid-cols-[1fr_13rem_2.5rem] gap-2 text-sm font-medium text-muted-foreground sm:grid">
        <span>{t("language")}</span>
        <span>{t("level")}</span>
      </div>
      <ol ref={list} className="flex flex-col gap-3 sm:gap-2">
        {rows.map((row, index) => {
          const id = `${idPrefix}-language-${row.key}`;
          return (
            <li key={row.key} className="grid grid-cols-[1fr_2.5rem] gap-2 sm:grid-cols-[1fr_13rem_2.5rem]">
              <div>
                <label htmlFor={id} className="sr-only">
                  {t("languageOf", { n: index + 1 })}
                </label>
                <CountryPicker
                  kind="language"
                  id={id}
                  name="languageCode"
                  options={options}
                  defaultValue={row.code}
                  aria-invalid={invalid || undefined}
                  aria-describedby={`${idPrefix}-languages-hint`}
                />
              </div>
              <div className="col-start-1 sm:col-start-auto">
                <label htmlFor={`${id}-level`} className="sr-only">
                  {t("levelOf", { n: index + 1 })}
                </label>
                <NativeSelect id={`${id}-level`} name="languageLevel" defaultValue={row.level}>
                  <option value="">{t("noLevel")}</option>
                  {LANGUAGE_LEVELS.map((level) => (
                    <option key={level} value={level}>
                      {t(`levels.${level}`)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <button
                type="button"
                onClick={() => remove(index)}
                aria-label={t("remove", { n: index + 1 })}
                className="col-start-2 row-start-1 inline-flex size-10 items-center justify-center rounded-lg text-destructive hover:bg-destructive/10 sm:col-start-auto sm:row-start-auto"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ol>
      <Button ref={addButton} type="button" variant="outline" onClick={add} disabled={full} className="self-start">
        <Plus aria-hidden="true" />
        {full ? t("full", { max: MAX_LANGUAGES }) : t("add")}
      </Button>
    </div>
  );
}
