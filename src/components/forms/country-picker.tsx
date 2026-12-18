"use client";

import { Check, ChevronDown, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { Flag } from "@/components/flag";
import { POPULAR_COUNTRY_CODES } from "@/lib/geo";
import { type Option, searchOptions } from "@/lib/search-options";
import { cn } from "@/lib/utils";
import { useKeepOnReset } from "./use-keep-on-reset";

// Las zonas horarias llevan su `popular` desde el servidor (los nombres canónicos dependen de cada motor de fechas).
const POPULAR_BY_KIND: Record<string, ReadonlySet<string> | undefined> = { country: new Set(POPULAR_COUNTRY_CODES) };

/**
 * Selector de país con buscador y banderas (patrón combobox + listbox de WAI-ARIA 1.2).
 * - Se escribe para filtrar ("arg" → Argentina); flechas para moverse, Enter para elegir, Esc para cerrar.
 * - Con `multiple`, los elegidos se ven como chips (con su botón para quitarlos) y la lista queda abierta.
 * - El formulario recibe el código (o un campo por país, con `multiple`) en `name`.
 * - Con `kind="language"` elige un idioma, y con `kind="timezone"` una zona horaria: mismo buscador, sin banderas y con sus propios textos.
 */
export function CountryPicker({
  id,
  name,
  options,
  defaultValue,
  multiple = false,
  max,
  emptyLabel,
  disabled,
  onChange,
  kind = "country",
  ...aria
}: {
  id: string;
  name: string;
  options: Option[];
  defaultValue?: string | string[];
  multiple?: boolean;
  /** Con `multiple`: cuántos se pueden elegir como máximo (de ahí en adelante solo se pueden quitar). */
  max?: number;
  /** La opción "sin país" ("Cualquiera", "Sin especificar"); solo para un país. */
  emptyLabel?: string;
  disabled?: boolean;
  /** Después de elegir: recibe los códigos y el formulario (para enviarlo al toque, como en los filtros). */
  onChange?: (codes: string[], form: HTMLFormElement | null) => void;
  kind?: "country" | "language" | "timezone";
  "aria-invalid"?: true;
  "aria-describedby"?: string;
  "aria-required"?: true;
}) {
  const tCountry = useTranslations("CountryPicker");
  const tLanguage = useTranslations("LanguagePicker");
  const tTimezone = useTranslations("TimezonePicker");
  const t = kind === "language" ? tLanguage : kind === "timezone" ? tTimezone : tCountry;
  const flags = kind === "country";
  // Lo elegido va siempre en el orden de la lista (alfabético), no en el orden en que se eligió.
  const inListOrder = (codes: string[]) => {
    const rank = new Map(options.map((o, index) => [o.code, index]));
    return codes.filter((code) => rank.has(code)).sort((a, b) => rank.get(a)! - rank.get(b)!);
  };
  const [selected, setSelected] = useState<string[]>(() =>
    inListOrder(Array.isArray(defaultValue) ? defaultValue : defaultValue ? [defaultValue] : [])
  );
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrapper = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const changed = useRef(false);
  const listId = useId();

  const nameOf = (code: string) => options.find((o) => o.code === code)?.name ?? code;
  const single = !multiple ? selected[0] : undefined;
  const full = multiple && max !== undefined && selected.length >= max;
  const choices: (Option | null)[] = [
    ...(!multiple && emptyLabel && !query ? [null] : []),
    ...searchOptions(options, query, POPULAR_BY_KIND[kind]),
  ];

  const shown = open ? choices : [];

  useEffect(() => {
    if (!changed.current) return;
    changed.current = false;
    onChange?.(selected, input.current?.form ?? null);
  }, [selected, onChange]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) {
        setOpen(false);
        setQuery(null);
      }
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  useEffect(() => {
    if (open) list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const pick = (option: Option | null) => {
    // En el tope solo se pueden quitar: elegir otro no hace nada.
    if (multiple && option && full && !selected.includes(option.code)) return;
    changed.current = true;
    if (multiple && option) {
      setSelected((current) => inListOrder(current.includes(option.code) ? current.filter((c) => c !== option.code) : [...current, option.code]));
      setQuery(null);
      return;
    }
    setSelected(option ? [option.code] : []);
    setQuery(null);
    setOpen(false);
  };

  const remove = (code: string) => {
    changed.current = true;
    setSelected((current) => current.filter((c) => c !== code));
    input.current?.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      setActive((i) => Math.max(0, Math.min(choices.length - 1, i + (event.key === "ArrowDown" ? 1 : -1))));
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      if (choices[active] !== undefined) pick(choices[active]);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      setQuery(null);
    } else if (event.key === "Backspace" && multiple && !query && selected.length > 0) {
      remove(selected[selected.length - 1]);
    }
  };

  const display = query ?? (single ? nameOf(single) : "");
  useKeepOnReset(input, display);

  return (
    <div ref={wrapper} className="relative">
      {multiple && selected.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5" aria-label={t("selected")}>
          {selected.map((code) => (
            <li key={code} className="inline-flex items-center gap-1.5 rounded-full bg-secondary py-1 pr-1 pl-2.5 text-sm text-secondary-foreground">
              {flags && <Flag code={code} />}
              {nameOf(code)}
              <button
                type="button"
                onClick={() => remove(code)}
                disabled={disabled}
                aria-label={t("remove", { name: nameOf(code) })}
                className="inline-flex size-6 items-center justify-center rounded-full hover:bg-black/10"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="relative">
        {flags && single && query === null && <Flag code={single} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2" />}
        <input
          ref={input}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && choices[active] !== undefined ? `${listId}-${active}` : undefined}
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
          value={display}
          placeholder={multiple ? t("addPlaceholder") : kind === "timezone" ? t("placeholder") : (emptyLabel ?? t("placeholder"))}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={(event) => event.currentTarget.select()}
          onClick={() => setOpen(true)}
          onKeyDown={onKeyDown}
          onBlur={(event) => {
            if (!wrapper.current?.contains(event.relatedTarget as Node)) {
              setOpen(false);
              setQuery(null);
            }
          }}
          className={cn(
            "h-10 w-full min-w-0 rounded-lg border border-input bg-field py-2 pr-9 text-base placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive md:text-sm",
            flags && single && query === null ? "pl-10" : "pl-3"
          )}
          {...aria}
        />
        <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      </div>
      {full && (
        <p role="status" className="mt-1.5 text-sm text-muted-foreground">
          {t("maxReached", { max: max! })}
        </p>
      )}
      {selected.length === 0 && !multiple && <input type="hidden" name={name} value="" disabled={disabled} />}
      {selected.map((code) => (
        <input key={code} type="hidden" name={name} value={code} disabled={disabled} />
      ))}

      <ul
        ref={list}
        id={listId}
        role="listbox"
        aria-label={t("list")}
        aria-multiselectable={multiple || undefined}
        hidden={!open}
        className="absolute top-full right-0 left-0 z-50 mt-1 max-h-64 overflow-y-auto rounded-xl border border-border bg-card p-1 text-foreground shadow-soft-lg"
      >
        {open && choices.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">{t("noResults")}</li>}
        {/* Con la lista cerrada no se dibujan: son más de 200 opciones con su bandera, en cada página con filtros. */}
        {shown.map((option, index) => {
          const isSelected = option ? selected.includes(option.code) : selected.length === 0;
          return (
            <li
              key={option?.code ?? "none"}
              id={`${listId}-${index}`}
              data-index={index}
              role="option"
              aria-selected={isSelected}
              aria-disabled={(full && !isSelected) || undefined}
              // El foco queda en el campo: se elige con el mouse sin perderlo.
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => pick(option)}
              onPointerMove={() => setActive(index)}
              className={cn(
                "flex min-h-9 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm",
                index === active && "bg-muted",
                isSelected && "font-medium",
                full && !isSelected && "cursor-not-allowed opacity-50"
              )}
            >
              {flags && (option ? <Flag code={option.code} /> : <span className="w-5" aria-hidden="true" />)}
              <span className="flex-1">{option?.name ?? emptyLabel}</span>
              {isSelected && <Check className="size-4 text-primary" aria-hidden="true" />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
