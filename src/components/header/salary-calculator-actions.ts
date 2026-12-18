"use server";

import { calculatorSchema, SALARY_CALCULATOR_ENABLED, type SalaryReference, toReference } from "@/lib/salary-calculator";
import { createClient } from "@/lib/supabase/server";

/** Lo que muestra la calculadora después de calcular. */
export type CalculatorState =
  | { status: "idle" }
  /** Los datos no son válidos (no debería pasar: el formulario ya los pide). */
  | { status: "invalid" }
  /** No hay suficientes ofertas con salario para esa combinación (ni ampliando a todos los países). */
  | { status: "empty"; area: string; seniority: string; country: string | null }
  | { status: "result"; reference: SalaryReference; area: string; country: string | null; seniority: string }
  | { status: "error" };

/**
 * Calcula la referencia salarial de un área, una experiencia y un país con las ofertas de Pistaklero. La puede usar
 * cualquiera, con o sin sesión: la base solo devuelve números agregados (mínimo 5 ofertas de 3 empleadores).
 */
export async function calculateSalary(_previous: CalculatorState, formData: FormData): Promise<CalculatorState> {
  if (!SALARY_CALCULATOR_ENABLED) return { status: "error" };
  const parsed = calculatorSchema.safeParse({
    area: formData.get("area"),
    seniority: formData.get("seniority"),
    country: formData.get("country"),
  });
  if (!parsed.success) return { status: "invalid" };
  const { area, seniority, country } = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("salary_reference", { p_area: area, p_seniority: seniority, p_country: country });
  if (error) return { status: "error" };
  const row = data?.[0];
  if (!row) return { status: "empty", area, seniority, country: country ?? null };
  return { status: "result", reference: toReference(row), area, country: country ?? null, seniority };
}
