import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

type Requirement = { name: string; years: number | null };

/** Lo que pide la oferta, como fichas con un punto ("• Manual Testing · 2+ años"): para leer de un vistazo. */
export function RequirementChips({ items, language, label, compact }: { items: Requirement[]; language: string; label?: string; compact?: boolean }) {
  const t = useTranslations("Jobs");
  return (
    <ul className={cn("flex flex-wrap", compact ? "gap-1.5" : "gap-2")} aria-label={label}>
      {items.map((item, i) => (
        <li key={i} className={cn("inline-flex items-center rounded-lg border border-border", compact ? "gap-1.5 px-2 py-0.5 text-xs" : "gap-2 px-3 py-1 text-sm")}>
          <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-violet" />
          <span>
            {/* Solo el nombre está en el idioma de la oferta; "2+ años", en el de la interfaz. */}
            <span lang={language}>{item.name}</span>
            {item.years && <span className="text-muted-foreground"> · {t("requirements.years_count", { years: item.years })}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
