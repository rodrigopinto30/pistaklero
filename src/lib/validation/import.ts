import { z } from "zod";
import { COUNTRY_CODES } from "@/lib/geo";
import { REGION_CODES } from "@/lib/regions";
import { COUNTRY_SCOPES, EMPLOYMENT_TYPES, MAX_COUNTRIES, MAX_REQUIREMENTS, SENIORITIES, WORK_MODES, closingDateSchema, requirement } from "./job";
import { richText } from "@/lib/editor/text";
import { optionalHttpsUrl } from "./onboarding";
import { CURRENCIES, SALARY_BASES, SALARY_PERIODS } from "./profile";

/** Una lista que llega como un campo por elemento o separada por comas (el asistente), sin repetir. */
const list = (value: unknown) => [...new Set(typeof value === "string" ? value.split(",").filter(Boolean) : Array.isArray(value) ? value : [])];
const emptyToUndefined = (value: unknown) => (value === "" ? undefined : value);
/** Los requisitos llegan juntos, como JSON (así también se vuelven a mostrar si hay errores). */
const fromJson = (value: unknown) => {
  if (typeof value !== "string") return value ?? [];
  try {
    return JSON.parse(value || "[]") as unknown;
  } catch {
    return null;
  }
};
const optionalNumber = z.preprocess(emptyToUndefined, z.coerce.number().positive().max(1_000_000_000).optional());

/**
 * Oferta importada lista para publicar: salario opcional (con uno o los dos extremos), enlace al original obligatorio (la oferta o el
 * posteo). La empresa, con nombre o confidencial (cuando el posteo no la dice).
 */
export const importedJobSchema = z
  .object({
    confidential: z.preprocess((value) => value === "on", z.boolean()),
    // Con "Empresa confidencial" el formulario no muestra (ni envía) los campos de la empresa.
    companyName: z.string().trim().max(80).default(""),
    companyWebsite: z.preprocess((value) => value ?? "", optionalHttpsUrl),
    externalUrl: z.string().trim().pipe(z.url({ protocol: /^https$/, hostname: z.regexes.domain })),
    title: z.string().trim().min(3).max(100),
    // La descripción, con el mismo editor y el mismo largo que la de las ofertas de empresas.
    summary: richText(8000, 20),
    language: z.enum(["es", "en"]),
    seniority: z.enum(SENIORITIES),
    employmentType: z.enum(EMPLOYMENT_TYPES),
    workMode: z.enum(WORK_MODES),
    // Dónde: sin especificar, global o uno o varios países (como en las ofertas de las empresas). Los
    // países llegan como un campo por país o separados por comas (el asistente de varias posiciones).
    countryScope: z.enum(COUNTRY_SCOPES),
    countries: z.preprocess(list, z.array(z.enum(COUNTRY_CODES)).max(MAX_COUNTRIES)),
    regions: z.preprocess(list, z.array(z.enum(REGION_CODES)).max(REGION_CODES.length)),
    city: z.string().trim().max(80),
    salaryMin: optionalNumber,
    salaryMax: optionalNumber,
    salaryCurrency: z.preprocess(emptyToUndefined, z.enum(CURRENCIES).optional()),
    salaryPeriod: z.preprocess(emptyToUndefined, z.enum(SALARY_PERIODS).optional()),
    salaryBasis: z.preprocess(emptyToUndefined, z.enum(SALARY_BASES).optional()),
    validThrough: closingDateSchema,
    requirements: z.preprocess(fromJson, z.array(requirement).max(MAX_REQUIREMENTS)),
  })
  .superRefine((job, ctx) => {
    if (!job.confidential && job.companyName.length < 2) {
      ctx.addIssue({ code: "custom", path: ["companyName"], message: "required" });
    }
    if (job.countryScope === "countries" && job.countries.length === 0 && job.regions.length === 0) {
      ctx.addIssue({ code: "custom", path: ["countries"], message: "countries_required" });
    } else if (job.workMode !== "remote" && (job.countryScope !== "countries" || job.countries.length === 0)) {
      // Presencial o híbrida: hay que decir en qué país, no alcanza con la región (la base también lo pide).
      ctx.addIssue({ code: "custom", path: ["countries"], message: "required_unless_remote" });
    }
    // Salario opcional. Si está: el mínimo, el máximo o los dos ("Hasta USD 7K" va solo en el máximo),
    // con moneda, período y bruto/neto.
    const hasAmount = job.salaryMin !== undefined || job.salaryMax !== undefined;
    const details = { salaryCurrency: job.salaryCurrency, salaryPeriod: job.salaryPeriod, salaryBasis: job.salaryBasis };
    const hasDetails = Object.values(details).some((value) => value !== undefined);
    if (hasAmount || hasDetails) {
      if (!hasAmount) ctx.addIssue({ code: "custom", path: ["salaryMax"], message: "salary_amount" });
      for (const [field, value] of Object.entries(details)) {
        if (value === undefined) ctx.addIssue({ code: "custom", path: [field], message: "required" });
      }
    }
    if (job.salaryMin !== undefined && job.salaryMax !== undefined) {
      if (job.salaryMax < job.salaryMin) ctx.addIssue({ code: "custom", path: ["salaryMax"], message: "max_below_min" });
      else if (job.salaryMax > job.salaryMin * 3) ctx.addIssue({ code: "custom", path: ["salaryMax"], message: "range_too_wide" });
    }
  });
