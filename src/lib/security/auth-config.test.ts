import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/*
 * Adivinar el código de 6 dígitos del email pegándole directo a la API de Auth (sin pasar por la app,
 * que corta a los 5 intentos por email): lo frenan el vencimiento corto y el límite por IP de Supabase.
 * Este test fija esos valores en supabase/config.jsonc (que `pnpm prod:supabase` sube a producción) para
 * que nadie los afloje sin darse cuenta.
 */
function config() {
  const raw = readFileSync(path.join(process.cwd(), "supabase/config.jsonc"), "utf8");
  // JSONC → JSON: sin comentarios (respetando los textos entre comillas, que tienen "//" en las URLs) ni comas finales.
  const json = raw.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_match, text: string | undefined) => text ?? "").replace(/,(\s*[}\]])/g, "$1");
  return JSON.parse(json);
}

describe("configuración de Auth (supabase/config.jsonc)", () => {
  const { auth, remotes } = config();
  const production = remotes.production.auth;

  it("el código del email vence a los 10 minutos como mucho y tiene 6 dígitos", () => {
    expect(production.email?.otp_expiry ?? auth.email.otp_expiry).toBeLessThanOrEqual(600);
    expect(production.email?.otp_length ?? auth.email.otp_length ?? 6).toBeGreaterThanOrEqual(6);
  });

  it("los intentos de verificar códigos tienen límite por IP", () => {
    expect(production.rate_limit?.token_verifications ?? auth.rate_limit.token_verifications).toBeLessThanOrEqual(30);
    expect(production.rate_limit?.sign_in_sign_ups ?? auth.rate_limit.sign_in_sign_ups).toBeLessThanOrEqual(30);
  });

  it("producción no deja mandar emails sin límite ni más seguido que cada 60 segundos", () => {
    expect(production.rate_limit.email_sent).toBeLessThanOrEqual(30);
    expect(production.email.max_frequency).toBe("60s");
  });
});
