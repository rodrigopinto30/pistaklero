import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getPublicEnv } from "@/lib/env";
import { isBot, viewKey } from "@/lib/jobs/views";
import { createAdminClient } from "@/lib/supabase/admin";

/*
 * "Postularme en el sitio original" de una oferta importada: cuenta el clic y redirige.
 * La URL de destino sale de la base (la cargó el admin, siempre https), nunca de la query string:
 * así esta ruta no sirve como redirección abierta.
 * El clic lo registra el servidor, una vez por persona (o IP) por día: llamarla en un bucle no suma.
 */
export async function GET(request: NextRequest, { params }: RouteContext<"/api/jobs/[id]/apply">) {
  const { id } = await params;
  const home = new URL("/", getPublicEnv().NEXT_PUBLIC_SITE_URL);
  if (!z.uuid().safeParse(id).success) return NextResponse.redirect(home, 303);

  // Postularse (también en el sitio original) es solo con sesión: sin ella no hay clic ni salida.
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(home, 303);
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip")?.trim() || null;
  // Los robots (buscadores, vistas previas de links) siguen el link pero no cuentan como clic.
  const visitor = isBot(request.headers.get("user-agent")) ? "bot" : viewKey({ jobId: id, userId: user.id, ip, purpose: "job-clicks" });
  const { data: destination } = await createAdminClient().rpc("register_external_click", { p_job_id: id, p_visitor: visitor ?? undefined, p_user_id: user.id });
  if (!destination || !destination.startsWith("https://")) return NextResponse.redirect(home, 303);

  return NextResponse.redirect(destination, 303);
}
