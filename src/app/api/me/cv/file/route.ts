import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { storedCvLink } from "@/lib/cv/stored.server";
import { createClient } from "@/lib/supabase/server";

/** El CV que guardó la propia persona: redirige a un enlace firmado que dura un minuto. */
export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers });
  const link = await storedCvLink(await createClient(), user.id);
  if (!link) return NextResponse.json({ error: "not_found" }, { status: 404, headers });
  return NextResponse.redirect(link, { status: 303, headers });
}
