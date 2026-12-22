import { type NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { isSameOrigin } from "@/lib/security/same-origin";
import { createClient } from "@/lib/supabase/server";

/**
 * Marca como leídas las notificaciones de esta cuenta (la sección de notificaciones la llama sola, al abrirse). Es una
 * ruta y no una Server Action: una llamada en segundo plano que sale justo antes de hacer clic en un aviso iba a la URL
 * de la página nueva, que no conoce esa acción; daba «An unexpected response…» y a veces dejaba la página en «Cargando…».
 * Las reglas de la base (RLS) ya limitan el cambio a las notificaciones propias.
 */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return new NextResponse(null, { status: 403 });
  if (!(await getCurrentUser())) return new NextResponse(null, { status: 401 });
  const supabase = await createClient();
  const { error } = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  return new NextResponse(null, { status: error ? 400 : 204, headers: { "Cache-Control": "no-store" } });
}
