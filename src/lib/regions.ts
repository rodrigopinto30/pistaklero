/*
 * Regiones para decir dónde es una oferta sin elegir país por país ("remota desde LATAM").
 * Una oferta guarda la región (no sus países): así la tarjeta dice "LATAM" y no hay tope de países.
 * La búsqueda por país también encuentra las ofertas de las regiones que lo incluyen (Perú → LATAM).
 *
 * Esta lista es la fuente: la tabla public.region_countries de la base se carga con los mismos datos
 * (un test compara las dos). Si cambia, hace falta una migración.
 */
export const REGION_CODES = ["latam", "north_america", "europe", "middle_east", "asia", "africa", "oceania"] as const;
export type Region = (typeof REGION_CODES)[number];

export const REGION_COUNTRIES: Record<Region, readonly string[]> = {
  latam: ["AR", "BO", "BR", "CL", "CO", "CR", "CU", "DO", "EC", "GT", "HN", "HT", "MX", "NI", "PA", "PE", "PR", "PY", "SV", "UY", "VE"],
  north_america: ["CA", "MX", "US"],
  europe: [
    "AD", "AL", "AT", "BA", "BE", "BG", "BY", "CH", "CY", "CZ", "DE", "DK", "EE", "ES", "FI", "FR", "GB", "GR", "HR", "HU", "IE",
    "IS", "IT", "LI", "LT", "LU", "LV", "MC", "MD", "ME", "MK", "MT", "NL", "NO", "PL", "PT", "RO", "RS", "RU", "SE", "SI", "SK",
    "SM", "UA", "VA",
  ],
  middle_east: ["AE", "BH", "EG", "IL", "IQ", "IR", "JO", "KW", "LB", "OM", "PS", "QA", "SA", "SY", "TR", "YE"],
  asia: [
    "AF", "AM", "AZ", "BD", "BN", "BT", "CN", "GE", "HK", "ID", "IN", "JP", "KG", "KH", "KP", "KR", "KZ", "LA", "LK", "MM", "MN",
    "MO", "MV", "MY", "NP", "PH", "PK", "SG", "TH", "TJ", "TL", "TM", "TW", "UZ", "VN",
  ],
  africa: [
    "AO", "BF", "BI", "BJ", "BW", "CD", "CF", "CG", "CI", "CM", "CV", "DJ", "DZ", "EG", "ER", "ET", "GA", "GH", "GM", "GN", "GQ",
    "GW", "KE", "KM", "LR", "LS", "LY", "MA", "MG", "ML", "MR", "MU", "MW", "MZ", "NA", "NE", "NG", "RW", "SC", "SD", "SL", "SN",
    "SO", "SS", "ST", "SZ", "TD", "TG", "TN", "TZ", "UG", "ZA", "ZM", "ZW",
  ],
  oceania: ["AU", "FJ", "FM", "KI", "MH", "NR", "NZ", "PG", "PW", "SB", "TO", "TV", "VU", "WS"],
};

export const isRegion = (value: string): value is Region => (REGION_CODES as readonly string[]).includes(value);

/** Los países de varias regiones, sin repetir (para los datos estructurados de Google). */
export function countriesOfRegions(regions: readonly string[]) {
  return [...new Set(regions.filter(isRegion).flatMap((region) => REGION_COUNTRIES[region]))];
}

/**
 * Región escrita en un texto de un tablero o un posteo: "Remote - LATAM", "Europe", "África". "EMEA" no
 * (es ambigua) y "EU" tampoco ("US/EU overlap" es un horario, no un lugar). Los bordes son de letra
 * Unicode, no `\b`, para que funcionen las palabras con acento.
 */
const word = (names: string) => new RegExp(`(?<!\\p{L})(${names})(?!\\p{L})`, "iu");
const REGION_NAMES: [RegExp, Region][] = [
  [word("latam|latin america|latinoam[eé]rica|am[eé]rica latina|south america|sudam[eé]rica|sur ?am[eé]rica"), "latam"],
  [word("north america|norteam[eé]rica|am[eé]rica del norte"), "north_america"],
  [word("europe|europa|european union|uni[oó]n europea"), "europe"],
  [word("middle east|medio oriente|oriente medio"), "middle_east"],
  [word("asia|apac|asia[- ]pacific"), "asia"],
  [word("africa|[aá]frica"), "africa"],
  [word("oceania|ocean[ií]a"), "oceania"],
];

export function regionsFromText(value: string | null | undefined): Region[] {
  if (!value) return [];
  return REGION_NAMES.filter(([pattern]) => pattern.test(value)).map(([, region]) => region);
}
