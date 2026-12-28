import { z } from "zod";
import { dbErrorCode, type FieldError, type FormErrorCode, normalizeNewlines } from "@/lib/forms";

/*
 * Notas y calificación del equipo sobre cada postulante. Los permisos (quién las ve, quién las borra, los topes) los decide la
 * base en sus funciones `security definer`; acá vive la forma de los datos, la escala y la traducción de los errores.
 */

/**
 * La escala de la calificación, en un solo lugar: 1 Decididamente no · 2 No · 3 Con dudas · 4 Sí · 5 Decididamente sí.
 * Los nombres están en `messages` (`Applicants.team.levels.<número>`); en la base se guarda el número.
 */
export const RATING_LEVELS = [1, 2, 3, 4, 5] as const;
export type Rating = (typeof RATING_LEVELS)[number];

/**
 * Lo elegido en la calificación propia que todavía no se guardó. El nivel es `null` mientras no se marcó ninguno; los
 * puntajes van por nombre de requisito y el valor vacío es «sin puntuar».
 */
export type RatingDraft = { rating: number | null; scores: Record<string, string> };

/** Los puntajes que cuentan (los vacíos son «sin puntuar») en un orden fijo: sirve para saber si hay cambios sin guardar. */
export function scoresKey(scores: Record<string, string>): string {
  return Object.entries(scores)
    .filter(([, value]) => value !== "")
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map((entry) => JSON.stringify(entry))
    .join(",");
}

export const NOTE_MAX_LENGTH = 1000;
export const MAX_CRITERIA = 15;
const CRITERION_NAME_MAX = 60;

export const isRating = (value: unknown): value is Rating => typeof value === "number" && (RATING_LEVELS as readonly number[]).includes(value);

const ratingSchema = z.number({ error: "required" }).int().min(RATING_LEVELS[0]).max(RATING_LEVELS[RATING_LEVELS.length - 1]);

/** Una nota nueva: con los saltos de línea normalizados y sin espacios en las puntas (la base lo vuelve a comprobar). */
export const noteInputSchema = z.object({
  applicationId: z.uuid(),
  body: z
    .string()
    .transform((value) => normalizeNewlines(value).trim())
    .pipe(z.string().min(1).max(NOTE_MAX_LENGTH)),
});

export const criterionSchema = z.strictObject({
  name: z.string().min(1).max(CRITERION_NAME_MAX),
  score: ratingSchema,
});

/** La calificación propia: nivel general obligatorio y, si se quiere, un puntaje por requisito (sin repetir requisitos). */
export const evaluationInputSchema = z.object({
  applicationId: z.uuid(),
  rating: ratingSchema,
  criteria: z
    .array(criterionSchema)
    .max(MAX_CRITERIA)
    .refine((items) => new Set(items.map((item) => item.name)).size === items.length, { error: "invalid" }),
});

export const applicationIdSchema = z.object({ applicationId: z.uuid() });
export const noteIdSchema = z.object({ noteId: z.uuid() });

/** Lo que devuelven las acciones al navegador: lo guardado o los errores por campo y el general. */
export type TeamResult = { status: "ok" } | { status: "error"; fieldErrors: Record<string, FieldError>; formError?: FormErrorCode };

/** Los errores que lanzan las funciones de las notas (`raise exception 'código'`), como código que la pantalla traduce. */
export function teamErrorCode(error: { message?: string; code?: string } | null): FormErrorCode {
  if (error?.message === "not_found") return "not_found";
  return dbErrorCode(error);
}

/** Las personas que eligieron cada nivel, del más alto al más bajo y sin los niveles en cero (el resumen de la tarjeta). */
export function levelSummary(counts: readonly number[] | null | undefined): { level: Rating; count: number }[] {
  return [...RATING_LEVELS]
    .reverse()
    .map((level) => ({ level, count: Math.max(0, Math.trunc(Number(counts?.[level - 1] ?? 0))) }))
    .filter((item) => item.count > 0);
}

/** Una nota o calificación con su autor, como la devuelve `applicant_team_feedback`. Sin autor: la cuenta ya no existe. */
const authorSchema = z.string().nullable();

export const teamDetailSchema = z.object({
  notes: z.array(
    z.object({
      id: z.uuid(),
      body: z.string(),
      created_at: z.string(),
      author: authorSchema,
      mine: z.boolean(),
      can_delete: z.boolean(),
    })
  ),
  evaluations: z.array(
    z.object({
      rating: ratingSchema,
      criteria: z.array(z.object({ name: z.string(), score: ratingSchema })),
      updated_at: z.string(),
      author: authorSchema,
      mine: z.boolean(),
    })
  ),
});
export type TeamDetail = z.infer<typeof teamDetailSchema>;
