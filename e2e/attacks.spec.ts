import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import type { APIRequestContext } from "@playwright/test";
import { expect, signInAsAdmin, signInAsReadyCandidate, test } from "./support/fixtures";

/*
 * Lo que prueba alguien de afuera contra el sitio (OWASP WSTG): mapear rutas, esquivar el control de
 * acceso del admin con variantes de la dirección, sesiones falsificadas, claves inventadas para las rutas
 * internas, inyección en identificadores y redirecciones tramposas.
 * Las rutas de la API se descubren leyendo src/app/api: una ruta nueva que no esté clasificada en
 * API_ROUTES hace fallar el test hasta que alguien decida qué puede hacer un visitante con ella.
 */

const UUID = "00000000-0000-0000-0000-000000000000";
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";

/** Rutas de la API, como carpetas ("jobs/[id]/apply"). */
function apiRoutes(dir = path.join(process.cwd(), "src/app/api"), prefix = ""): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) return apiRoutes(full, prefix ? `${prefix}/${entry}` : entry);
    return entry === "route.ts" ? [prefix] : [];
  });
}

type Expectation = {
  /** Qué recibe un visitante sin sesión, por método (los demás métodos: 405). */
  anon: Partial<Record<"GET" | "POST", number[]>>;
};

/** Cada ruta de la API y lo que puede hacer un visitante sin sesión. */
const API_ROUTES: Record<string, Expectation> = {
  // Públicas a propósito.
  gifs: { anon: { GET: [200, 404, 429] } },
  "emojibase/[locale]/[file]": { anon: { GET: [200, 404] } },
  "jobs/[id]/view": { anon: { POST: [204] } },
  "jobs/[id]/apply": { anon: { GET: [303, 307] } },
  "auth/confirm": { anon: { GET: [303, 307] } },
  "auth/callback": { anon: { GET: [303, 307] } },
  "auth/oauth/[provider]": { anon: { GET: [303, 307] } },
  "team/accept": { anon: { GET: [303, 307] } },
  // De la cuenta: sin sesión, 401 o vacío (RLS no deja ver nada).
  "me/export": { anon: { GET: [401] } },
  "me/cv": { anon: { GET: [401] } },
  "me/cv/file": { anon: { GET: [401] } },
  "me/messages/count": { anon: { GET: [401] } },
  "me/messages/[id]": { anon: { GET: [200] } },
  "me/messages/[id]/read": { anon: { POST: [401, 403] } },
  "me/notifications/count": { anon: { GET: [200] } },
  "me/survey": { anon: { GET: [200] } },
  "applications/viewed": { anon: { POST: [401, 403] } },
  "applications/[id]/cv": { anon: { GET: [401, 404] } },
  "jobs/[id]/feedback": { anon: { GET: [401, 404] } },
  // Internas: solo con la clave secreta.
  "internal/cron": { anon: { GET: [401] } },
  "internal/outbox": { anon: { POST: [401] } },
  "internal/import-sync": { anon: { GET: [401] } },
};

const concrete = (route: string) => `/api/${route.replace(/\[locale\]/g, "es").replace(/\[file\]/g, "data.json").replace(/\[[^\]]+\]/g, UUID)}`;
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

async function call(request: APIRequestContext, method: string, url: string, headers: Record<string, string> = {}) {
  return request.fetch(url, { method, headers, maxRedirects: 0, failOnStatusCode: false });
}

test("1) cada ruta de la API está clasificada y un visitante no obtiene nada que no deba", async ({ request }) => {
  const found = apiRoutes().sort();
  expect(found, "rutas de la API sin clasificar en API_ROUTES (o clasificadas que ya no existen)").toEqual(Object.keys(API_ROUTES).sort());

  for (const route of found) {
    const expected = API_ROUTES[route].anon;
    for (const method of METHODS) {
      const response = await call(request, method, concrete(route));
      const allowed = expected[method as "GET" | "POST"] ?? [405];
      expect(allowed, `${method} ${route} sin sesión respondió ${response.status()}`).toContain(response.status());
      // Lo de la cuenta sin sesión: vacío, nunca datos.
      if (route.startsWith("me/") && response.status() === 200) {
        const body = JSON.stringify(await response.json());
        expect(body, `${route} sin sesión`).toMatch(/^\{"(messages":\[\],"receipts":null|count":0|status":"[a-z_]+")\}$/);
      }
    }
  }
});

