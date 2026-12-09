"use server";

import { refresh } from "next/cache";
import { getCurrentProfile } from "@/lib/auth/session";
import { deleteStoredCv, storeCv } from "@/lib/cv/stored.server";
import { flash } from "@/lib/flash.server";
import { createClient } from "@/lib/supabase/server";

async function requireCandidate() {
  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "candidate" || profile.suspended_at) return null;
  return { supabase: await createClient(), userId: profile.id };
}

export type UploadCvState =
  | { status: "idle" }
  | { status: "saved"; attempt: number }
  | { status: "error"; attempt: number; code: "no_file" | "not_pdf" | "too_large" | "too_many_pages" | "failed" };

/** Guarda (o reemplaza) el CV en PDF que descargan las empresas donde la persona se postula. */
export async function uploadMyCv(_prev: UploadCvState, formData: FormData): Promise<UploadCvState> {
  const attempt = Date.now();
  const auth = await requireCandidate();
  if (!auth) return { status: "error", attempt, code: "failed" };
  const file = formData.get("cv");
  if (!(file instanceof File) || file.size === 0) return { status: "error", attempt, code: "no_file" };
  const result = await storeCv(auth.supabase, auth.userId, file);
  if (result !== "ok") return { status: "error", attempt, code: result };
  await flash("saved");
  refresh();
  return { status: "saved", attempt };
}

/** Borra el CV guardado: desde ahí, las empresas descargan el CV armado con el perfil. */
export async function removeMyCv() {
  const auth = await requireCandidate();
  if (!auth) return;
  await deleteStoredCv(auth.supabase, auth.userId);
  await flash("removed");
  refresh();
}
