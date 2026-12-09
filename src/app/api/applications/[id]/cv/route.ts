import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { parseLocale } from "@/i18n/locale";
import { harvardCv } from "@/lib/cv/harvard.server";
import { storedCvLink } from "@/lib/cv/stored.server";
import { createClient } from "@/lib/supabase/server";

/**
 * El CV de quien se postuló, para la empresa de la oferta: el que guardó la persona (siempre el actual,
 * por un enlace firmado de un minuto) o, si no guardó ninguno, el CV Harvard armado desde su perfil
 * (sin su email). Las reglas de la base deciden: la postulación tiene que ser a una oferta de la
 * empresa de quien pide y no estar retirada.
 */
export async function GET(request: NextRequest, { params }: RouteContext<"/api/applications/[id]/cv">) {
  const headers = { "Cache-Control": "no-store" };
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "not_found" }, { status: 404, headers });
  const supabase = await createClient();
  const { data: application } = await supabase.from("applications").select("candidate_id, status").eq("id", id).maybeSingle();
  if (!application || application.status === "withdrawn") return NextResponse.json({ error: "not_found" }, { status: 404, headers });
  const { data: allowed } = await supabase.rpc("can_download_cv", { p_candidate_id: application.candidate_id });
  if (!allowed) return NextResponse.json({ error: "not_found" }, { status: 404, headers });

  const link = await storedCvLink(supabase, application.candidate_id);
  if (link) return NextResponse.redirect(link, { status: 303, headers });

  const cv = await harvardCv(supabase, application.candidate_id, parseLocale(request.nextUrl.searchParams.get("lang")), null);
  if (!cv) return NextResponse.json({ error: "not_found" }, { status: 404, headers });
  return new NextResponse(Buffer.from(cv.pdf), {
    headers: { ...headers, "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="cv-${cv.slug}.pdf"` },
  });
}
