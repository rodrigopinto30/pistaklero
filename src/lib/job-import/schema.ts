import { z } from "zod";
import { REGION_CODES } from "@/lib/regions";
import { CURRENCIES, SALARY_BASES, SALARY_PERIODS } from "@/lib/validation/profile";
import { EMPLOYMENT_TYPES, SENIORITIES, WORK_MODES } from "@/lib/validation/job";
import { AREAS } from "@/lib/areas";

/** Los campos que Claude puede deducir por pistas (un hashtag, el tono) y conviene revisar. */
export const INFERABLE_FIELDS = ["area", "seniority", "employmentType", "workMode", "countries", "language"] as const;
export type InferableField = (typeof INFERABLE_FIELDS)[number];

/**
 * Lo que devuelve Claude al leer una oferta (imagen, PDF o texto). Puede traer varias posiciones.
 * Es solo una propuesta: normalize.ts la limpia y la empresa la revisa antes de publicar.
 */
export const extractedPostingSchema = z.object({
  isJobPosting: z.boolean(),
  positions: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
      language: z.enum(["es", "en"]),
      area: z.enum(AREAS).nullable(),
      seniority: z.enum(SENIORITIES).nullable(),
      employmentType: z.enum(EMPLOYMENT_TYPES).nullable(),
      workMode: z.enum(WORK_MODES).nullable(),
      countries: z.array(z.string()),
      regions: z.array(z.enum(REGION_CODES)),
      city: z.string().nullable(),
      salaryMin: z.number().nullable(),
      salaryMax: z.number().nullable(),
      salaryCurrency: z.enum(CURRENCIES).nullable(),
      salaryPeriod: z.enum(SALARY_PERIODS).nullable(),
      salaryBasis: z.enum(SALARY_BASES).nullable(),
      requirements: z.array(z.object({ name: z.string(), years: z.number().nullable() })),
      applyUrl: z.string().nullable(),
      inferred: z.array(z.enum(INFERABLE_FIELDS)),
    })
  ),
});
export type ExtractedPosting = z.infer<typeof extractedPostingSchema>;
export type ExtractedPosition = ExtractedPosting["positions"][number];

/**
 * Lo que devuelve Claude para "Importar una oferta" del admin (ofertas de otros sitios): la empresa
 * (null si el posteo no la dice) y, por posición, un resumen con sus palabras en lugar de la descripción.
 */
export const extractedImportSchema = z.object({
  isJobPosting: z.boolean(),
  companyName: z.string().nullable(),
  companyWebsite: z.string().nullable(),
  positions: z.array(
    z.object({
      title: z.string(),
      summary: z.string(),
      language: z.enum(["es", "en"]),
      seniority: z.enum(SENIORITIES).nullable(),
      employmentType: z.enum(EMPLOYMENT_TYPES).nullable(),
      workMode: z.enum(WORK_MODES).nullable(),
      countries: z.array(z.string()),
      regions: z.array(z.enum(REGION_CODES)),
      city: z.string().nullable(),
      salaryMin: z.number().nullable(),
      salaryMax: z.number().nullable(),
      salaryCurrency: z.enum(CURRENCIES).nullable(),
      salaryPeriod: z.enum(SALARY_PERIODS).nullable(),
      salaryBasis: z.enum(SALARY_BASES).nullable(),
      requirements: z.array(z.object({ name: z.string(), years: z.number().nullable() })),
      applyUrl: z.string().nullable(),
      inferred: z.array(z.enum(["seniority", "employmentType", "workMode", "countries", "language"])),
    })
  ),
});
export type ExtractedImport = z.infer<typeof extractedImportSchema>;
