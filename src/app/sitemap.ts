import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { getPublicEnv } from "@/lib/env";
import { createPublicClient } from "@/lib/supabase/public";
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

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Los perfiles públicos cambian todo el tiempo: se arma en cada pedido. Con el tope de 5000,
  // primero lo más reciente (lo que más necesita que los buscadores lo encuentren).
  await connection();
  const base = getPublicEnv().NEXT_PUBLIC_SITE_URL;
  const supabase = createPublicClient();

  // Los detalles de empleos, empresas y publicaciones son solo con sesión: no van al mapa del sitio (un buscador solo
  // vería el ingreso). Quedan las listas y los perfiles que cada persona eligió mostrar.
  // RLS devuelve solo los perfiles públicos a un visitante anónimo.
  const { data: profiles } = await supabase.from("candidates").select("slug, updated_at").eq("visibility", "public").order("updated_at", { ascending: false }).limit(5000);

  return [
    ...entry(base, "/"),
    ...entry(base, "/legal/terms"),
    ...entry(base, "/legal/privacy"),
    ...entry(base, "/accessibility"),
    ...entry(base, "/companies"),
    ...entry(base, "/posts"),
    ...(profiles ?? []).flatMap((p) => entry(base, { pathname: "/p/[slug]", params: { slug: p.slug } }, p.updated_at)),
  ];
}
