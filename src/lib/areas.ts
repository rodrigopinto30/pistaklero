import { z } from "zod";

/**
 * Áreas de trabajo: qué hace la persona (elige una) y qué pide cada oferta (una). Son las mismas
 * claves que valida la base (20261208120100_areas.sql); los textos están en messages, en "Areas".
 * No es la industria de la empresa (a qué se dedica): una fintech puede buscar a alguien de RR. HH.
 */
export const AREAS = [
  "technology",
  "data",
  "design",
  "product",
  "telecom",
  "marketing",
  "sales",
  "admin_finance",
  "hr",
  "legal",
  "logistics",
  "engineering",
  "health",
  "education",
  "other",
] as const;
export type Area = (typeof AREAS)[number];

/**
 * El área de una persona: exactamente una. Se guarda como lista (de 0 o 1) porque así está la columna
 * candidates.areas; el formulario manda un solo valor.
 */
export const areasSchema = z.array(z.enum(AREAS)).length(1, { error: "areas_required" });
