import "server-only";
import { randomBytes } from "node:crypto";
import { checkCvFile, type CvFileCheck } from "@/lib/cv-import/file";
import { cvFileName } from "./file-name";
import { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Bucket privado con el CV que guarda cada persona (las empresas donde se postuló lo descargan). */
export const CV_BUCKET = "cvs";
/** Cuánto dura el enlace firmado para descargarlo: lo justo para que el navegador lo pida. */
export const CV_LINK_SECONDS = 60;

/**
 * Guarda el CV (PDF revisado por su contenido, hasta 5 MB) como el CV de la persona y borra el anterior.
 * Lo sube el servidor; la base lo asigna solo dentro de la carpeta propia.
 */
export async function storeCv(supabase: Supabase, userId: string, file: File): Promise<"ok" | "failed" | Exclude<CvFileCheck, "ok">> {
  const check = await checkCvFile(file);
  if (check !== "ok") return check;
  const { data: previous } = await supabase.from("candidate_cvs").select("path").eq("candidate_id", userId).maybeSingle();
  const path = `${userId}/${randomBytes(16).toString("hex")}.pdf`;
  const admin = createAdminClient();
  const upload = await admin.storage
    .from(CV_BUCKET)
    .upload(path, Buffer.from(await file.arrayBuffer()), { contentType: "application/pdf", cacheControl: "0", upsert: false });
  if (upload.error) {
    console.error("No se pudo guardar el CV", { message: upload.error.message });
    return "failed";
  }
  const { error } = await supabase.rpc("set_my_cv", { p_path: path, p_file_name: cvFileName(file.name) });
  if (error) {
    await admin.storage.from(CV_BUCKET).remove([path]);
    return "failed";
  }
  if (previous?.path) await admin.storage.from(CV_BUCKET).remove([previous.path]);
  return "ok";
}

/** Borra el CV guardado (la fila y el archivo). */
export async function deleteStoredCv(supabase: Supabase, userId: string) {
  const { data: previous } = await supabase.from("candidate_cvs").select("path").eq("candidate_id", userId).maybeSingle();
  if (!previous) return;
  const { error } = await supabase.rpc("set_my_cv", { p_path: "", p_file_name: "" });
  if (!error) await createAdminClient().storage.from(CV_BUCKET).remove([previous.path]);
}

/**
 * Enlace firmado (un minuto) para descargar el CV guardado de una persona, pedido con el cliente de
 * quien descarga: la política del bucket decide (la propia persona o una empresa donde se postuló).
 */
export async function storedCvLink(supabase: Supabase, candidateId: string): Promise<string | null> {
  const { data: cv } = await supabase.from("candidate_cvs").select("path, file_name").eq("candidate_id", candidateId).maybeSingle();
  if (!cv) return null;
  const { data } = await supabase.storage.from(CV_BUCKET).createSignedUrl(cv.path, CV_LINK_SECONDS, { download: cv.file_name });
  return data?.signedUrl ?? null;
}
