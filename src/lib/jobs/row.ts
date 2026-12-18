import type { JobInput } from "@/lib/validation/job";
import { toValidThrough } from "./closing-date";

/** Las columnas de una oferta a partir de lo validado del formulario (lo usan guardar y los borradores generados). */
export function jobRow(d: JobInput) {
  const hasSalary = d.salaryMin !== undefined && d.salaryMax !== undefined;
  return {
    title: d.title,
    description: d.description,
    language: d.language,
    area: d.area,
    seniority: d.seniority,
    employment_type: d.employmentType,
    work_mode: d.workMode,
    countries: d.countryScope === "countries" ? d.countries : [],
    regions: d.countryScope === "countries" ? d.regions : [],
    is_global: d.countryScope === "global",
    city: d.city || null,
    // Sin salario, la oferta dice "a convenir" (y no se guardan moneda, período ni bruto/neto).
    salary_min: hasSalary ? d.salaryMin! : null,
    salary_max: hasSalary ? d.salaryMax! : null,
    salary_currency: hasSalary ? d.salaryCurrency : null,
    salary_period: hasSalary ? d.salaryPeriod : null,
    salary_basis: hasSalary ? d.salaryBasis : null,
    salary_negotiable: hasSalary && d.salaryNegotiable,
    valid_through: toValidThrough(d.validThrough),
    work_hours_start: d.workHoursStart ?? null,
    work_hours_end: d.workHoursEnd ?? null,
    work_timezone: d.workTimezone ?? null,
    flexible_hours: d.flexibleHours,
    // Con link externo, "Postularme" lleva a ese sitio; sin link, se postula acá (postulación rápida).
    external_url: d.applyMode === "external" ? (d.externalUrl ?? null) : null,
  };
}
