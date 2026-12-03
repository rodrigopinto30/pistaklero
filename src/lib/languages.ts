import { z } from "zod";
import { LANGUAGE_CODES, languageName } from "@/lib/geo";

/** Niveles de idioma, como en LinkedIn (de menor a mayor). */
export const LANGUAGE_LEVELS = ["elementary", "limited_working", "professional_working", "full_professional", "native"] as const;
export type LanguageLevel = (typeof LANGUAGE_LEVELS)[number];
export type CandidateLanguage = { code: string; level: LanguageLevel | null };

export const MAX_LANGUAGES = 20;

export const languageEntrySchema = z.object({
  code: z.enum(LANGUAGE_CODES),
  level: z.enum(LANGUAGE_LEVELS).nullable(),
});

/**
 * Lo que guarda la base (jsonb) como lista de idiomas. Ignora lo que no tenga la forma esperada: la
 * base ya lo valida, pero la página no se cae por un dato raro.
 */
export function parseLanguages(value: unknown): CandidateLanguage[] {
  const parsed = z.array(z.unknown()).safeParse(value);
  if (!parsed.success) return [];
  return parsed.data.flatMap((item) => {
    const entry = languageEntrySchema.safeParse(item);
    return entry.success ? [entry.data] : [];
  });
}

/**
 * Las filas del formulario (languageCode + languageLevel, en el mismo orden): sin las vacías y sin
 * repetir idiomas (queda la primera vez que aparece).
 */
export function languagesFromForm(formData: FormData): { code: string; level: string }[] {
  const codes = formData.getAll("languageCode").map(String);
  const levels = formData.getAll("languageLevel").map(String);
  const seen = new Set<string>();
  return codes.flatMap((code, index) => {
    const trimmed = code.trim();
    if (!trimmed || seen.has(trimmed)) return [];
    seen.add(trimmed);
    return [{ code: trimmed, level: levels[index] ?? "" }];
  });
}

/** Para validar con Zod: el nivel vacío ("Sin especificar") es null. */
export const languagesSchema = z
  .array(z.object({ code: z.string(), level: z.string() }))
  .transform((rows) => rows.map((row) => ({ code: row.code, level: row.level === "" ? null : row.level })))
  .pipe(z.array(languageEntrySchema).max(MAX_LANGUAGES));

/** Para mostrar: "Inglés (Profesional completo)", o solo "Inglés" si no tiene nivel. */
export function describeLanguages(value: unknown, locale: string, levelLabel: (level: LanguageLevel) => string) {
  return parseLanguages(value).map((language) => {
    const name = languageName(language.code, locale);
    return { code: language.code, name, text: language.level ? `${name} (${levelLabel(language.level)})` : name };
  });
}
