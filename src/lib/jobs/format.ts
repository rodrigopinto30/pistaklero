import { countryName } from "@/lib/geo";

type Salary = {
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  salary_period: string | null;
  salary_basis: string | null;
};

/** "US$ 1.000–1.500" en el formato del idioma. Null si la oferta no informa sueldo. */
export function formatSalaryRange(job: Salary, locale: string) {
  if (job.salary_min == null || job.salary_max == null || !job.salary_currency) return null;
  const format = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: job.salary_currency,
    maximumFractionDigits: 0,
  });
  return job.salary_min === job.salary_max
    ? format.format(job.salary_min)
    : format.formatRange(job.salary_min, job.salary_max);
}

/** "US$ 1.200" en el formato del idioma, sin decimales. */
export function formatMoney(value: number, currency: string, locale: string) {
  return new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: 0 }).format(value);
}

/**
 * Dónde es la oferta: "Córdoba, Argentina", "Argentina, Uruguay +2", "Global". Null si no lo dice.
 * `globalLabel` es el texto de "Global" en el idioma de la página.
 */
export function jobLocation(job: { countries: string[]; is_global: boolean; city: string | null }, locale: string, globalLabel: string) {
  const names = job.countries.map((code) => countryName(code, locale) ?? code);
  const where = job.is_global ? globalLabel : names.length > 2 ? `${names.slice(0, 2).join(", ")} +${names.length - 2}` : names.join(", ");
  return [job.city, where].filter(Boolean).join(", ") || null;
}

/** ¿La oferta está vencida? */
export function isExpired(validThrough: string) {
  return new Date(validThrough).getTime() <= Date.now();
}

/** Días que faltan hasta una fecha (al menos 1). */
export function daysUntil(date: string) {
  return Math.max(1, Math.round((new Date(date).getTime() - Date.now()) / 86_400_000));
}

/** ¿Se creó hace menos de un día? (la etiqueta "Nueva" de "Mis ofertas"). */
export function isRecent(createdAt: string, ms = 24 * 60 * 60 * 1000) {
  return Date.now() - new Date(createdAt).getTime() < ms;
}
