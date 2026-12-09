import { NextResponse } from "next/server";
import { getCurrentProfile, getCurrentUser } from "@/lib/auth/session";
import { harvardCv } from "@/lib/cv/harvard.server";
import { createClient } from "@/lib/supabase/server";
import { parseLocale } from "@/i18n/locale";

/**
 * El CV de la candidata en formato Harvard (PDF). Solo para su propia cuenta.
 * ?view=1 lo abre en el navegador (vista previa); si no, se descarga.
 */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const profile = await getCurrentProfile();
  if (profile?.role !== "candidate") return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const params = new URL(request.url).searchParams;
  const locale = parseLocale(params.get("lang") ?? profile.locale);
  const inline = params.get("view") === "1";
  const supabase = await createClient();
  const cv = await harvardCv(supabase, user.id, locale, user.email ?? null);
  if (!cv) return NextResponse.json({ error: "not_found" }, { status: 404 });

  return new NextResponse(Buffer.from(cv.pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="cv-harvard-${cv.slug}.pdf"`,
      // Datos personales: que no los guarde ninguna caché intermedia.
      "Cache-Control": "no-store",
    },
  });
}
