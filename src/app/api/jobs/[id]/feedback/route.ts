import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const OPEN = ["received", "viewed", "in_review", "shortlisted", "interview"] as const;

/**
 * Lo que necesita el diálogo "Finalizar búsqueda" para armar la devolución: título, idioma, área,
 * requisitos y cuántas personas siguen en proceso. Solo para la empresa dueña de la oferta (RLS).
 */
export async function GET(_request: NextRequest, { params }: RouteContext<"/api/jobs/[id]/feedback">) {
  const headers = { "Cache-Control": "no-store" };
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "not_found" }, { status: 404, headers });
  const supabase = await createClient();
  const { data: company } = await supabase.rpc("my_company_id");
  if (!company) return NextResponse.json({ error: "not_found" }, { status: 404, headers });
  const [{ data: job }, { count }] = await Promise.all([
    supabase.from("jobs").select("title, language, area, job_requirements(name, years, position)").eq("id", id).eq("company_id", company).maybeSingle(),
    supabase.from("applications").select("id", { count: "exact", head: true }).eq("job_id", id).in("status", OPEN),
  ]);
  if (!job) return NextResponse.json({ error: "not_found" }, { status: 404, headers });
  return NextResponse.json(
    {
      job: {
        title: job.title,
        language: job.language === "en" ? "en" : "es",
        area: job.area,
        requirements: [...job.job_requirements].sort((a, b) => a.position - b.position).map(({ name, years }) => ({ name, years })),
      },
      open: count ?? 0,
    },
    { headers }
  );
}
