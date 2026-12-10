import "server-only";
import type { PostingSource } from "@/lib/ai/extract-posting";
import { checkPostingFile, POSTING_MAX_CHARS, POSTING_MIN_CHARS } from "./file";

export type PostingSourceResult =
  | { ok: true; source: PostingSource }
  | { ok: false; code: "no_input" | "too_short" | "bad_type" | "too_large" | "too_many_pages" };

/**
 * La oferta que mandó el formulario de "Crear desde una imagen o un texto": el archivo (revisado por su
 * contenido) o el texto pegado. Lo mismo que revisa el navegador antes de habilitar el botón, otra vez
 * acá por si lo saltean.
 */
export async function postingSourceFromForm(formData: FormData): Promise<PostingSourceResult> {
  if (formData.get("source") === "text") {
    const text = String(formData.get("text") ?? "").trim();
    if (!text) return { ok: false, code: "no_input" };
    if (text.length < POSTING_MIN_CHARS) return { ok: false, code: "too_short" };
    return { ok: true, source: { kind: "text", text: text.slice(0, POSTING_MAX_CHARS) } };
  }
  const file = formData.get("posting");
  if (!(file instanceof File) || file.size === 0) return { ok: false, code: "no_input" };
  const check = await checkPostingFile(file);
  if (check.status !== "ok") return { ok: false, code: check.status };
  return { ok: true, source: { kind: "file", mediaType: check.mediaType, data: Buffer.from(await file.arrayBuffer()), name: file.name } };
}
