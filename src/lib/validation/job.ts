import { richText } from "@/lib/editor/text";
import { formValues } from "@/lib/forms";
import { AREAS } from "@/lib/areas";
import { z } from "zod";
import { today } from "@/lib/jobs/closing-date";
import { REGION_CODES } from "@/lib/regions";
import { COUNTRY_CODES } from "@/lib/geo";
import { isClock } from "@/lib/jobs/schedule";
import { canonicalTimeZone } from "@/lib/timezones";
import { optionalHttpsUrl } from "./onboarding";
import { CURRENCIES, SALARY_BASES, SALARY_PERIODS } from "./profile";

export const SENIORITIES = ["trainee", "junior", "semi_senior", "senior", "lead"] as const;
export const EMPLOYMENT_TYPES = ["full_time", "part_time", "contract", "internship", "freelance"] as const;
export const WORK_MODES = ["remote", "hybrid", "onsite"] as const;
export const QUESTION_TYPES = ["none", "short_text", "single_choice"] as const;
/** Dónde se postulan: acá (postulación rápida) o en otro sitio (el link de la empresa). */
export const APPLY_MODES = ["pistaklero", "external"] as const;
/** Dónde: sin especificar, abierta a cualquier país (global) o en uno o varios países. */
export const COUNTRY_SCOPES = ["unspecified", "global", "countries"] as const;
/** Cuántos países se pueden elegir (para más, una región o «Global»). Es el tope de la base de datos. */
export const MAX_COUNTRIES = 30;

const emptyToUndefined = (value: unknown) => (value === "" ? undefined : value);
/** El salario es opcional: vacío = "a convenir". */
const optionalAmount = z.preprocess(
  emptyToUndefined,
  z.coerce.number({ error: "amount_positive" }).positive({ error: "amount_positive" }).max(1_000_000_000).optional()
);

/** Una hora "HH:MM" (la del input de hora); vacía = sin horario. */
const optionalClock = z.preprocess(emptyToUndefined, z.string().refine(isClock, { error: "invalid_time" }).optional());
/** Una zona horaria de la lista (nombre IANA); vacía = sin zona. */
const optionalTimeZone = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .refine((id) => canonicalTimeZone(id) !== null, { error: "invalid_timezone" })
    .transform((id) => canonicalTimeZone(id) as string)
    .optional()
);

/** Fecha de cierre: vacía = sin fecha; si está, de hoy en adelante (sin plazo máximo, hasta el año 2100). */
export const closingDateSchema = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, { error: "invalid_date" })
    .refine((day) => !Number.isNaN(Date.parse(day)) && new Date(day).toISOString().startsWith(day), { error: "invalid_date" })
    .refine((day) => day >= today(), { error: "past_date" })
    .refine((day) => day <= "2100-12-31", { error: "invalid_date" })
    .optional()
);

/** Un requisito: "Python" con 8 años, "RAG" sin años. Los años son opcionales. */
export const requirement = z.object({
  name: z.string().trim().min(1, { error: "requirement_name" }).max(60),
  years: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(40).optional()),
});
export const MAX_REQUIREMENTS = 15;

/** Una pregunta filtro: sin tipo = no hay pregunta. Las opciones van una por línea. */
const question = z
  .object({
    type: z.enum(QUESTION_TYPES),
    prompt: z.string().trim().max(200),
    options: z.string().max(500),
  })
  .transform((q) => ({
    ...q,
    optionList: q.options
      .split("\n")
      .map((option) => option.trim())
      .filter(Boolean),
  }));

