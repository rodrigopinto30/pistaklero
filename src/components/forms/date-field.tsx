"use client";

import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useKeepOnReset } from "./use-keep-on-reset";

type Parts = { year: number; month: number; day: number };

/** El orden de día y mes según el idioma: 30/09/2025 en español, 09/30/2025 en inglés. */
const dayFirst = (locale: string) => locale !== "en";

function isoOf({ year, month, day }: Parts) {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function partsOfIso(iso: string): Parts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return match ? valid({ year: +match[1], month: +match[2], day: +match[3] }) : null;
}

function valid(parts: Parts): Parts | null {
  const { year, month, day } = parts;
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1) return null;
  return day <= new Date(Date.UTC(year, month, 0)).getUTCDate() ? parts : null;
}

/** "30/09/2025" (o "09/30/2025" en inglés) → la fecha; null si no es una fecha completa y válida. */
export function parseTyped(text: string, locale: string): Parts | null {
  const match = /^\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\s*$/.exec(text);
  if (!match) return null;
  const [a, b] = [+match[1], +match[2]];
  return valid(dayFirst(locale) ? { day: a, month: b, year: +match[3] } : { month: a, day: b, year: +match[3] });
}

export function formatTyped(parts: Parts, locale: string) {
  const dd = String(parts.day).padStart(2, "0");
  const mm = String(parts.month).padStart(2, "0");
  return dayFirst(locale) ? `${dd}/${mm}/${parts.year}` : `${mm}/${dd}/${parts.year}`;
}

/**
 * Agrega las barras mientras se escribe de corrido ("300" → "30/0", "30/092" → "30/09/2") o al pegar
 * solo números ("30092025" → "30/09/2025"). Lo que ya tiene barras escritas a mano ("1/2/2024") queda igual.
 */
export function withSlashes(text: string) {
  if (/^\d{5,8}$/.test(text)) return `${text.slice(0, 2)}/${text.slice(2, 4)}/${text.slice(4)}`;
  return text.replace(/^(\d{2})(\d)$/, "$1/$2").replace(/^(\d{1,2}\/\d{2})(\d)$/, "$1/$2");
}

/**
 * Fecha que se escribe a mano (dd/mm/aaaa, o mm/dd/yyyy en inglés) o se elige en un calendario con
 * selector de mes y de año. El formulario recibe la fecha en formato ISO (AAAA-MM-DD) en `name`; si lo
 * escrito no es una fecha válida, recibe el texto tal cual y el servidor lo marca como error.
 * - Deshabilitado, se ve en gris y no envía nada (por ejemplo, "Fin" cuando sigue en curso).
 * - Con `min` (ISO), el calendario no deja elegir días anteriores (lo escrito a mano lo valida el servidor).
 * - Con `clearable`, el calendario ofrece "Quitar fecha" (para las fechas opcionales).
 * - El calendario es un diálogo no modal: Esc o "Cerrar" lo cierran y el foco vuelve al botón.
 */
