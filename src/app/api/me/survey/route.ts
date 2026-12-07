import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

/**
 * Si hay que abrir el cuestionario ahora: "show", "wait" (todavía no terminó el alta: se vuelve a
 * preguntar al navegar) u "off". Lo consulta el aviso del layout.
 */
export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  if (!(await getCurrentUser())) return NextResponse.json({ status: "off" }, { headers });
  const supabase = await createClient();
  const { data } = await supabase.rpc("my_survey_status");
  return NextResponse.json({ status: data ?? "off" }, { headers });
}
