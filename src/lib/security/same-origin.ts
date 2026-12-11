import type { NextRequest } from "next/server";
import { getPublicEnv } from "@/lib/env";

/**
 * ¿El pedido viene de una página de este mismo sitio? Para las rutas que escriben algo con la
 * sesión de la persona (OWASP: CSRF). Los navegadores mandan Sec-Fetch-Site; si falta, se compara
 * el Origin con el del sitio. Las cookies de sesión además son SameSite=Lax.
 */
export function isSameOrigin(request: NextRequest) {
  const site = request.headers.get("sec-fetch-site");
  if (site !== null) return site === "same-origin";
  // El origen con el que se lo llamó (sirve también en las URLs de vista previa de Vercel) o el
  // configurado del sitio (en desarrollo, Next cree estar en localhost aunque lo llamen por 127.0.0.1).
  const origin = request.headers.get("origin");
  return origin !== null && (origin === request.nextUrl.origin || origin === new URL(getPublicEnv().NEXT_PUBLIC_SITE_URL).origin);
}
