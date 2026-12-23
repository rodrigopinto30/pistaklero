import "server-only";
import { getPathname, redirect } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import type { GatedKind } from "./gated";
import { getCurrentRecruiter } from "./recruiter";
import { getCurrentProfile, getCurrentUser } from "./session";

type Href = Parameters<typeof getPathname>[0]["href"];

/**
 * Para páginas del panel: sin sesión → ingreso (y vuelve acá); sin rol → bienvenida;
 * candidata → inicio. Devuelve el reclutador con su empresa.
 */
export async function requireRecruiterPage(locale: AppLocale, href: Href) {
  if (!(await getCurrentUser())) {
    redirect({ href: { pathname: "/sign-in", query: { next: getPathname({ locale, href }) } }, locale });
  }
  const profile = await getCurrentProfile();
  if (!profile) redirect({ href: "/welcome", locale });
  const recruiter = await getCurrentRecruiter();
  if (!recruiter) redirect({ href: "/", locale });
  return recruiter!;
}

/**
 * Páginas de cualquier cuenta con perfil (por ejemplo, Mensajes). Sin sesión, al ingreso y de vuelta.
 * Con `gated`, el ingreso además explica qué se quería ver (empleos, empresas, publicaciones y perfiles: el detalle es solo con sesión).
 */
export async function requireProfilePage(locale: AppLocale, href: Href, gated?: GatedKind) {
  const user = await getCurrentUser();
  // Una dirección larguísima (nunca la de una página real) no viaja en `next`: el ingreso igual la rechazaría y la
  // respuesta se pasaría del tamaño que aceptan los navegadores y los servidores.
  const next = getPathname({ locale, href });
  if (!user) {
    redirect({ href: { pathname: "/sign-in", query: { ...(next.length <= 512 && { next }), ...(gated && { motivo: gated }) } }, locale });
  }
  const profile = await getCurrentProfile();
  // Con sesión pero sin el alta terminada: al completarla vuelve al detalle que quería ver (solo los detalles cerrados).
  if (!profile) redirect({ href: { pathname: "/welcome", ...(gated && next.length <= 512 && { query: { next } }) }, locale });
  return { user: user!, profile: profile! };
}
