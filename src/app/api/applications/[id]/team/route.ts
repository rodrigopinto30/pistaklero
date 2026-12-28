import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

/**
 * Las notas y calificaciones que el equipo escribió sobre una postulación, con quién y cuándo. La base decide si quien pide
 * es del equipo de la empresa dueña de la oferta (y si la postulación sigue visible: no retirada, sin bloqueo); si no,
 * contesta lo mismo que si no existiera, así no se revela por qué. Nada se guarda en caché: son datos de personas.
 */
export async function GET(_request: NextRequest, { params }: RouteContext<"/api/applications/[id]/team">) {
  const headers = { "Cache-Control": "no-store" };
  const { id } = await params;
  const notFound = () => NextResponse.json({ error: "not_found" }, { status: 404, headers });
  if (!z.uuid().safeParse(id).success) return notFound();

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("applicant_team_feedback", { p_application_id: id });
  // Sin permiso (también sin sesión) o inexistente: lo mismo. Una falla del servidor se dice como falla, para que la pantalla ofrezca reintentar.
  if (error) {
    return error.message === "not_found" || error.code === "42501" ? notFound() : NextResponse.json({ error: "unavailable" }, { status: 500, headers });
  }
  if (!data) return notFound();
  return NextResponse.json(data, { headers });
}
