import "server-only";
import { allowedSkills, FEEDBACK_CRITERIA, type FeedbackCriterion, MAX_FEEDBACK, type Requirement } from "./feedback";

type JobForFeedback = { area: string | null; language: string; job_requirements: Requirement[] };

/**
 * Lo tildado en el formulario, validado contra la oferta: habilidades de sus requisitos o de las
 * sugerencias de su área, criterios de la lista fija, entre 1 y 5 en total. null si no cumple.
 */
export function parseFeedback(formData: FormData, job: JobForFeedback): { skills: string[]; criteria: FeedbackCriterion[] } | null {
  return parseFeedbackValues(
    formData.getAll("skills").filter((v): v is string => typeof v === "string"),
    formData.getAll("criteria").filter((v): v is string => typeof v === "string"),
    job
  );
}

/** Lo mismo que `parseFeedback`, para quien ya tiene las listas (por ejemplo las acciones masivas). */
export function parseFeedbackValues(
  rawSkills: string[],
  rawCriteria: string[],
  job: JobForFeedback
): { skills: string[]; criteria: FeedbackCriterion[] } | null {
  const language = job.language === "en" ? "en" : "es";
  const allowed = allowedSkills(job.area, language, job.job_requirements);
  const skills = [...new Set(rawSkills)];
  const criteria = [...new Set(rawCriteria)];
  if (!skills.every((s) => allowed.has(s))) return null;
  if (!criteria.every((c) => (FEEDBACK_CRITERIA as readonly string[]).includes(c))) return null;
  const total = skills.length + criteria.length;
  if (total < 1 || total > MAX_FEEDBACK) return null;
  return { skills, criteria: criteria as FeedbackCriterion[] };
}
