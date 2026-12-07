import { z } from "zod";

/**
 * Los dos cuestionarios (tanda 13): qué esperan las personas que buscan trabajo de una empresa y cómo
 * suman las empresas a quien está empezando. Las claves son las mismas que valida la base
 * (20261208100100_cuestionarios.sql); los textos están en messages, en "Surveys".
 */

/**
 * El de empresas está listo pero todavía no se muestra (ni el modal, ni la sección, ni los totales).
 * Para prenderlo: poner true y sumar una migración que les avise a las empresas que ya existen:
 *   select public.notify(m.user_id, 'survey_pending', '{"audience": "company"}', 'survey_pending')
 *   from public.company_members m join public.companies c on c.id = m.company_id
 *   where c.setup_completed_at is not null and c.status = 'active'
 *     and not exists (select 1 from public.company_surveys s where s.company_id = c.id);
 * (e2e/survey-company.spec.ts corre solo cuando está prendido.)
 */
export const COMPANY_SURVEY_ENABLED = false;

export type SurveyAudience = "candidate" | "company";

/** Rango de años con dos manijas: de 0 a 5 ("5 o más"). */
export const YEARS_MAX = 5;

export type Question =
  | { id: string; type: "range" }
  | { id: string; type: "multi"; options: readonly string[]; max?: number; exclusive?: string }
  | { id: string; type: "single"; options: readonly string[] };

export type Section = { id: string; questions: readonly Question[] };

const RESPONSE_TIMES = ["lt_1w", "w1_2", "w2_4", "gt_1m"] as const;

export const CANDIDATE_SURVEY: readonly Section[] = [
  {
    id: "experience",
    questions: [
      { id: "trainee", type: "range" },
      { id: "junior", type: "range" },
    ],
  },
  {
    id: "offers",
    questions: [
      { id: "priorities", type: "multi", max: 3, options: ["salary", "schedule", "work_mode", "daily_tasks", "tech_stack", "requirements", "team", "training", "growth"] },
      { id: "transparency", type: "multi", options: ["salary_range", "schedule", "work_mode_location", "daily_tasks", "tech_stack", "process_steps", "company_name"] },
      { id: "red_flags", type: "multi", max: 3, options: ["experience_mismatch", "long_stack", "no_salary", "vague_phrases", "no_work_mode", "long_process"] },
    ],
  },
  {
    id: "process",
    questions: [
      { id: "support", type: "single", options: ["mentor", "onboarding", "pairing_reviews", "paid_training", "self_learning"] },
      { id: "take_home", type: "single", options: ["up_to_2h", "half_day", "one_day", "longer_with_feedback", "live_only"] },
      { id: "response_time", type: "single", options: RESPONSE_TIMES },
    ],
  },
];

export const COMPANY_SURVEY: readonly Section[] = [
  {
    id: "experience",
    questions: [
      { id: "trainee", type: "range" },
      { id: "junior", type: "range" },
    ],
  },
  {
    id: "team",
    questions: [
      { id: "valued", type: "multi", max: 3, options: ["own_projects", "degree", "courses", "prior_experience", "internships", "eagerness", "english", "our_stack"] },
      { id: "support", type: "multi", exclusive: "none", options: ["mentor", "onboarding", "pairing", "code_reviews", "paid_training", "course_budget", "none"] },
    ],
  },
  {
    id: "process",
    questions: [
      { id: "stages", type: "multi", options: ["intro_interview", "take_home", "live_test", "technical_interview", "team_chat"] },
      { id: "time_to_offer", type: "single", options: RESPONSE_TIMES },
      { id: "feedback", type: "single", options: ["always_reason", "notice_only", "sometimes", "none"] },
      { id: "junior_to_ssr", type: "single", options: ["lt_1y", "y1_2", "y2_3", "gt_3y", "no_levels"] },
    ],
  },
];

export const SURVEYS: Record<SurveyAudience, readonly Section[]> = { candidate: CANDIDATE_SURVEY, company: COMPANY_SURVEY };

export type Range = { min: number; max: number };
/** Respuestas: rango → {min, max}; varias → lista; una → la clave. */
export type Answers = Record<string, Range | string[] | string>;

function questionSchema(q: Question) {
  if (q.type === "range") {
    return z
      .object({ min: z.number().int().min(0).max(YEARS_MAX), max: z.number().int().min(0).max(YEARS_MAX) })
      .refine((r) => r.min <= r.max);
  }
  if (q.type === "single") return z.enum(q.options as [string, ...string[]]);
  return z
    .array(z.enum(q.options as [string, ...string[]]))
    .min(1)
    .max(q.max ?? q.options.length)
    .refine((list) => new Set(list).size === list.length)
    .refine((list) => !q.exclusive || !list.includes(q.exclusive) || list.length === 1);
}

/** Valida todas las respuestas de un cuestionario (las mismas reglas que la base). */
export function answersSchema(audience: SurveyAudience) {
  const shape: Record<string, z.ZodType> = {};
  for (const section of SURVEYS[audience]) for (const q of section.questions) shape[q.id] = questionSchema(q);
  return z.object(shape);
}

/** Si la pregunta tiene una respuesta válida (para avanzar de sección). */
export function isAnswered(q: Question, value: Answers[string] | undefined) {
  return value !== undefined && questionSchema(q).safeParse(value).success;
}

/** De una fila guardada (columnas de la base) a respuestas del formulario. */
export function answersFromRow(audience: SurveyAudience, row: Record<string, unknown> | null): Answers {
  if (!row) return {};
  const answers: Answers = {};
  for (const section of SURVEYS[audience]) {
    for (const q of section.questions) {
      answers[q.id] = q.type === "range" ? { min: Number(row[`${q.id}_min`]), max: Number(row[`${q.id}_max`]) } : (row[q.id] as string[] | string);
    }
  }
  return answers;
}