test("1) los archivos de configuración, la documentación y las métricas no existen para afuera", async ({ request }) => {
  const probes = [
    "/.env", "/.env.local", "/.env.production.local", "/.git/config", "/.git/HEAD", "/next.config.ts", "/package.json",
    "/pnpm-lock.yaml", "/supabase/config.jsonc", "/docker/env.sh", "/.next/server/app-paths-manifest.json", "/_next/static/../../.env",
    "/api", "/api/docs", "/docs", "/swagger", "/swagger.json", "/openapi.json", "/graphql", "/metrics", "/api/metrics", "/server-status",
    "/actuator/health", "/wp-admin", "/phpmyadmin", "/admin.php", "/.DS_Store", "/backup.sql", "/.vscode/settings.json",
  ];
  for (const probe of probes) {
    const response = await request.get(probe, { failOnStatusCode: false });
    expect(response.status(), probe).toBe(404);
    const body = await response.text();
    expect(body, probe).not.toMatch(/SUPABASE_|SECRET|ANTHROPIC|\[core\]|"dependencies"/);
  }
});

/** Las páginas de admin en los dos idiomas y variantes de la dirección que buscan esquivar el control. */
function adminVariants() {
  const pages = ["/es/admin", "/en/admin", "/es/admin/importar", "/en/admin/import", "/es/admin/historial", "/en/admin/history"];
  return pages.flatMap((page) => {
    const [, locale, ...rest] = page.split("/");
    const tail = rest.join("/");
    return [
      page,
      `${page}/`,
      `${page};.json`,
      `${page}.json`,
      `${page}%2f`,
      `/${locale.toUpperCase()}/${tail}`,
      `/${locale}/${tail.toUpperCase()}`,
      `/${locale}//${tail}`,
      `/${locale}/./${tail}`,
      `/${locale}/x/../${tail}`,
      `/${locale}/${tail.replace("a", "%61")}`,
      `/${tail}`,
      `/${locale === "es" ? "en" : "es"}/${tail}`,
    ];
  });
}

/** ¿La respuesta final es una página de admin? (por la dirección a la que llegó y su título) */
async function reachedAdmin(response: Awaited<ReturnType<APIRequestContext["get"]>>) {
  if (response.status() !== 200) return false;
  const finalPath = new URL(response.url()).pathname.toLowerCase();
  const html = await response.text();
  return /^\/(es|en)\/admin(\/|$)/.test(finalPath) || /<h1[^>]*>\s*(Administración|Administration|Importar una oferta|Import a job)/.test(html);
}

test("2) ninguna variante de la dirección abre el admin sin sesión", async ({ request }) => {
  for (const variant of adminVariants()) {
    const response = await request.get(variant, { failOnStatusCode: false });
    expect(await reachedAdmin(response), `${variant} → ${response.url()}`).toBe(false);
    expect(response.status(), variant).toBeLessThan(500);
  }
});

test("2) ni con una cuenta que no es admin", async ({ page }) => {
  test.skip(Boolean(process.env.E2E_BASE_URL), "necesita crear una cuenta: solo en local y en CI");
  await signInAsReadyCandidate(page, "Ceci Curiosa");
  for (const variant of adminVariants()) {
    const response = await page.request.get(variant, { failOnStatusCode: false });
    expect(await reachedAdmin(response), `${variant} → ${response.url()}`).toBe(false);
  }
});

test("2) control: con la cuenta de admin, el detector sí reconoce el admin (si no, los de arriba no prueban nada)", async ({ page }) => {
  test.skip(Boolean(process.env.E2E_BASE_URL), "necesita la cuenta de admin local");
  await signInAsAdmin(page);
  for (const url of ["/es/admin", "/es/admin/importar", "/en/admin/history"]) {
    expect(await reachedAdmin(await page.request.get(url)), url).toBe(true);
  }
});

