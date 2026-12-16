"use client";

import { Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MAX_REQUIREMENTS } from "@/lib/validation/job";

type Row = { key: number; name: string; years: string };

/** Los requisitos guardados o enviados (JSON en los valores del formulario). */
export function parseRequirements(value: string): { name: string; years: string }[] {
  try {
    const rows = JSON.parse(value || "[]");
    return Array.isArray(rows) ? rows.map((r) => ({ name: String(r?.name ?? ""), years: String(r?.years ?? "") })) : [];
  } catch {
    return [];
  }
}

/**
 * Requisitos de la oferta: un nombre ("Python", "Liderazgo", "RAG") y, si hace falta, los años
 * ("8" → "8+ años"). Los campos no se controlan con estado (React reinicia el formulario después de
 * enviarlo): cada fila arranca con lo que se envió, así nada se borra si hay un error.
 * - Enter en un requisito agrega otro (en vez de enviar el formulario).
 * - Cada fila se puede quitar; el foco pasa a la fila anterior o a "Agregar requisito".
 */
export function RequirementsEditor({ initial, invalid, hintId }: { initial: { name: string; years: string }[]; invalid?: boolean; hintId: string }) {
  const t = useTranslations("Jobs.requirements");
  const next = useRef(initial.length);
  const [rows, setRows] = useState<Row[]>(() =>
    (initial.length > 0 ? initial : [{ name: "", years: "" }]).map((row, key) => ({ key, ...row }))
  );
  const list = useRef<HTMLOListElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const full = rows.length >= MAX_REQUIREMENTS;

  const focusRow = (index: number) =>
    requestAnimationFrame(() => list.current?.querySelectorAll<HTMLInputElement>("input[name=requirementName]")[index]?.focus());

  const add = () => {
    if (full) return;
    setRows((current) => [...current, { key: ++next.current, name: "", years: "" }]);
    focusRow(rows.length);
  };

  const remove = (index: number) => {
    setRows((current) => current.filter((_, i) => i !== index));
    if (index > 0) focusRow(index - 1);
    else requestAnimationFrame(() => addButton.current?.focus());
  };

  return (
    <div className="flex flex-col gap-3">
      <div aria-hidden="true" className="hidden grid-cols-[1fr_7rem_2.5rem] gap-2 text-sm font-medium text-muted-foreground sm:grid">
        <span>{t("name")}</span>
        <span>{t("years")}</span>
      </div>
      <ol ref={list} className="flex flex-col gap-2">
        {rows.map((row, index) => (
          <li key={row.key} className="grid grid-cols-[1fr_6rem_2.5rem] gap-2 sm:grid-cols-[1fr_7rem_2.5rem]">
            <Input
              name="requirementName"
              aria-label={t("nameOf", { n: index + 1 })}
              aria-invalid={invalid || undefined}
              aria-describedby={hintId}
              defaultValue={row.name}
              maxLength={60}
              placeholder={index === 0 ? t("namePlaceholder") : undefined}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  if (index === rows.length - 1) add();
                  else focusRow(index + 1);
                }
              }}
            />
            <Input
              name="requirementYears"
              type="number"
              inputMode="numeric"
              min={1}
              max={40}
              step={1}
              aria-label={t("yearsOf", { n: index + 1 })}
              defaultValue={row.years}
              placeholder={t("yearsPlaceholder")}
            />
            <button
              type="button"
              onClick={() => remove(index)}
              aria-label={t("remove", { n: index + 1 })}
              className="inline-flex size-10 items-center justify-center rounded-lg text-destructive hover:bg-destructive/10"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ol>
      <Button ref={addButton} type="button" variant="outline" onClick={add} disabled={full} className="self-start">
        <Plus aria-hidden="true" />
        {full ? t("full", { max: MAX_REQUIREMENTS }) : t("add")}
      </Button>
    </div>
  );
}
