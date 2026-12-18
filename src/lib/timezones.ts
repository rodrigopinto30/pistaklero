/*
 * Zonas horarias (nombres IANA, "America/Buenos_Aires") para el horario de una oferta.
 * La lista sale del propio motor de fechas (Intl), así que las diferencias con UTC están al día (con el horario
 * de verano de hoy) y no hay que mantener nada a mano. Ese motor usa los nombres "canónicos" de su versión
 * ("America/Buenos_Aires", "Asia/Calcutta"): por eso lo que se guarda se pasa siempre por `canonicalTimeZone`,
 * y alcanza con que el motor entienda el nombre, sin depender de una lista exacta que cambia entre versiones.
 */
import type { Option } from "@/lib/search-options";

/** Las que más se eligen (América Latina, España y Estados Unidos): el buscador las pone primero. */
const POPULAR_TIMEZONES = [
  "America/Argentina/Buenos_Aires", "America/Bogota", "America/Santiago", "America/Lima", "America/Mexico_City",
  "America/Montevideo", "America/Sao_Paulo", "America/Caracas", "America/La_Paz", "America/Asuncion", "America/Guayaquil",
  "America/Panama", "America/Costa_Rica", "America/Guatemala", "America/El_Salvador", "America/Tegucigalpa",
  "America/Managua", "America/Santo_Domingo", "America/Havana", "America/Puerto_Rico", "Europe/Madrid", "UTC",
  "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "Europe/London",
];

// Mismo formato que la restricción de la base: letras, dígitos, "_", "+" y "-", hasta tres tramos, 64 como máximo.
const SHAPE = /^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+){0,2}$/;

/** El nombre canónico de una zona si el motor de fechas la entiende, y null si no (así mostrarla nunca rompe una página). */
export function canonicalTimeZone(id: string | null | undefined): string | null {
  if (!id || id.length > 64 || !SHAPE.test(id)) return null;
  try {
    return new Intl.DateTimeFormat("en", { timeZone: id }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

export function timeZoneIds(): string[] {
  const ids = new Set<string>(Intl.supportedValuesOf("timeZone"));
  ids.add("UTC");
  return [...ids];
}

/** "GMT-3", "GMT+5:30" o "GMT" (con el horario de verano de `now`). */
export function offsetLabel(zone: string, now = new Date()) {
  return new Intl.DateTimeFormat("en", { timeZone: zone, timeZoneName: "shortOffset" }).formatToParts(now).find((part) => part.type === "timeZoneName")?.value ?? "";
}

// Ciudades cuyo nombre en la base de zonas quedó viejo.
const RENAMED: Record<string, string> = { Calcutta: "Kolkata", Kiev: "Kyiv", Rangoon: "Yangon", Katmandu: "Kathmandu", Saigon: "Ho Chi Minh" };

// En español, las ciudades más elegidas con su nombre de siempre (la base de zonas las trae en inglés y sin tildes).
const SPANISH: Record<string, string> = {
  Bogota: "Bogotá", Asuncion: "Asunción", Cordoba: "Córdoba", "Sao Paulo": "São Paulo", "Mexico City": "Ciudad de México",
  Havana: "La Habana", Panama: "Panamá", "New York": "Nueva York", London: "Londres", Moscow: "Moscú", Rome: "Roma",
  Lisbon: "Lisboa", Brussels: "Bruselas", Vienna: "Viena", Prague: "Praga", Warsaw: "Varsovia", Athens: "Atenas",
  Cairo: "El Cairo", Tokyo: "Tokio", Seoul: "Seúl", Jerusalem: "Jerusalén", Zurich: "Zúrich", Copenhagen: "Copenhague",
  Stockholm: "Estocolmo", Mexico: "México", Edmonton: "Edmonton", Merida: "Mérida", Belem: "Belén", Maceio: "Maceió",
  Cuiaba: "Cuiabá", Fortaleza: "Fortaleza", Bahia: "Bahía", "Rio Branco": "Río Branco", "Puerto Rico": "Puerto Rico",
};

/** "America/Buenos_Aires" → "Buenos Aires" (y en español, "America/Bogota" → "Bogotá"). */
export function timeZoneCity(id: string, locale = "en") {
  const city = (id.split("/").pop() ?? id).replaceAll("_", " ");
  const current = RENAMED[city] ?? city;
  return locale.startsWith("es") ? (SPANISH[current] ?? current) : current;
}

/** "Buenos Aires (GMT-3)"; UTC va sola. */
export function timeZoneLabel(id: string, locale = "en", now = new Date()) {
  return id === "UTC" ? "UTC" : `${timeZoneCity(id, locale)} (${offsetLabel(id, now)})`;
}

const cache = new Map<string, Option[]>();

/**
 * Las zonas para elegir, en orden alfabético por ciudad. Además del nombre se busca por país y región
 * ("argentina" encuentra Buenos Aires y Córdoba, con el nombre de la zona en el idioma: "hora de Argentina").
 */
export function timeZoneOptions(locale: string, now = new Date()): Option[] {
  const key = `${locale}:${now.toISOString().slice(0, 10)}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const collator = new Intl.Collator(locale);
  const popular = new Set(POPULAR_TIMEZONES.map(canonicalTimeZone));
  const options = timeZoneIds()
    .map((id) => {
      const generic = new Intl.DateTimeFormat(locale, { timeZone: id, timeZoneName: "longGeneric" }).formatToParts(now).find((part) => part.type === "timeZoneName")?.value ?? "";
      return { code: id, name: timeZoneLabel(id, locale, now), keywords: `${generic} ${id.replaceAll("/", " ").replaceAll("_", " ")}`, popular: popular.has(id) };
    })
    .sort((a, b) => collator.compare(a.name, b.name));
  cache.set(key, options);
  return options;
}
