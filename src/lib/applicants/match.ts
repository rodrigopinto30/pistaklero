/**
 * ¿Cumple quien se postuló con cada requisito de la oferta? Los requisitos son texto libre ("Python",
 * "Inglés", "Atención al cliente"), así que se buscan en todo el perfil: primero entre sus habilidades
 * y sus idiomas; si no, como palabra o frase en lo que escribió (titular, experiencia, proyectos,
 * logros, formación). Los años del requisito no se comprueban.
 */

export type MatchSource = "skill" | "language" | "headline" | "experience" | "project" | "achievement" | "education";

export type ApplicantProfile = {
  /** Habilidades (nombre en español y en inglés). */
  skills: string[];
  /** Idiomas por su nombre (en español y en inglés). */
  languages: string[];
  headline: string;
  experience: string[];
  project: string[];
  achievement: string[];
  education: string[];
};

/** Minúsculas y sin acentos: "Inglés" y "ingles" son lo mismo. */
export function normalize(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** ¿Aparece como palabra (o frase) entera? "Java" no aparece en "JavaScript"; "C++" sí en "C++ y Go". */
function containsWord(haystack: string, needle: string): boolean {
  if (!needle) return false;
  return new RegExp(`(?<![\\p{L}\\p{N}])${escape(needle)}(?![\\p{L}\\p{N}])`, "u").test(haystack);
}

const TEXT_SOURCES = ["headline", "experience", "project", "achievement", "education"] as const;

/** Dónde coincide el requisito en el perfil, o null si no aparece. */
export function matchRequirement(requirement: string, profile: ApplicantProfile): MatchSource | null {
  const req = normalize(requirement);
  if (!req) return null;
  // Habilidades: igual, o una dentro de la otra como palabra ("Python avanzado" ↔ "Python").
  const skills = profile.skills.map(normalize);
  if (skills.some((skill) => skill === req || containsWord(req, skill) || containsWord(skill, req))) return "skill";
  // Idiomas: "Inglés", "Inglés B2", "English".
  if (profile.languages.map(normalize).some((language) => containsWord(req, language))) return "language";
  // Un requisito de una letra ("C", "R") se confunde con cualquier texto: solo cuenta como habilidad.
  if (req.replace(/\s/g, "").length < 2) return null;
  for (const source of TEXT_SOURCES) {
    const texts = source === "headline" ? [profile.headline] : profile[source];
    if (texts.some((text) => containsWord(normalize(text), req))) return source;
  }
  return null;
}

type Salary = { amount: number; currency: string; period: string; basis: string | null };
type JobSalary = { min: number | null; max: number | null; currency: string | null; period: string | null; basis: string | null };

const PER_YEAR: Record<string, number> = { month: 12, year: 1 };

/**
 * ¿La expectativa entra en el rango de la oferta (no pasa del máximo, o del mínimo si no hay máximo)?
 * Solo se comparan en la misma moneda y con la misma base (bruto/neto); mes y año se convierten.
 * null si no se pueden comparar.
 */
export function salaryInRange(expectation: Salary | null, job: JobSalary): boolean | null {
  const top = job.max ?? job.min;
  if (!expectation || top == null || !job.currency || !job.period) return null;
  if (expectation.currency !== job.currency) return null;
  if (expectation.basis && job.basis && expectation.basis !== job.basis) return null;
  if (expectation.period === job.period) return expectation.amount <= top;
  const from = PER_YEAR[expectation.period];
  const to = PER_YEAR[job.period];
  if (!from || !to) return null;
  return (expectation.amount * from) / to <= top;
}
