import "server-only";
import { countryOptions } from "@/lib/geo";

/** Lo que el formulario de ofertas necesita del servidor: los países. */
export async function loadJobFormOptions(locale: string) {
  return { countries: countryOptions(locale) };
}
