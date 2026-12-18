/*
 * Países e idiomas que se pueden elegir. Los nombres los da Intl.DisplayNames en el idioma del sitio,
 * así no hay que traducirlos a mano.
 *
 * Países: los 193 de la ONU, el Vaticano y Palestina, y los territorios con los que más se trabaja
 * (Puerto Rico, Hong Kong, Taiwán…). Cada uno tiene su bandera en public/flags (scripts/copy-flags.mjs)
 * y todos los de src/lib/regions.ts están acá (un test lo comprueba).
 */
export const COUNTRY_CODES = [
  "AD", "AE", "AF", "AG", "AL", "AM", "AO", "AR", "AT", "AU", "AW", "AZ", "BA", "BB", "BD", "BE", "BF", "BG", "BH", "BI",
  "BJ", "BM", "BN", "BO", "BR", "BS", "BT", "BW", "BY", "BZ", "CA", "CD", "CF", "CG", "CH", "CI", "CL", "CM", "CN", "CO",
  "CR", "CU", "CV", "CW", "CY", "CZ", "DE", "DJ", "DK", "DM", "DO", "DZ", "EC", "EE", "EG", "ER", "ES", "ET", "FI", "FJ",
  "FM", "FO", "FR", "GA", "GB", "GD", "GE", "GH", "GI", "GL", "GM", "GN", "GQ", "GR", "GT", "GU", "GW", "GY", "HK", "HN",
  "HR", "HT", "HU", "ID", "IE", "IL", "IN", "IQ", "IR", "IS", "IT", "JM", "JO", "JP", "KE", "KG", "KH", "KI", "KM", "KN",
  "KP", "KR", "KW", "KY", "KZ", "LA", "LB", "LC", "LI", "LK", "LR", "LS", "LT", "LU", "LV", "LY", "MA", "MC", "MD", "ME",
  "MG", "MH", "MK", "ML", "MM", "MN", "MO", "MR", "MT", "MU", "MV", "MW", "MX", "MY", "MZ", "NA", "NC", "NE", "NG", "NI",
  "NL", "NO", "NP", "NR", "NZ", "OM", "PA", "PE", "PF", "PG", "PH", "PK", "PL", "PR", "PS", "PT", "PW", "PY", "QA", "RO",
  "RS", "RU", "RW", "SA", "SB", "SC", "SD", "SE", "SG", "SI", "SK", "SL", "SM", "SN", "SO", "SR", "SS", "ST", "SV", "SY",
  "SZ", "TD", "TG", "TH", "TJ", "TL", "TM", "TN", "TO", "TR", "TT", "TV", "TW", "TZ", "UA", "UG", "US", "UY", "UZ", "VA",
  "VC", "VE", "VI", "VN", "VU", "WS", "YE", "ZA", "ZM", "ZW",
] as const;

/**
 * Los países con los que más se trabaja (América Latina, EE. UU., España y los que ya estaban antes de ampliar
 * la lista): el buscador los pone primero ("arg" → Argentina y no Argelia).
 */
export const POPULAR_COUNTRY_CODES = [
  "AR", "BO", "BR", "CA", "CL", "CO", "CR", "CU", "DE", "DO", "EC", "ES", "FR", "GB", "GT", "HN",
  "IE", "IT", "MX", "NI", "NL", "PA", "PE", "PR", "PT", "PY", "SV", "US", "UY", "VE",
] as const;

/** Idiomas que se pueden elegir: los de ISO 639-1, sin las lenguas antiguas ni las inventadas (Volapük, Ido…). */
export const LANGUAGE_CODES = [
  "aa", "ab", "af", "ak", "am", "an", "ar", "as", "av", "ay", "az", "ba", "be", "bg", "bi", "bm", "bn", "bo", "br", "bs",
  "ca", "ce", "ch", "co", "cr", "cs", "cv", "cy", "da", "de", "dv", "dz", "ee", "el", "en", "eo", "es", "et", "eu", "fa",
  "ff", "fi", "fj", "fo", "fr", "fy", "ga", "gd", "gl", "gn", "gu", "gv", "ha", "he", "hi", "ho", "hr", "ht", "hu", "hy",
  "hz", "id", "ig", "ii", "ik", "is", "it", "iu", "ja", "jv", "ka", "kg", "ki", "kj", "kk", "kl", "km", "kn", "ko", "kr",
  "ks", "ku", "kv", "kw", "ky", "la", "lb", "lg", "li", "ln", "lo", "lt", "lu", "lv", "mg", "mh", "mi", "mk", "ml", "mn",
  "mr", "ms", "mt", "my", "na", "nd", "ne", "ng", "nl", "no", "nr", "nv", "ny", "oc", "oj", "om", "or", "os", "pa", "pl",
  "ps", "pt", "qu", "rm", "rn", "ro", "ru", "rw", "sa", "sc", "sd", "se", "sg", "si", "sk", "sl", "sm", "sn", "so", "sq",
  "sr", "ss", "st", "su", "sv", "sw", "ta", "te", "tg", "th", "ti", "tk", "tl", "tn", "to", "tr", "ts", "tt", "tw", "ty",
  "ug", "uk", "ur", "uz", "ve", "vi", "wa", "wo", "xh", "yi", "yo", "za", "zh", "zu",
] as const;

export function countryOptions(locale: string) {
  const names = new Intl.DisplayNames([locale], { type: "region" });
  return COUNTRY_CODES.map((code) => ({ code, name: names.of(code) ?? code })).sort((a, b) =>
    a.name.localeCompare(b.name, locale)
  );
}

/** Idiomas con su nombre en el idioma del sitio ("inglés" → "Inglés"), en orden alfabético. */
export function languageOptions(locale: string) {
  const names = new Intl.DisplayNames([locale], { type: "language" });
  return LANGUAGE_CODES.map((code) => ({ code, name: capitalize(names.of(code) ?? code, locale) })).sort((a, b) =>
    a.name.localeCompare(b.name, locale)
  );
}

const capitalize = (text: string, locale: string) => text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);

/** "en" → "Inglés" / "English". */
export function languageName(code: string, locale: string) {
  return capitalize(new Intl.DisplayNames([locale], { type: "language" }).of(code) ?? code, locale);
}

export function countryName(code: string | null, locale: string) {
  return code ? (new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code) : null;
}

/** "2025-03-01" → "mar 2025" / "Mar 2025". */
export function formatMonth(date: string | null, locale: string) {
  if (!date) return null;
  return new Intl.DateTimeFormat(locale, { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(date));
}
