import "server-only";
import { randomBytes } from "node:crypto";
import { checkCvFile, type CvFileCheck } from "@/lib/cv-import/file";
import { contentDisposition, cvFileName } from "./file-name";
import { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Bucket privado con "Mi CV" de cada persona y las copias que adjunta a cada postulación. */
export const CV_BUCKET = "cvs";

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
 * El archivo de un CV, leído con el cliente de quien lo pide: la política del bucket decide si puede.
 * Se sirve desde nuestra ruta (y no con un enlace firmado) para mandar el nombre con acentos bien escrito.
 */
async function cvResponse(supabase: Supabase, cv: { path: string; file_name: string } | null, type: "inline" | "attachment") {
  if (!cv) return null;
  const { data, error } = await supabase.storage.from(CV_BUCKET).download(cv.path);
  if (error || !data) return null;
  return new Response(data, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": contentDisposition(type, cv.file_name),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/** "Mi CV", para verlo en el navegador; solo la propia persona puede pedirlo. */
export async function storedCvFile(supabase: Supabase, candidateId: string) {
  const { data: cv } = await supabase.from("candidate_cvs").select("path, file_name").eq("candidate_id", candidateId).maybeSingle();
  return cvResponse(supabase, cv, "inline");
}

export type ApplicationCvChoice = "stored" | "upload" | "none";
export type ApplicationCv = { path: string; fileName: string };

/**
 * Prepara el CV que va con una postulación: una copia nueva en la carpeta de la persona (de "Mi CV" o
 * del PDF que subió para esta oferta). Así la empresa recibe un archivo fijo, aunque después cambie
 * "Mi CV". Lo asigna apply_to_job; si la postulación falla, hay que borrarla con discardApplicationCv.
 */
export async function prepareApplicationCv(
  supabase: Supabase,
  userId: string,
  choice: ApplicationCvChoice,
  file: FormDataEntryValue | null,
): Promise<ApplicationCv | null | "no_file" | "failed" | Exclude<CvFileCheck, "ok">> {
  if (choice === "none") return null;
  const path = `${userId}/${randomBytes(16).toString("hex")}.pdf`;
  const admin = createAdminClient();

  if (choice === "stored") {
    const { data: stored } = await supabase.from("candidate_cvs").select("path, file_name").eq("candidate_id", userId).maybeSingle();
    if (!stored) return "no_file";
    const { error } = await admin.storage.from(CV_BUCKET).copy(stored.path, path);
    if (error) {
      console.error("No se pudo copiar el CV para la postulación", { message: error.message });
      return "failed";
    }
    return { path, fileName: stored.file_name };
  }

  if (!(file instanceof File) || file.size === 0) return "no_file";
  const check = await checkCvFile(file);
  if (check !== "ok") return check;
  const { error } = await admin.storage
    .from(CV_BUCKET)
    .upload(path, Buffer.from(await file.arrayBuffer()), { contentType: "application/pdf", cacheControl: "0", upsert: false });
  if (error) {
    console.error("No se pudo subir el CV de la postulación", { message: error.message });
    return "failed";
  }
  return { path, fileName: cvFileName(file.name) };
}

/** Borra la copia preparada para una postulación que no se pudo enviar. */
export async function discardApplicationCv(cv: ApplicationCv) {
  const { error } = await createAdminClient().storage.from(CV_BUCKET).remove([cv.path]);
  if (error) console.error("No se pudo borrar el CV de una postulación que no se envió", { message: error.message });
}

/**
 * El CV adjunto a una postulación, como descarga: las reglas de la base deciden quién lo ve (quien se
 * postuló o la empresa de la oferta, mientras no la retire ni la bloquee).
 */
export async function applicationCvFile(supabase: Supabase, applicationId: string) {
  const { data: cv } = await supabase.from("application_cvs").select("path, file_name").eq("application_id", applicationId).maybeSingle();
  return cvResponse(supabase, cv, "attachment");
}
