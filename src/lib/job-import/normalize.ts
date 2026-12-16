import { clip, fold } from "@/lib/cv-import/normalize";
import { COUNTRY_CODES } from "@/lib/geo";
import { MAX_REQUIREMENTS } from "@/lib/validation/job";
import { optionalHttpsUrl } from "@/lib/validation/onboarding";
import type { ExtractedPosition, InferableField } from "./schema";

/** Hasta cuántas posiciones de una misma imagen o texto se arman (cada una, un borrador). */
export const MAX_POSITIONS = 10;

/** Algo para revisar: lo dedujimos por pistas (un hashtag) o no estaba y quedó el valor de siempre. */
export type ReviewField = InferableField | "salary";
export type ReviewItem = { field: ReviewField; reason: "inferred" | "missing" };

/** Una posición lista para el formulario de ofertas: los mismos valores que escribiría la empresa. */
export type PostingPrefill = { values: Record<string, string>; review: ReviewItem[] };

const COUNTRY_SET = new Set<string>(COUNTRY_CODES);

/** Los requisitos como los pide el formulario: sin vacíos ni repetidos, con años válidos y hasta 15. */
export function cleanRequirements(rows: { name: string; years: number | null }[]) {
  const seen = new Set<string>();
  return rows
    .map((r) => ({ name: clip(r.name, 60), years: r.years && Number.isInteger(r.years) && r.years >= 1 && r.years <= 40 ? String(r.years) : "" }))
    .filter((r) => {
      const key = fold(r.name);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, MAX_REQUIREMENTS);
}

/**
 * Limpia lo que leyó Claude para que el formulario lo acepte: largos, países válidos, salario coherente
 * (o vacío), requisitos sin repetir y el link de postulación solo si es https. Lo que no estaba queda con
 * el valor de siempre y se marca para revisar, igual que lo deducido por pistas.
 */
export function normalizePosition(position: ExtractedPosition): PostingPrefill {
  const review: ReviewItem[] = [];
  const flag = (field: ReviewField, reason: ReviewItem["reason"]) => {
    if (!review.some((item) => item.field === field)) review.push({ field, reason });
  };
  for (const field of position.inferred) flag(field, "inferred");
  if (!position.area) flag("area", "missing");
  if (!position.seniority) flag("seniority", "missing");
  if (!position.employmentType) flag("employmentType", "missing");
  if (!position.workMode) flag("workMode", "missing");

  const regions = [...new Set(position.regions)];
  const countries = [...new Set(position.countries.map((code) => code.trim().toUpperCase()).filter((code) => COUNTRY_SET.has(code)))].slice(0, 30);

  // Salario: los dos montos y la moneda, con sentido (como lo pide el formulario). Si no, vacío.
  const min = position.salaryMin;
  const max = position.salaryMax;
  const salary = min && max && min > 0 && max >= min && max <= min * 3 && position.salaryCurrency;
  if (salary && (!position.salaryPeriod || !position.salaryBasis)) flag("salary", "missing");

  const requirements = cleanRequirements(position.requirements);

  const applyUrl = optionalHttpsUrl.safeParse(position.applyUrl ?? "");
  const externalUrl = applyUrl.success ? (applyUrl.data ?? "") : "";

  return {
    review,
    values: {
      title: clip(position.title, 100),
      description: clip(position.description, 8000),
      language: position.language,
      // Sin pistas queda sin elegir: el formulario la pide.
      area: position.area ?? "",
      seniority: position.seniority ?? "junior",
      employmentType: position.employmentType ?? "full_time",
      workMode: position.workMode ?? "remote",
      countryScope: countries.length > 0 || regions.length > 0 ? "countries" : "unspecified",
      countries: countries.join(","),
      regions: regions.join(","),
      city: clip(position.city, 80),
      salaryMin: salary ? String(min) : "",
      salaryMax: salary ? String(max) : "",
      salaryCurrency: (salary && position.salaryCurrency) || "USD",
      salaryPeriod: (salary && position.salaryPeriod) || "month",
      salaryBasis: (salary && position.salaryBasis) || "gross",
      applyMode: externalUrl ? "external" : "pistaklero",
      externalUrl,
      question1Type: "none",
      question2Type: "none",
      requirements: JSON.stringify(requirements),
    },
  };
}
