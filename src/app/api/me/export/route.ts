import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

// "Descargar mis datos": todo lo de la cuenta en un JSON (derecho de acceso, Ley 25.326 / GDPR).
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const supabase = await createClient();
  const [{ data, error }, survey, feedback, storedCv, achievements, applicationCvs] = await Promise.all([
    supabase.rpc("export_my_data"),
    // Las respuestas del cuestionario (la política solo deja leer las propias).
    supabase.from("candidate_surveys").select("*").maybeSingle(),
    // La devolución de las empresas al descartar o al finalizar una búsqueda (lo que priorizaron).
    supabase
      .from("applications")
      .select("id, feedback_skills, feedback_criteria")
      .eq("candidate_id", user.id)
      .or("feedback_skills.neq.{},feedback_criteria.neq.{}"),
    // El CV guardado: nombre y fecha (el archivo se descarga desde "Mi CV").
    supabase.from("candidate_cvs").select("file_name, uploaded_at").eq("candidate_id", user.id).maybeSingle(),
    supabase.from("candidate_achievements").select("title, context, description, result, achieved_on, url, created_at").eq("candidate_id", user.id),
    // Los CV adjuntos a cada postulación (nombre y fecha; los archivos, desde "Mis postulaciones").
    supabase
      .from("application_cvs")
      .select("application_id, file_name, attached_at, applications!inner(candidate_id)")
      .eq("applications.candidate_id", user.id),
  ]);
  if (error) return NextResponse.json({ error: "unavailable" }, { status: 500 });
  const payload = {
    ...(data as Record<string, unknown>),
    survey: survey.data ?? null,
    applicationFeedback: feedback.data ?? [],
    storedCv: storedCv.data ?? null,
    achievements: achievements.data ?? [],
    applicationCvs: (applicationCvs.data ?? []).map(({ application_id, file_name, attached_at }) => ({ application_id, file_name, attached_at })),
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="pistaklero-mis-datos.json"`,
      // Datos personales: que no los guarde ninguna caché intermedia.
      "Cache-Control": "no-store",
    },
  });
}
