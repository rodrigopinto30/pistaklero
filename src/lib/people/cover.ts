import { brandHue } from "@/lib/companies/brand";

/**
 * Fondo de una persona sin portada: un degradé claro con un tono propio (sale del nombre, siempre el
 * mismo para la misma persona). Claro a propósito: encima no va texto, y la foto se lee bien.
 */
export function personGradient(name: string) {
  const hue = brandHue(name);
  return `linear-gradient(135deg, hsl(${hue} 55% 86%), hsl(${(hue + 40) % 360} 50% 74%))`;
}
