import { clip } from "@/lib/cv-import/normalize";
import { COUNTRY_CODES } from "@/lib/geo";
import { optionalHttpsUrl } from "@/lib/validation/onboarding";
import { cleanRequirements, type PostingPrefill, type ReviewItem } from "./normalize";
import type { ExtractedImport } from "./schema";

const COUNTRY_SET = new Set<string>(COUNTRY_CODES);

const httpsOrEmpty = (url: string | null) => {
  const parsed = optionalHttpsUrl.safeParse(url ?? "");
  return parsed.success ? (parsed.data ?? "") : "";
};

/** Hosts que no son el sitio de una empresa (redes, acortadores, formularios): no sirven para identificarla. */
const NOT_A_COMPANY_SITE = /(^|\.)(linkedin\.com|lnkd\.in|x\.com|twitter\.com|t\.co|facebook\.com|fb\.com|instagram\.com|threads\.(net|com)|tiktok\.com|youtube\.com|google\.com|forms\.gle|bit\.ly|tinyurl\.com|linktr\.ee|wa\.me|whatsapp\.com|typeform\.com|forms\.office\.com)$/i;

function companySite(url: string | null) {
  const site = httpsOrEmpty(url);
  if (!site) return "";
  return NOT_A_COMPANY_SITE.test(new URL(site).hostname) ? "" : site;
}

/**
 * La descripción que propone la IA no lleva enlaces: el posteo es de un tercero (podría colar uno falso) y
 * en el editor no se ve a dónde apuntan. Para postularse está el enlace de la oferta. A mano se pueden poner.
 */
export function withoutLinks(text: string) {
  return text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<\/?a\b[^>]*>/gi, "")
    .replace(/<?\b(?:https?:\/\/|www\.)[^\s<>()\]]+>?/gi, "")
    .replace(/(?<=\S)[ \t]{2,}/g, " ");
}

/** Los posteos traen el contacto de quien publica: la descripción es pública, así que se saca. */
export function withoutContacts(text: string) {
  return text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "")
    // Un teléfono: 8 o más dígitos en el mismo renglón (dos cifras de una lista no suman). Un monto con
    // separador de miles ("1.500.000") o un rango de años, no.
    .replace(/\+?\d(?:[\d().-]|[^\S\r\n]){7,}\d/g, (match) => {
      const digits = match.replace(/\D/g, "").length;
      const amount = /^\d{1,3}([.,]\d{3})+(\s*-\s*\d{1,3}([.,]\d{3})+)?$/.test(match.trim());
      const years = /^(19|20)\d{2}\s*-\s*(19|20)\d{2}$/.test(match.trim());
      return digits >= 8 && !amount && !years ? "" : match;
    })
    .replace(/(?<=\S)[ \t]{2,}/g, " ")
    .trim();
}

/**
 * Limpia lo que leyó Claude para "Importar una oferta" del admin: los valores del formulario de revisión,
 * uno por posición. Si el posteo no dice la empresa, queda marcada como confidencial. Lo que no estaba
 * queda con el valor de siempre y se marca para revisar, igual que lo deducido por pistas.
 */
export function normalizeImport(posting: ExtractedImport): PostingPrefill[] {
  const companyName = clip(posting.companyName, 80);
  const confidential = companyName.length < 2;
  const companyWebsite = confidential ? "" : companySite(posting.companyWebsite);

  return posting.positions.map((position) => {
    const review: ReviewItem[] = [];
    const flag = (field: ReviewItem["field"], reason: ReviewItem["reason"]) => {
      if (!review.some((item) => item.field === field)) review.push({ field, reason });
    };
    for (const field of position.inferred) flag(field, "inferred");
    if (!position.seniority) flag("seniority", "missing");
    if (!position.employmentType) flag("employmentType", "missing");
    if (!position.workMode) flag("workMode", "missing");

    const regions = [...new Set(position.regions)];
    const countries = [...new Set(position.countries.map((code) => code.trim().toUpperCase()).filter((code) => COUNTRY_SET.has(code)))].slice(0, 30);
    // Salario: uno o los dos extremos ("Hasta USD 7K" trae solo el máximo), con moneda y con sentido; si
    // no, vacío. Si el posteo no dice el período o si es bruto o neto, va lo de siempre (mensual, bruto)
    // y se marca para revisar.
    const min = position.salaryMin && position.salaryMin > 0 ? position.salaryMin : null;
    const max = position.salaryMax && position.salaryMax > 0 ? position.salaryMax : null;
    const coherent = min === null || max === null || (max >= min && max <= min * 3);
    const salary =
      (min !== null || max !== null) && coherent && position.salaryCurrency
        ? { min, max, currency: position.salaryCurrency, period: position.salaryPeriod ?? "month", basis: position.salaryBasis ?? "gross" }
        : null;
    if (salary && (!position.salaryPeriod || !position.salaryBasis)) flag("salary", "missing");

    return {
      review,
      values: {
        confidential: confidential ? "on" : "",
        companyName: confidential ? "" : companyName,
        companyWebsite,
        externalUrl: httpsOrEmpty(position.applyUrl),
        title: clip(withoutContacts(position.title), 100),
        summary: clip(withoutContacts(withoutLinks(position.summary)), 8000),
        language: position.language,
        seniority: position.seniority ?? "junior",
        employmentType: position.employmentType ?? "full_time",
        workMode: position.workMode ?? "remote",
        countryScope: countries.length > 0 || regions.length > 0 ? "countries" : "unspecified",
        countries: countries.join(","),
        regions: regions.join(","),
        city: clip(position.city, 80),
        salaryMin: salary?.min ? String(salary.min) : "",
        salaryMax: salary?.max ? String(salary.max) : "",
        salaryCurrency: salary?.currency ?? "",
        salaryPeriod: salary?.period ?? "",
        salaryBasis: salary?.basis ?? "",
        requirements: JSON.stringify(cleanRequirements(position.requirements)),
      },
    };
  });
}
