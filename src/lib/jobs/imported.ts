import type { z } from "zod";
import type { Database } from "@/lib/supabase/database.types";
import type { importedJobSchema } from "@/lib/validation/import";
import { closingDay, toValidThrough } from "./closing-date";

type Imported = z.infer<typeof importedJobSchema>;
type JobRow = Database["public"]["Tables"]["jobs"]["Row"];

/**
 * Las columnas que carga el formulario de una oferta importada (a mano o con la IA). Las usan publicar y editar:
 * así las dos guardan exactamente lo mismo. Lo que no está acá (empresa interna, estado, origen) no se toca al editar.
 */
export function importedColumns(d: Imported) {
  return {
    employer_name: d.confidential ? null : d.companyName,
    employer_website: d.confidential ? null : (d.companyWebsite ?? null),
    external_url: d.externalUrl,
    title: d.title,
    summary: d.summary,
    language: d.language,
    seniority: d.seniority,
    employment_type: d.employmentType,
    work_mode: d.workMode,
    countries: d.countryScope === "countries" ? d.countries : [],
    regions: d.countryScope === "countries" ? d.regions : [],
    is_global: d.countryScope === "global",
    city: d.city || null,
    salary_min: d.salaryMin ?? null,
    salary_max: d.salaryMax ?? null,
    salary_currency: d.salaryCurrency ?? null,
    salary_period: d.salaryPeriod ?? null,
    salary_basis: d.salaryBasis ?? null,
    valid_through: toValidThrough(d.validThrough),
  };
}

/** Lo guardado de una oferta importada → los valores iniciales de su formulario (el mismo que al importarla). */
export function importedFormValues(
  job: Pick<
    JobRow,
    | "employer_name"
    | "employer_website"
    | "external_url"
    | "title"
    | "summary"
    | "language"
    | "seniority"
    | "employment_type"
    | "work_mode"
    | "is_global"
    | "countries"
    | "regions"
    | "city"
    | "salary_min"
    | "salary_max"
    | "salary_currency"
    | "salary_period"
    | "salary_basis"
    | "valid_through"
  >,
  requirements: { name: string; years: number | null }[]
): Record<string, string> {
  return {
    // Sin nombre escrito, la oferta es de una «Empresa confidencial».
    confidential: job.employer_name === null ? "on" : "",
    companyName: job.employer_name ?? "",
    companyWebsite: job.employer_website ?? "",
    externalUrl: job.external_url ?? "",
    title: job.title,
    summary: job.summary,
    language: job.language,
    seniority: job.seniority,
    employmentType: job.employment_type,
    workMode: job.work_mode,
    countryScope: job.is_global ? "global" : job.countries.length > 0 || job.regions.length > 0 ? "countries" : "unspecified",
    countries: job.countries.join(","),
    regions: job.regions.join(","),
    city: job.city ?? "",
    salaryMin: String(job.salary_min ?? ""),
    salaryMax: String(job.salary_max ?? ""),
    salaryCurrency: job.salary_currency ?? "",
    salaryPeriod: job.salary_period ?? "",
    salaryBasis: job.salary_basis ?? "",
    validThrough: closingDay(job.valid_through),
    requirements: JSON.stringify(requirements.map((r) => ({ name: r.name, years: r.years ? String(r.years) : "" }))),
  };
}
