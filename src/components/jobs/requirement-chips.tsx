import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

type Requirement = { name: string; years: number | null };

/**
 * Lo que pide la oferta, como fichas con un punto ("• Manual Testing · 2+ años"): para leer de un vistazo.
 * Con `max` (las tarjetas, que miden todas igual) van en un solo renglón: las primeras y "+N" con el resto.
 */
export function RequirementChips({ items, language, label, max }: { items: Requirement[]; language: string; label?: string; max?: number }) {
  const t = useTranslations("Jobs");
  const shown = max ? items.slice(0, max) : items;
  const rest = items.length - shown.length;
  const chip = max ? "flex min-w-0 gap-1.5 overflow-hidden px-2 py-0.5 text-xs" : "inline-flex gap-2 px-3 py-1 text-sm";
  return (
    // En la tarjeta, una grilla de un renglón: la ficha corta se queda con su ancho y la larga usa el resto.
    <ul className={cn(max ? "grid h-6 auto-cols-[minmax(0,auto)] grid-flow-col items-center justify-start gap-1.5" : "flex flex-wrap gap-2")} aria-label={label}>
      {shown.map((item, i) => (
        <li key={i} className={cn("items-center rounded-lg border border-border", chip)}>
          <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-violet" />
          {/* En la tarjeta se corta todo junto: primero está el nombre; los años, si entran. */}
          <span className={cn(max && "truncate")}>
            {/* Solo el nombre está en el idioma de la oferta; "2+ años", en el de la interfaz. */}
            <span lang={language}>{item.name}</span>
            {item.years && <span className="text-muted-foreground"> · {t("requirements.years_count", { years: item.years })}</span>}
          </span>
        </li>
      ))}
      {rest > 0 && (
        <li className={cn("items-center rounded-lg bg-secondary text-muted-foreground", chip)}>
          <span aria-hidden="true">+{rest}</span>
          <span className="sr-only">{t("requirements.more", { count: rest })}</span>
        </li>
      )}
    </ul>
  );
}
