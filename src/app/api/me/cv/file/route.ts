import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { storedCvFile } from "@/lib/cv/stored.server";
import { createClient } from "@/lib/supabase/server";

/** "Mi CV", el que guardó la propia persona, para verlo en el navegador. */
export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers });
  const file = await storedCvFile(await createClient(), user.id);
  return file ?? NextResponse.json({ error: "not_found" }, { status: 404, headers });
}
