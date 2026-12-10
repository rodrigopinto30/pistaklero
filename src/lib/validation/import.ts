import { z } from "zod";
import { COUNTRY_CODES } from "@/lib/geo";
import { EMPLOYMENT_TYPES, SENIORITIES, VALID_DAYS, WORK_MODES } from "./job";
import { optionalHttpsUrl } from "./onboarding";
import { CURRENCIES, SALARY_BASES, SALARY_PERIODS } from "./profile";

const emptyToUndefined = (value: unknown) => (value === "" ? undefined : value);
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
    summary: z.string().trim().min(20).max(600),
    language: z.enum(["es", "en"]),
    seniority: z.enum(SENIORITIES),
    employmentType: z.enum(EMPLOYMENT_TYPES),
    workMode: z.enum(WORK_MODES),
    country: z.preprocess(emptyToUndefined, z.enum(COUNTRY_CODES).optional()),
    city: z.string().trim().max(80),
    salaryMin: optionalNumber,
    salaryMax: optionalNumber,
    salaryCurrency: z.preprocess(emptyToUndefined, z.enum(CURRENCIES).optional()),
    salaryPeriod: z.preprocess(emptyToUndefined, z.enum(SALARY_PERIODS).optional()),
    salaryBasis: z.preprocess(emptyToUndefined, z.enum(SALARY_BASES).optional()),
    validDays: z.enum(VALID_DAYS),
  })
  .superRefine((job, ctx) => {
    if (!job.confidential && job.companyName.length < 2) {
      ctx.addIssue({ code: "custom", path: ["companyName"], message: "required" });
    }
    if (job.workMode !== "remote" && !job.country) {
      ctx.addIssue({ code: "custom", path: ["country"], message: "required_unless_remote" });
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
