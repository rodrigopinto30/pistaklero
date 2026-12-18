import { z } from "zod";
import { AREAS } from "@/lib/areas";
import { COUNTRY_CODES } from "@/lib/geo";
import { SENIORITIES } from "@/lib/validation/job";

/**
 * La calculadora está lista pero todavía no se muestra: hace falta tener más ofertas con salario para que el resultado
 * sirva (hoy casi siempre diría "todavía no hay suficientes ofertas"). Mientras esté en false no aparece el ícono en el
 * encabezado (ni cambia su espaciado) y la acción del servidor no calcula nada.
 * Para prenderla: poner true, tener la migración `calculadora_salarial` en producción y correr
 * e2e/salary-calculator.spec.ts (corre solo cuando está prendida).
 */
export const SALARY_CALCULATOR_ENABLED = false;

/**
 * Lo que se pregunta en la calculadora de salario: el área, la experiencia (los mismos niveles que las ofertas) y,
 * si se quiere, el país. Se valida en el servidor, con o sin sesión.
 */
export const calculatorSchema = z.object({
  area: z.enum(AREAS),
  seniority: z.enum(SENIORITIES),
  country: z.preprocess((value) => (value === "" || value == null ? undefined : value), z.enum(COUNTRY_CODES).optional()),
});

/** Lo que devuelve la base: la referencia y de qué tan amplio es el grupo ("country": del país; "any": de todos). */
export type SalaryReference = {
  low: number;
  median: number;
  high: number;
  currency: string;
  period: "hour" | "month" | "year";
  basis: "gross" | "net";
  sample: number;
  scope: "country" | "any";
};

type ReferenceRow = {
  salary_low: number | string;
  salary_median: number | string;
  salary_high: number | string;
  currency: string;
  period: "hour" | "month" | "year";
  basis: "gross" | "net";
  sample: number;
  scope: string;
};

/** Pasa la fila de la base (los números pueden llegar como texto) a la referencia que usa la pantalla. */
export function toReference(row: ReferenceRow): SalaryReference {
  return {
    low: Number(row.salary_low),
    median: Number(row.salary_median),
    high: Number(row.salary_high),
    currency: row.currency,
    period: row.period,
    basis: row.basis,
    sample: row.sample,
    scope: row.scope === "country" ? "country" : "any",
  };
}
