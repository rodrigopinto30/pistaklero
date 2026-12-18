import "server-only";
import { countryOptions } from "@/lib/geo";
import { timeZoneOptions } from "@/lib/timezones";

/** Lo que el formulario de ofertas necesita del servidor: los países y las zonas horarias. */
export async function loadJobFormOptions(locale: string) {
  return { countries: countryOptions(locale), timezones: timeZoneOptions(locale) };
}