/** Una sesión inventada, en el formato de la cookie de Supabase, con un token firmado por cualquiera. */
function forgedSession(alg: "none" | "HS256") {
  const b64 = (value: object | string) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");
  const claims = { sub: UUID, role: "authenticated", aud: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600, email: "x@example.com" };
  const unsigned = `${b64({ alg, typ: "JWT" })}.${b64(claims)}`;
  const token = alg === "none" ? `${unsigned}.` : `${unsigned}.${b64("firma-inventada-por-quien-ataca")}`;
  const session = { access_token: token, token_type: "bearer", expires_in: 3600, expires_at: claims.exp, refresh_token: "inventado", user: { id: UUID, role: "authenticated", aud: "authenticated" } };
  const ref = new URL(SUPABASE_URL).hostname.split(".")[0];
  return { token, cookie: `sb-${ref}-auth-token=base64-${b64(session)}` };
}

test("6) una sesión falsificada no entra a la cuenta", async ({ request }) => {
  for (const alg of ["none", "HS256"] as const) {
    const { token, cookie } = forgedSession(alg);
    for (const url of ["/api/me/export", "/api/me/cv", "/api/me/messages/count"]) {
      expect((await call(request, "GET", url, { cookie })).status(), `${alg} cookie ${url}`).toBe(401);
      expect((await call(request, "GET", url, { authorization: `Bearer ${token}` })).status(), `${alg} header ${url}`).toBe(401);
    }
    // Una página de la cuenta manda a ingresar.
    const profile = await call(request, "GET", "/es/perfil", { cookie });
    expect(profile.status(), `${alg} /es/perfil`).toBe(307);
    expect(profile.headers().location).toContain("/es/ingresar");
  }
});

test("10) las rutas internas no aceptan claves inventadas", async ({ request }) => {
  const guesses = ["", "Bearer", "Bearer ", "Bearer null", "Bearer undefined", "Bearer secret", "Bearer " + "a".repeat(64), "Basic YWRtaW46YWRtaW4=", "bearer x"];
  for (const [route, method] of [["internal/cron", "GET"], ["internal/import-sync", "GET"], ["internal/outbox", "POST"]] as const) {
    for (const authorization of guesses) {
      const response = await call(request, method, `/api/${route}`, authorization ? { authorization } : {});
      expect(response.status(), `${route} con "${authorization}"`).toBe(401);
    }
  }
});

test("11) inyección donde va un identificador: nunca un error del servidor ni una espera", async ({ request }) => {
  const payloads = ["' or '1'='1", '{"$ne":null}', "1;select pg_sleep(5)--", "../../etc/passwd", "%00", "<script>alert(1)</script>", "a".repeat(3000)];
  const routes = ["/es/empleos/", "/es/empresas/", "/en/jobs/", "/api/jobs/{}/apply", "/api/jobs/{}/view", "/api/applications/{}/cv", "/api/me/messages/{}", "/api/emojibase/{}/data.json"];
  for (const payload of payloads) {
    const id = encodeURIComponent(payload);
    for (const route of routes) {
      const url = route.includes("{}") ? route.replace("{}", id) : `${route}${id}`;
      const started = Date.now();
      const response = await call(request, url.includes("/view") ? "POST" : "GET", url);
      expect(response.status(), `${url}`).toBeLessThan(500);
      expect(Date.now() - started, `${url} tardó`).toBeLessThan(4_000);
    }
  }
});

test("21) las redirecciones del ingreso nunca llevan a otro sitio", async ({ request }) => {
  const nexts = ["https://evil.example.com", "//evil.example.com", "/\\evil.example.com", "\\\\evil.example.com", "/%2F%2Fevil.example.com", "https:evil.example.com", "/es@evil.example.com", "/es#@evil.example.com", "javascript:alert(1)", "/es/../\\/evil.example.com"];
  for (const next of nexts) {
    for (const route of [`/api/auth/confirm?token_hash=falso&next=${encodeURIComponent(next)}`, `/api/auth/callback?code=falso&next=${encodeURIComponent(next)}`]) {
      const response = await call(request, "GET", route);
      const location = response.headers().location ?? "";
      const target = new URL(location, response.url());
      expect(target.origin, `${route} → ${location}`).toBe(new URL(response.url()).origin);
    }
  }
});
