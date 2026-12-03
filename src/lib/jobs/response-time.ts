/**
 * Cuánto suele tardar una empresa en dar la primera respuesta, para mostrarlo antes de postularse.
 * Solo con historial (mediana de los últimos 90 días); sin datos no se promete nada.
 */
export type ResponseTime = { unit: "hours" } | { unit: "days"; days: number } | null;

export function responseTime(medianHours: number | null | undefined): ResponseTime {
  if (medianHours == null || !Number.isFinite(medianHours) || medianHours < 0) return null;
  if (medianHours < 24) return { unit: "hours" };
  return { unit: "days", days: Math.max(1, Math.round(medianHours / 24)) };
}
