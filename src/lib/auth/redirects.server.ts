import "server-only";
import { NextResponse } from "next/server";
import type { createClient } from "@/lib/supabase/server";
import { getPublicEnv } from "@/lib/env";
import { getPathname } from "@/i18n/navigation";
import { localeFromPath } from "@/i18n/locale";
import { attemptOf, withoutAttempt } from "@/lib/pending/attempt";
import { discardStalePendingAction, runPendingAction } from "@/lib/pending/run";

/** Redirección absoluta dentro del sitio (los Route Handlers necesitan URLs completas). */
export function redirectTo(path: string) {
  return NextResponse.redirect(new URL(path, getPublicEnv().NEXT_PUBLIC_SITE_URL), 303);
}

/**
 * Adónde ir después de ingresar: a `next`, o a la bienvenida si la cuenta todavía no eligió su rol.
 * Lo usan los Route Handlers (OAuth, links) y las Server Actions (contraseña, código).
 */
export async function destinationAfterSignIn(supabase: Awaited<ReturnType<typeof createClient>>, requested: string) {
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return withoutAttempt(requested);

  // Una acción pendiente de otro intento de ingreso (el "me gusta" que dejó de lado) se descarta: solo vale la de este.
  await discardStalePendingAction(attemptOf(requested));
  // El identificador del intento sirve solo para reconocerlo: no se muestra ni forma parte de adónde se va.
  const next = withoutAttempt(requested);

  // Aceptar una invitación también crea el perfil: no hace falta pasar por la bienvenida.
  if (next.startsWith("/api/team/accept?")) return next;
  const { data: profile } = await supabase.from("profiles").select("id").eq("id", userId).maybeSingle();
  // Si tocó "me gusta" o "guardar" sin sesión (y está ingresando por ese mismo intento), se completa ahora y vuelve a esa página.
  if (profile) return (await runPendingAction(supabase)) ?? next;

  const welcome = getPathname({ locale: localeFromPath(next), href: "/welcome" });
  // Desde el registro, `next` ya es la bienvenida con el rol elegido (?role=…): se conserva.
  if (new URL(next, "http://placeholder.invalid").pathname === welcome) return next;
  // Si venía a ver una página (un perfil, un empleo…), la bienvenida la recuerda y vuelve ahí al terminar el alta.
  // El inicio no cuenta (es el destino por defecto) y una ruta /api/ nunca se dispara desde acá.
  const home = getPathname({ locale: localeFromPath(next), href: "/" });
  if (next !== home && !next.startsWith("/api/")) return `${welcome}?${new URLSearchParams({ next })}`;
  return welcome;
}

export async function afterSignIn(supabase: Awaited<ReturnType<typeof createClient>>, next: string) {
  return redirectTo(await destinationAfterSignIn(supabase, next));
}

/** Vuelve a la página de ingreso, en el idioma de `next`, mostrando el error. */
export function redirectToSignInWithError(next: string, error: "callback" | "link_expired") {
  const locale = localeFromPath(next);
  const signIn = getPathname({ locale, href: "/sign-in" });
  return redirectTo(`${signIn}?${new URLSearchParams({ error, next })}`);
}