export const jobSchema = z
  .object({
    title: z.string().trim().min(3).max(100),
    description: richText(8000, 20),
    language: z.enum(["es", "en"]),
    // A qué área pertenece el puesto (para avisarle, más adelante, a la gente de esa área).
    area: z.enum(AREAS, { error: "required" }),
    seniority: z.enum(SENIORITIES),
    employmentType: z.enum(EMPLOYMENT_TYPES),
    workMode: z.enum(WORK_MODES),
    countryScope: z.enum(COUNTRY_SCOPES),
    countries: z.array(z.enum(COUNTRY_CODES)).max(MAX_COUNTRIES),
    // Regiones (LATAM, Europa…): se eligen con los países, en "Elegir regiones o países".
    regions: z.array(z.enum(REGION_CODES)).max(REGION_CODES.length).default([]),
    city: z.string().trim().max(80),
    salaryMin: optionalAmount,
    salaryMax: optionalAmount,
    salaryNegotiable: z.boolean(),
    salaryCurrency: z.enum(CURRENCIES),
    salaryPeriod: z.enum(SALARY_PERIODS),
    salaryBasis: z.enum(SALARY_BASES),
    validThrough: closingDateSchema,
    // Horario (todo opcional): de qué hora a qué hora, en qué zona horaria, y si es flexible.
    workHoursStart: optionalClock,
    workHoursEnd: optionalClock,
    workTimezone: optionalTimeZone,
    flexibleHours: z.boolean(),
    requirements: z.array(requirement).max(MAX_REQUIREMENTS),
    question1: question,
    question2: question,
    applyMode: z.enum(APPLY_MODES),
    externalUrl: optionalHttpsUrl,
  })
  .superRefine((job, ctx) => {
    if (job.countryScope === "countries" && job.countries.length === 0 && job.regions.length === 0) {
      ctx.addIssue({ code: "custom", path: ["countries"], message: "countries_required" });
    }
    // Salario: los dos montos o ninguno.
    if (job.salaryMin === undefined && job.salaryMax !== undefined) {
      ctx.addIssue({ code: "custom", path: ["salaryMin"], message: "salary_both" });
    } else if (job.salaryMax === undefined && job.salaryMin !== undefined) {
      ctx.addIssue({ code: "custom", path: ["salaryMax"], message: "salary_both" });
    } else if (job.salaryMin !== undefined && job.salaryMax !== undefined) {
      if (job.salaryMax < job.salaryMin) {
        ctx.addIssue({ code: "custom", path: ["salaryMax"], message: "max_below_min" });
      } else if (job.salaryMax > job.salaryMin * 3) {
        ctx.addIssue({ code: "custom", path: ["salaryMax"], message: "range_too_wide" });
      }
    }
    // Horario: las dos horas o ninguna; distintas entre sí (puede cruzar la medianoche); y con zona horaria.
    if ((job.workHoursStart === undefined) !== (job.workHoursEnd === undefined)) {
      ctx.addIssue({ code: "custom", path: [job.workHoursStart === undefined ? "workHoursStart" : "workHoursEnd"], message: "hours_both" });
    } else if (job.workHoursStart !== undefined) {
      if (job.workHoursStart === job.workHoursEnd) ctx.addIssue({ code: "custom", path: ["workHoursEnd"], message: "hours_same" });
      if (job.workTimezone === undefined) ctx.addIssue({ code: "custom", path: ["workTimezone"], message: "timezone_required" });
    }
    if (job.applyMode === "external" && !job.externalUrl) {
      ctx.addIssue({ code: "custom", path: ["externalUrl"], message: "required" });
    }
    for (const key of ["question1", "question2"] as const) {
      // Las preguntas filtro son de la postulación en Pistaklero.
      if (job.applyMode === "external") continue;
      const q = job[key];
      if (q.type === "none") continue;
      if (q.prompt.length < 3) ctx.addIssue({ code: "custom", path: [`${key}Prompt`], message: "required" });
      if (q.type === "single_choice" && (q.optionList.length < 2 || q.optionList.length > 5 || q.optionList.some((o) => o.length > 80))) {
        ctx.addIssue({ code: "custom", path: [`${key}Options`], message: "options" });
      }
    }
  });

export type JobInput = z.infer<typeof jobSchema>;

/** Los requisitos del formulario (nombre y años, fila por fila); se ignoran las filas vacías. */
export function requirementsFromForm(formData: FormData) {
  const names = formData.getAll("requirementName").map(String);
  const years = formData.getAll("requirementYears").map(String);
  return names
    .map((name, index) => ({ name, years: years[index] ?? "" }))
    .filter((row) => row.name.trim() !== "" || row.years.trim() !== "");
}

/**
 * Lo que el formulario de una oferta vuelve a mostrar tras un error (de validación o de red): los campos planos y,
 * como `formValues` se queda con un solo valor por nombre, las listas armadas a mano: requisitos (JSON), países y
 * regiones (separados por comas). Sin esto, el editor de requisitos se vaciaría y, al reintentar, se borrarían.
 */
export function jobFormValues(formData: FormData): Record<string, string> {
  return {
    ...formValues(formData),
    requirements: JSON.stringify(requirementsFromForm(formData)),
    countries: formData.getAll("countries").map(String).join(","),
    regions: formData.getAll("regions").map(String).join(","),
  };
}

/** Arma el objeto a validar a partir del FormData (campos planos y listas). */
export function jobInputFromForm(formData: FormData) {
  const text = (name: string) => String(formData.get(name) ?? "");
  return {
    title: text("title"),
    description: text("description"),
    language: text("language"),
    area: text("area"),
    seniority: text("seniority"),
    employmentType: text("employmentType"),
    workMode: text("workMode"),
    countryScope: text("countryScope") || "unspecified",
    countries: formData.getAll("countries").map(String),
    regions: [...new Set(formData.getAll("regions").map(String))],
    city: text("city"),
    salaryMin: text("salaryMin"),
    salaryMax: text("salaryMax"),
    salaryCurrency: text("salaryCurrency"),
    salaryPeriod: text("salaryPeriod"),
    salaryBasis: text("salaryBasis"),
    salaryNegotiable: formData.get("salaryNegotiable") === "on",
    validThrough: text("validThrough"),
    workHoursStart: text("workHoursStart"),
    workHoursEnd: text("workHoursEnd"),
    workTimezone: text("workTimezone"),
    flexibleHours: formData.get("flexibleHours") === "on",
    requirements: requirementsFromForm(formData),
    question1: { type: text("question1Type") || "none", prompt: text("question1Prompt"), options: text("question1Options") },
    question2: { type: text("question2Type") || "none", prompt: text("question2Prompt"), options: text("question2Options") },
    applyMode: text("applyMode") || "pistaklero",
    externalUrl: text("externalUrl"),
  };
}
