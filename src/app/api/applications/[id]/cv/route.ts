import { NextResponse } from "next/server";
import { z } from "zod";
import { applicationCvFile } from "@/lib/cv/stored.server";
import { createClient } from "@/lib/supabase/server";

/**
 * El CV que la persona adjuntó a esta postulación, para la empresa de la oferta o para quien se postuló.
 * Nunca se arma uno con el perfil: sin CV adjunto, no hay nada. Las reglas de la base deciden quién lo
 * ve (no una empresa ajena, ni si la persona retiró la postulación o bloqueó a la empresa).
 */
export async function GET(_request: Request, { params }: RouteContext<"/api/applications/[id]/cv">) {
  const { id } = await params;
  const file = z.uuid().safeParse(id).success ? await applicationCvFile(await createClient(), id) : null;
  return file ?? NextResponse.json({ error: "not_found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
}
