import { z } from "zod";

/**
 * Áreas de trabajo: qué hace la persona (elige hasta 3) y qué pide cada oferta (una). Son las mismas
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

export const MAX_AREAS = 3;

/** Las áreas de una persona: al menos una, hasta 3, sin repetir. */
export const areasSchema = z
  .array(z.enum(AREAS))
  .min(1, { error: "areas_required" })
  .max(MAX_AREAS, { error: "areas_max" })
  .refine((list) => new Set(list).size === list.length, { error: "areas_required" });
