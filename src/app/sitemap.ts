import type { MetadataRoute } from "next";
import { getPublicEnv } from "@/lib/env";
import { getPathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

type Href = Parameters<typeof getPathname>[0]["href"];

/** Cada página aparece una vez por idioma, con sus versiones alternativas (hreflang). */
function entry(base: string, href: Href, lastModified?: string): MetadataRoute.Sitemap {
  const languages = Object.fromEntries(routing.locales.map((locale) => [locale, `${base}${getPathname({ locale, href })}`]));
  return routing.locales.map((locale) => ({
    url: languages[locale]!,
    lastModified,
    alternates: { languages },
  }));
}

export default function sitemap(): MetadataRoute.Sitemap {
  const base = getPublicEnv().NEXT_PUBLIC_SITE_URL;

  // Los detalles (empleos, empresas, publicaciones y perfiles) son solo con sesión: no van al mapa del sitio (un
  // buscador solo vería el ingreso). Quedan las listas y las páginas fijas.
  return [
    ...entry(base, "/"),
    ...entry(base, "/legal/terms"),
    ...entry(base, "/legal/privacy"),
    ...entry(base, "/accessibility"),
    ...entry(base, "/companies"),
    ...entry(base, "/posts"),
  ];
}
