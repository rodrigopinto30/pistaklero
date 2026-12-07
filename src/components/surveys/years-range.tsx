"use client";

import { useTranslations } from "next-intl";
import { type Range, YEARS_MAX } from "@/lib/surveys/questions";
import { cn } from "@/lib/utils";

// Tailwind necesita ver las clases completas en el código: por eso están escritas abajo y no armadas.
const THUMB =
  "[&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:size-6 [&::-webkit-slider-thumb]:cursor-grab [&::-webkit-slider-thumb]:appearance-none " +
  "[&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-primary [&::-webkit-slider-thumb]:bg-card [&::-webkit-slider-thumb]:shadow-soft " +
  "[&:focus-visible::-webkit-slider-thumb]:outline-2 [&:focus-visible::-webkit-slider-thumb]:outline-offset-2 [&:focus-visible::-webkit-slider-thumb]:outline-ring " +
  "[&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:size-6 [&::-moz-range-thumb]:cursor-grab [&::-moz-range-thumb]:appearance-none " +
  "[&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-primary [&::-moz-range-thumb]:bg-card [&::-moz-range-thumb]:shadow-soft " +
  "[&:focus-visible::-moz-range-thumb]:outline-2 [&:focus-visible::-moz-range-thumb]:outline-offset-2 [&:focus-visible::-moz-range-thumb]:outline-ring";

/**
 * Rango de años con dos manijas (de 0 a "5 o más"). Son dos controles nativos ("Desde" y "Hasta"):
 * se mueven con el mouse, el dedo o las flechas del teclado, y el lector de pantalla dice "1 año".
 * Hasta que se mueve una manija no hay respuesta (así no queda elegido lo que venía marcado).
 */
export function YearsRange({
  id,
  value,
  onChange,
  invalid,
  describedBy,
}: {
  id: string;
  value: Range | undefined;
  onChange: (value: Range) => void;
  invalid?: boolean;
  describedBy?: string;
}) {
  const t = useTranslations("Surveys.range");
  const shown = value ?? { min: 0, max: YEARS_MAX };
  const years = (n: number) => (n >= YEARS_MAX ? t("yearsOrMore", { count: n }) : t("years", { count: n }));
  const percent = (n: number) => (n / YEARS_MAX) * 100;
  // Con las dos manijas juntas, arriba queda la que todavía se puede mover.
  const minOnTop = shown.min === shown.max && shown.min > 0;

  const input = (which: "min" | "max") => (
    <input
      id={`${id}-${which}`}
      type="range"
      min={0}
      max={YEARS_MAX}
      step={1}
      value={shown[which]}
      aria-label={t(which === "min" ? "from" : "to")}
      aria-valuetext={years(shown[which])}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      onChange={(event) => {
        const n = Number(event.target.value);
        onChange(which === "min" ? { min: Math.min(n, shown.max), max: shown.max } : { min: shown.min, max: Math.max(n, shown.min) });
      }}
      className={cn(
        "pointer-events-none absolute inset-0 h-10 w-full cursor-pointer appearance-none bg-transparent focus:outline-none",
        "[&::-webkit-slider-runnable-track]:bg-transparent [&::-moz-range-track]:bg-transparent",
        THUMB,
        which === "min" ? (minOnTop ? "z-20" : "z-10") : "z-10"
      )}
    />
  );

  return (
    <div className="flex flex-col gap-2">
      <p className={cn("text-sm font-medium", !value && "text-muted-foreground")} aria-hidden="true">
        {value ? (value.min === value.max ? t("exactly", { years: years(value.min) }) : t("between", { from: value.min, to: years(value.max) })) : t("untouched")}
      </p>
      {/* Las manijas van 12 px adentro de cada borde: la barra y los números se alinean con su centro. */}
      <div className="relative h-10 px-3">
        <div className="absolute inset-x-3 top-1/2 h-2 -translate-y-1/2 rounded-full bg-muted" />
        <div
          className={cn("absolute top-1/2 h-2 -translate-y-1/2 rounded-full", value ? "bg-primary" : "bg-primary/30")}
          style={{ left: `calc(12px + (100% - 24px) * ${percent(shown.min) / 100})`, right: `calc(12px + (100% - 24px) * ${1 - percent(shown.max) / 100})` }}
        />
        <div className="absolute inset-0">
          {input("min")}
          {input("max")}
        </div>
      </div>
      <div aria-hidden="true" className="flex justify-between px-1.5 text-xs text-muted-foreground tabular-nums">
        {Array.from({ length: YEARS_MAX + 1 }, (_, n) => (
          <span key={n} className="w-6 text-center">
            {n === YEARS_MAX ? `${n}+` : n}
          </span>
        ))}
      </div>
    </div>
  );
}
