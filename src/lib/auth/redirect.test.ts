import { describe, expect, it } from "vitest";
import { safeNextPath, safePagePath, welcomePathFor } from "./redirect";

describe("safeNextPath", () => {
  it.each(["/es", "/es/empleos?pagina=2", "/en/jobs#detalle"])("acepta la ruta interna %s", (path) => {
    expect(safeNextPath(path, "/es")).toBe(path);
  });

  it.each([
    ["URL absoluta", "https://phishing.com"],
    ["protocolo relativo", "//phishing.com"],
    ["barra invertida", "/\\phishing.com"],
    ["barra invertida codificada en el medio", "/es\\..\\//phishing.com"],
    ["javascript:", "javascript:alert(1)"],
    ["salto de línea", "/es\n//phishing.com"],
    // Los segmentos de punto se resuelven al normalizar y dejan "//host": hay que mirar lo que sale, no solo lo que entra.
    ["punto y doble barra", "/.//phishing.com"],
    ["subir un nivel y doble barra", "/es/..//phishing.com"],
    ["punto codificado y doble barra", "/%2e//phishing.com"],
    ["subir un nivel codificado y doble barra", "/es/%2e%2e//phishing.com"],
    ["tabulación", "/\t/phishing.com"],
    ["sin barra inicial", "es/empleos"],
    ["vacía", ""],
    ["no es texto", 123],
    ["demasiado larga", `/${"a".repeat(600)}`],
  ])("rechaza %s", (_, value) => {
    expect(safeNextPath(value, "/es")).toBe("/es");
  });
});

// Adónde va una cuenta con sesión pero sin el alta terminada: la bienvenida recuerda la página que quería ver.
describe("welcomePathFor", () => {
  const welcome = "/es/bienvenida";
  const home = "/es";
  const go = (next: string) => welcomePathFor(next, welcome, home);

  it.each([
    ["un perfil", "/es/p/ana-perez", "/es/bienvenida?next=%2Fes%2Fp%2Fana-perez"],
    ["un empleo en inglés", "/en/jobs/dev-jr", "/es/bienvenida?next=%2Fen%2Fjobs%2Fdev-jr"],
    ["el inicio con una búsqueda", "/es?q=react", "/es/bienvenida?next=%2Fes%3Fq%3Dreact"],
  ])("recuerda %s", (_, next, expected) => {
    expect(go(next)).toBe(expected);
  });

  it.each([
    ["el inicio del idioma", "/es"],
    ["el inicio del idioma con barra final", "/es/"],
    ["el inicio sin idioma", "/"],
    ["un destino vacío", ""],
  ])("no recuerda %s (es el destino por defecto)", (_, next) => {
    expect(go(next)).toBe(welcome);
  });

  it.each([
    ["una invitación", "/api/team/accept?token=abc"],
    ["confirmar un enlace", "/api/auth/confirm?token_hash=abc&type=email"],
    ["la raíz de la API", "/api"],
    ["una ruta de la API escrita con códigos", "/%61pi/auth/signout"],
    ["una ruta de la API con códigos mal formados", "/%E0%A4%A/x"],
  ])("nunca dispara %s desde un enlace de ingreso", (_, next) => {
    expect(go(next)).toBe(welcome);
  });

  it("conserva la bienvenida con el rol elegido en el registro", () => {
    const next = "/es/bienvenida?role=candidate&next=%2Fes%2Fp%2Fana";
    expect(go(next)).toBe(next);
    expect(go("/es/bienvenida")).toBe("/es/bienvenida");
  });
});

// Solo páginas: lo que se abre desde una pantalla de ingreso o de bienvenida nunca es una ruta de la API.
describe("safePagePath", () => {
  it.each(["/es/p/ana-perez", "/en/jobs/dev-jr?pagina=2", "/es"])("deja pasar la página %s", (path) => {
    expect(safePagePath(path, "")).toBe(path);
  });

  it.each([
    ["una invitación", "/api/team/accept?token=abc"],
    ["la raíz de la API", "/api"],
    ["una ruta de la API escrita con códigos", "/%61pi/team/accept?token=abc"],
    ["una ruta de la API con códigos mal formados", "/%E0%A4%A/x"],
    ["una dirección de afuera", "https://phishing.com"],
    ["protocolo relativo", "//phishing.com"],
  ])("devuelve el valor por defecto con %s", (_, value) => {
    expect(safePagePath(value, "")).toBe("");
    expect(safePagePath(value, "/es")).toBe("/es");
  });
});