export function DateField({
  id,
  name,
  defaultValue = "",
  disabled,
  min,
  clearable,
  ...aria
}: {
  id: string;
  name: string;
  defaultValue?: string;
  disabled?: boolean;
  min?: string;
  clearable?: boolean;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
  "aria-required"?: true;
}) {
  const locale = useLocale();
  const t = useTranslations("DateField");
  const initial = partsOfIso(defaultValue);
  const [text, setText] = useState(initial ? formatTyped(initial, locale) : defaultValue);
  const [open, setOpen] = useState(false);
  const parsed = parseTyped(text, locale);
  const today = new Date();
  const [view, setView] = useState({ year: (initial ?? parsed)?.year ?? today.getFullYear(), month: (initial ?? parsed)?.month ?? today.getMonth() + 1 });
  const wrapper = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const dialogId = useId();
  useKeepOnReset(input, text);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  const close = (focus: "toggle" | "input" = "toggle") => {
    setOpen(false);
    (focus === "toggle" ? toggle : input).current?.focus();
  };

  const choose = (day: number) => {
    setText(formatTyped({ ...view, day }, locale));
    close("input");
  };

  const monthName = (month: number) => new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(Date.UTC(2024, month - 1, 1));
  const weekStart = dayFirst(locale) ? 1 : 0; // lunes en español, domingo en inglés
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(locale, { weekday: "narrow", timeZone: "UTC" }).format(Date.UTC(2024, 0, 7 + weekStart + i))
  );
  const weekdayNames = Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(Date.UTC(2024, 0, 7 + weekStart + i))
  );
  const daysInMonth = new Date(Date.UTC(view.year, view.month, 0)).getUTCDate();
  const offset = (new Date(Date.UTC(view.year, view.month - 1, 1)).getUTCDay() - weekStart + 7) % 7;
  const from = min ? partsOfIso(min) : null;
  // Con mínimo, los años arrancan ahí (y van en orden, del más cercano al más lejano).
  const years = from
    ? Array.from({ length: Math.max(11, view.year - from.year + 1) }, (_, i) => from.year + i)
    : Array.from({ length: today.getFullYear() + 10 - 1950 + 1 }, (_, i) => today.getFullYear() + 10 - i);
  const atFirstMonth = from ? view.year * 12 + view.month <= from.year * 12 + from.month : false;
  const beforeMin = (year: number, month: number) => (from ? year * 12 + month < from.year * 12 + from.month : false);
  const shift = (delta: number) =>
    setView(({ year, month }) => {
      const index = year * 12 + (month - 1) + delta;
      return { year: Math.floor(index / 12), month: (index % 12) + 1 };
    });
  const fullDate = (day: number) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "full", timeZone: "UTC" }).format(Date.UTC(view.year, view.month - 1, day));

  return (
    <div ref={wrapper} className="relative flex gap-2">
      <Input
        ref={input}
        id={id}
        value={text}
        onChange={(event) => {
          const deleting = (event.nativeEvent as InputEvent).inputType?.startsWith("delete");
          setText(deleting ? event.target.value : withSlashes(event.target.value));
        }}
        onBlur={() => {
          if (parsed) setText(formatTyped(parsed, locale));
        }}
        disabled={disabled}
        inputMode="numeric"
        autoComplete="off"
        placeholder={t("placeholder")}
        maxLength={10}
        {...aria}
      />
      {/* Lo que recibe el formulario: la fecha en ISO, o lo escrito si no es válida (el servidor lo marca). */}
      <input type="hidden" name={name} value={parsed ? isoOf(parsed) : text} disabled={disabled} />
      <button
        ref={toggle}
        type="button"
        disabled={disabled}
        aria-label={t("open")}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? dialogId : undefined}
        onClick={() => {
          // Abre en el mes de la fecha elegida; si quedó antes del mínimo (una oferta vencida), en el del mínimo.
          const shown = parsed && !(min && isoOf(parsed) < min) ? parsed : (from ?? parsed);
          if (!open && shown) setView({ year: shown.year, month: shown.month });
          setOpen(!open);
        }}
        className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-input bg-field text-muted-foreground hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
      >
        <CalendarDays className="size-4" aria-hidden="true" />
      </button>

      {open && (
        <div
          id={dialogId}
          role="dialog"
          aria-label={t("dialog")}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              // Dentro de un diálogo modal (el asistente), Esc cierra solo el calendario, no el diálogo.
              event.preventDefault();
              event.stopPropagation();
              close();
            }
          }}
          className="absolute top-full right-0 z-50 mt-2 w-72 rounded-2xl border border-border bg-card p-3 text-foreground shadow-soft-lg"
        >
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => shift(-1)} disabled={atFirstMonth} aria-label={t("previousMonth")} className="inline-flex size-9 items-center justify-center rounded-lg hover:bg-muted disabled:opacity-40">
              <ChevronLeft className="size-4" aria-hidden="true" />
            </button>
            <select
              aria-label={t("month")}
              value={view.month}
              onChange={(event) => setView((v) => ({ ...v, month: +event.target.value }))}
              className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-field px-2 text-sm capitalize"
            >
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i} value={i + 1} disabled={beforeMin(view.year, i + 1)}>
                  {monthName(i + 1)}
                </option>
              ))}
            </select>
            <select
              aria-label={t("year")}
              value={view.year}
              onChange={(event) => {
                const year = +event.target.value;
                // Al volver al año del mínimo, el mes no puede quedar antes (saldría todo apagado).
                setView((v) => ({ year, month: from && beforeMin(year, v.month) ? from.month : v.month }));
              }}
              className="h-9 rounded-lg border border-input bg-field px-2 text-sm"
              autoFocus
            >
              {years.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
            <button type="button" onClick={() => shift(1)} aria-label={t("nextMonth")} className="inline-flex size-9 items-center justify-center rounded-lg hover:bg-muted">
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-3 grid grid-cols-7 gap-0.5 text-center text-xs text-muted-foreground" aria-hidden="true">
            {weekdays.map((day, i) => (
              <abbr key={i} title={weekdayNames[i]} className="py-1 no-underline">
                {day}
              </abbr>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-0.5">
            {Array.from({ length: offset }, (_, i) => (
              <span key={`blank-${i}`} />
            ))}
            {Array.from({ length: daysInMonth }, (_, i) => {
              const day = i + 1;
              const selected = parsed?.year === view.year && parsed.month === view.month && parsed.day === day;
              const isToday = today.getFullYear() === view.year && today.getMonth() + 1 === view.month && today.getDate() === day;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => choose(day)}
                  disabled={min ? isoOf({ ...view, day }) < min : false}
                  aria-label={fullDate(day)}
                  aria-pressed={selected}
                  className={cn(
                    "inline-flex h-9 items-center justify-center rounded-lg text-sm tabular-nums hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent",
                    isToday && "font-semibold text-primary",
                    selected && "bg-primary text-primary-foreground hover:bg-primary/90"
                  )}
                >
                  {day}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex justify-end gap-1">
            {clearable && text && (
              <button
                type="button"
                onClick={() => {
                  setText("");
                  close("input");
                }}
                className="mr-auto rounded-lg px-3 py-1.5 text-sm font-medium text-violet hover:bg-muted"
              >
                {t("clear")}
              </button>
            )}
            <button type="button" onClick={() => close()} className="rounded-lg px-3 py-1.5 text-sm font-medium hover:bg-muted">
              {t("close")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
