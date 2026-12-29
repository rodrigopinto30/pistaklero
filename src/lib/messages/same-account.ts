import "server-only";
import type { createClient } from "@/lib/supabase/server";

/**
 * ¿La sesión sigue siendo la de la cuenta con la que se abrió la pestaña (el campo "account")? En un mismo
 * navegador, entrar con otra cuenta en otra pestaña cambia la sesión de todas: sin esto, el mensaje o la acción
 * salían firmados por la otra cuenta. Sin la cuenta esperada no hay nada que comparar y vale.
 *
 * Vive en su propio módulo (y no se exporta desde un archivo "use server"): ahí cualquier exportación sería una acción
 * pública que el navegador podría llamar.
 */
export async function sameAccount(supabase: Awaited<ReturnType<typeof createClient>>, expected: unknown) {
  if (typeof expected !== "string" || !expected) return true;
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.sub === expected;
}
