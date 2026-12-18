"use client";

import { Languages } from "lucide-react";
import { useParams } from "next/navigation";
import { useLocale } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { Link, usePathname } from "@/i18n/navigation";
import { type AppLocale, routing } from "@/i18n/routing";

// Cada idioma se nombra en su propio idioma (recomendación de i18n del W3C).
const LOCALE_LABELS: Record<AppLocale, { short: string; name: string }> = {
  es: { short: "ESP", name: "Español" },
  en: { short: "ENG", name: "English" },
};

/*
 * Un solo botón que lleva al otro idioma, en la misma página.
 * El nombre accesible empieza con el texto visible (WCAG 2.5.3) y suma el nombre completo:
 * un lector de pantalla anuncia "ENG – English", en inglés por el atributo lang.
 * Con `compact` (cuando el encabezado suma la calculadora) en pantallas muy angostas queda solo el ícono.
 */
export function LocaleSwitcher({ compact = false }: { compact?: boolean }) {
  const currentLocale = useLocale();
  const pathname = usePathname();
  const params = useParams();

  const targetLocale =
    routing.locales.find((locale) => locale !== currentLocale) ??
    routing.defaultLocale;
  const { short, name } = LOCALE_LABELS[targetLocale];

  return (
    <Link
      // @ts-expect-error -- pathname y params vienen de la ruta actual, así que siempre coinciden.
      href={{ pathname, params }}
      locale={targetLocale}
      lang={targetLocale}
      hrefLang={targetLocale}
      aria-label={`${short} – ${name}`}
      className={buttonVariants({ variant: "outline", className: compact ? "max-[380px]:px-0 max-[380px]:size-10" : undefined })}
    >
      <Languages aria-hidden="true" />
      {/* El nombre accesible no cambia aunque el texto quede oculto. */}
      <span className={compact ? "max-[380px]:sr-only" : undefined}>{short}</span>
    </Link>
  );
}
