import { countryName } from "@/lib/geo";

type Salary = {
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  salary_period: string | null;
  salary_basis: string | null;
};

/** Cómo se dice un salario con un solo extremo ("Hasta US$ 7.000", "Desde US$ 4.000"), en el idioma de la página. */
export type SalaryBounds = { upTo: (amount: string) => string; from: (amount: string) => string };

/**
 * "US$ 1.000–1.500" en el formato del idioma. Las importadas pueden traer un solo extremo: "Hasta US$ 7.000"
 * o "Desde US$ 4.000" (con `bounds`). Null si la oferta no informa sueldo. Con `compact` (tarjetas, un solo
 * renglón), las cifras grandes van abreviadas: "1,5-2,5 M ARS".
 */
export function formatSalaryRange(job: Salary, locale: string, bounds: SalaryBounds, { compact = false } = {}) {
  if (!job.salary_currency || (job.salary_min == null && job.salary_max == null)) return null;
  const format = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: job.salary_currency,
    ...(compact && Math.max(job.salary_min ?? 0, job.salary_max ?? 0) >= 100_000
      ? { notation: "compact" as const, maximumFractionDigits: 2 }
      : { maximumFractionDigits: 0 }),
  });
  if (job.salary_min == null) return bounds.upTo(format.format(job.salary_max!));
  if (job.salary_max == null) return bounds.from(format.format(job.salary_min));
  return job.salary_min === job.salary_max
    ? format.format(job.salary_min)
    : format.formatRange(job.salary_min, job.salary_max);
}

/** "US$ 1.200" en el formato del idioma, sin decimales. */
export function formatMoney(value: number, currency: string, locale: string) {
  return new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: 0 }).format(value);
}

/** Los textos de "Global" y de cada región en el idioma de la página. */
export type LocationLabels = { global: string; region: (code: string) => string };

type LocatedJob = { countries: string[]; regions: string[]; is_global: boolean; city: string | null };

/**
 * Dónde es la oferta. `short` (tarjetas): "Córdoba, Argentina", "Argentina, Uruguay +1", "Global".
 * `full` (detalle y lectores de pantalla): todas, "Argentina, Uruguay y México". Las regiones van
 * primero. Null si no lo dice.
 */
export function jobLocation(job: LocatedJob, locale: string, labels: LocationLabels) {
  const names = [...job.regions.map(labels.region), ...job.countries.map((code) => countryName(code, locale) ?? code)];
  const join = (where: string) => [job.city, where].filter(Boolean).join(", ") || null;
  if (job.is_global) return { short: join(labels.global), full: join(labels.global) };
  return {
    short: join(names.length > 2 ? `${names.slice(0, 2).join(", ")} +${names.length - 2}` : names.join(", ")),
    full: join(new Intl.ListFormat(locale, { type: "conjunction" }).format(names)),
  };
}

/** ¿La oferta está vencida? */
export function isExpired(validThrough: string) {
  return new Date(validThrough).getTime() <= Date.now();
}

/** ¿Se creó hace menos de un día? (la etiqueta "Nueva" de "Mis ofertas"). */
export function isRecent(createdAt: string, ms = 24 * 60 * 60 * 1000) {
  return Date.now() - new Date(createdAt).getTime() < ms;
}
