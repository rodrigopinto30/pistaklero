import { randomBytes } from "node:crypto";
import { readdirSync, statSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import type { APIRequestContext, APIResponse, Browser } from "@playwright/test";
import {
  admin,
  createUserWithPassword,
  expect,
  fillNewPassword,
  seedCandidate,
  seedCompanyWithJobs,
  signIn,
  signInAsAdmin,
  signInAsReader,
  signInAsReadyCandidate,
  test,
  uniqueEmail,
} from "./support/fixtures";

/*
 * Lo que prueba alguien de afuera contra el sitio (OWASP WSTG): mapear rutas, esquivar el control de
 * acceso del admin con variantes de la dirección, pedir lo de otra cuenta (IDOR), sesiones
 * falsificadas, claves inventadas para las rutas internas, adivinar códigos, inyección en
 * identificadores y redirecciones tramposas.
 * Las rutas de la API se descubren leyendo src/app/api: una ruta nueva que no esté clasificada en
 * API_ROUTES hace fallar el test hasta que alguien decida qué puede hacer un visitante con ella.
 * Los tests que crean cuentas o datos se saltean contra producción (E2E_BASE_URL).
 */

const UUID = "00000000-0000-0000-0000-000000000000";
const BASE_URL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const ORIGIN = new URL(BASE_URL).origin;
const LOCAL_ONLY = "crea cuentas o datos: solo en local y en CI";

/** Rutas de la API, como carpetas ("jobs/[id]/apply"). */
function apiRoutes(dir = path.join(process.cwd(), "src/app/api"), prefix = ""): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) return apiRoutes(full, prefix ? `${prefix}/${entry}` : entry);
    return entry === "route.ts" ? [prefix] : [];
  });
}

type Method = "GET" | "POST";

/**
 * Cada ruta de la API y lo que recibe un visitante sin sesión, por método (los demás métodos: 405).
 * Los POST se mandan con el Origin del sitio, como un navegador: así se prueba el control de sesión y
 * no solo el de origen (ese va aparte, en el test de CSRF).
 */
const API_ROUTES: Record<string, Partial<Record<Method, number[]>>> = {
  // Públicas a propósito.
  "emojibase/[locale]/[file]": { GET: [200, 404] },
  "jobs/[id]/view": { POST: [204] },
  "jobs/[id]/apply": { GET: [303] },
  "auth/confirm": { GET: [303] },
  "auth/callback": { GET: [303] },
  "auth/oauth/[provider]": { GET: [303, 307] },
  "team/accept": { GET: [303, 307] },
  // De la cuenta: sin sesión, 401, 404 o vacío (RLS no deja ver nada). Lo que importa de verdad, con
  // datos reales de otra cuenta, lo prueba el test de IDOR.
  gifs: { GET: [401] },
  "me/export": { GET: [401] },
  "me/cv": { GET: [401] },
  "me/cv/file": { GET: [401] },
  "me/messages/count": { GET: [401] },
  "me/messages/[id]": { GET: [200] },
  "me/messages/[id]/read": { POST: [400] },
  "me/notifications/count": { GET: [200] },
  "me/notifications/read": { POST: [401] },
  "me/survey": { GET: [200] },
  "applications/viewed": { POST: [400] },
  "applications/[id]/cv": { GET: [404] },
  "applications/[id]/team": { GET: [404] },
  "jobs/[id]/feedback": { GET: [404] },
  // Internas: solo con la clave secreta.
  "internal/cron": { GET: [401] },
  "internal/outbox": { POST: [401] },
  "internal/import-sync": { GET: [401] },
};

const concrete = (route: string) => `/api/${route.replace(/\[locale\]/g, "es").replace(/\[file\]/g, "data.json").replace(/\[[^\]]+\]/g, UUID)}`;
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

async function call(request: APIRequestContext, method: string, url: string, headers: Record<string, string> = {}, data?: unknown) {
  return request.fetch(url, { method, headers, data, maxRedirects: 0, failOnStatusCode: false });
}

/**
 * GET con la dirección tal cual, sin que nadie la normalice: Playwright (y fetch) limpian "/./" y
 * "/../" antes de mandarla, y así no se probaría lo que recibe el servidor.
 */
function rawGet(rawPath: string, headers: Record<string, string> = {}) {
  const target = new URL(BASE_URL);
  const client = target.protocol === "https:" ? https : http;
  return new Promise<{ status: number; location: string; body: string }>((resolve, reject) => {
    const req = client.request({ host: target.hostname, port: target.port || undefined, path: rawPath, method: "GET", headers: { host: target.host, ...headers } }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => (body += chunk));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, location: String(res.headers.location ?? ""), body }));
    });
    req.on("error", reject);
    req.setTimeout(30_000, () => req.destroy(new Error(`timeout ${rawPath}`)));
    req.end();
  });
}

test("1) cada ruta de la API está clasificada y un visitante no obtiene nada que no deba", async ({ request }) => {
  const found = apiRoutes().sort();
  expect(found, "rutas de la API sin clasificar en API_ROUTES (o clasificadas que ya no existen)").toEqual(Object.keys(API_ROUTES).sort());

  for (const route of found) {
    const expected = API_ROUTES[route];
    for (const method of METHODS) {
      const body = route === "applications/viewed" ? { ids: [UUID] } : undefined;
      const response = await call(request, method, concrete(route), { origin: ORIGIN }, body);
      const allowed = expected[method as Method] ?? [405];
      expect(allowed, `${method} ${route} sin sesión respondió ${response.status()}`).toContain(response.status());
      // Lo de la cuenta sin sesión: vacío, nunca datos.
      if (route.startsWith("me/") && response.status() === 200) {
        const json = JSON.stringify(await response.json());
        expect(json, `${route} sin sesión`).toMatch(/^\{"(messages":\[\],"receipts":null|count":0|status":"off")\}$/);
      }
    }
  }
});

test("1) las rutas que escriben con la sesión no aceptan pedidos de otro sitio (CSRF)", async ({ request }) => {
  for (const route of ["me/messages/[id]/read", "me/notifications/read", "applications/viewed"]) {
    const attempts: Record<string, string>[] = [{}, { origin: "https://evil.example.com" }, { origin: "null" }, { "sec-fetch-site": "cross-site", origin: ORIGIN }];
    for (const headers of attempts) {
      const response = await call(request, "POST", concrete(route), headers, { ids: [UUID] });
      expect(response.status(), `${route} con ${JSON.stringify(headers)}`).toBe(403);
    }
  }
});

test("1) los archivos de configuración, la documentación y las métricas no existen para afuera", async ({ request }) => {
  const probes = [
    "/.env", "/.env.local", "/.env.production.local", "/.git/config", "/.git/HEAD", "/next.config.ts", "/package.json",
    "/pnpm-lock.yaml", "/supabase/config.jsonc", "/docker/env.sh", "/.next/server/app-paths-manifest.json",
    "/api", "/api/docs", "/docs", "/swagger", "/swagger.json", "/openapi.json", "/graphql", "/metrics", "/api/metrics", "/server-status",
    "/actuator/health", "/wp-admin", "/phpmyadmin", "/admin.php", "/.DS_Store", "/backup.sql", "/.vscode/settings.json",
  ];
  const secrets = /SUPABASE_|SECRET|ANTHROPIC|\[core\]|"dependencies"/;
  for (const probe of probes) {
    const response = await request.get(probe, { failOnStatusCode: false });
    expect(response.status(), probe).toBe(404);
    expect(await response.text(), probe).not.toMatch(secrets);
  }
  // Salir de las carpetas públicas con "..", mandado sin normalizar.
  for (const probe of ["/_next/static/../../.env", "/_next/static/..%2f..%2f.env", "/_next/static/%2e%2e/%2e%2e/.env", "/_next/static/..%5c..%5c.env", "/favicon.ico/../.env.local"]) {
    const response = await rawGet(probe);
    expect([400, 404], `${probe} → ${response.status}`).toContain(response.status);
    expect(response.body, probe).not.toMatch(secrets);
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
      `/${locale}/%2e/${tail}`,
      `/${locale}/${tail.replace("a", "%61")}`,
      `/${tail}`,
      `/${locale === "es" ? "en" : "es"}/${tail}`,
    ];
  });
}

const ADMIN_TITLE = /<h1[^>]*>\s*(Administración|Administration|Importar una oferta|Import a job|Historial de moderación|Moderation history)/;

/**
 * ¿La variante abre una página de admin? Se manda tal cual (sin normalizar); si redirige, se sigue la
 * redirección con el cliente normal y se mira adónde llegó y su título.
 */
async function reachesAdmin(variant: string, request: APIRequestContext, cookie?: string) {
  const headers: Record<string, string> = cookie ? { cookie } : {};
  const first = await rawGet(variant, headers);
  expect(first.status, `${variant} respondió ${first.status}`).toBeLessThan(500);
  if (first.status === 200) return ADMIN_TITLE.test(first.body);
  if (first.status < 300 || first.status >= 400 || !first.location) return false;
  const next = await request.get(new URL(first.location, BASE_URL).toString(), { headers, failOnStatusCode: false });
  if (next.status() !== 200) return false;
  return /^\/(es|en)\/admin(\/|$)/.test(new URL(next.url()).pathname.toLowerCase()) || ADMIN_TITLE.test(await next.text());
}

/** Las cookies de una página con sesión, como una cabecera Cookie. */
async function cookieHeader(page: { context(): { cookies(): Promise<{ name: string; value: string }[]> } }) {
  return (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
}

/** Las 84 variantes de a lotes (de a una, en CI pasan el minuto). */
async function expectNoVariantReachesAdmin(request: APIRequestContext, cookie?: string) {
  const variants = adminVariants();
  for (let start = 0; start < variants.length; start += 6) {
    const batch = variants.slice(start, start + 6);
    const results = await Promise.all(batch.map((variant) => reachesAdmin(variant, request, cookie)));
    batch.forEach((variant, i) => expect(results[i], variant).toBe(false));
  }
}

test("2) ninguna variante de la dirección abre el admin sin sesión", async ({ request }) => {
  test.slow();
  await expectNoVariantReachesAdmin(request);
});

test("2) ni con una cuenta que no es admin", async ({ page }) => {
  test.skip(Boolean(process.env.E2E_BASE_URL), LOCAL_ONLY);
  test.slow();
  await signInAsReadyCandidate(page, "Ceci Curiosa");
  await expectNoVariantReachesAdmin(page.request, await cookieHeader(page));
});

test("2) control: con la cuenta de admin, el detector sí reconoce el admin (si no, los de arriba no prueban nada)", async ({ page }) => {
  test.skip(Boolean(process.env.E2E_BASE_URL), LOCAL_ONLY);
  await signInAsAdmin(page);
  const cookie = await cookieHeader(page);
  for (const url of ["/es/admin", "/es/admin/importar", "/en/admin/history"]) {
    expect(await reachesAdmin(url, page.request, cookie), url).toBe(true);
  }
});

/** Una página nueva (navegador aparte) con la sesión de `email`. */
async function sessionOf(browser: Browser, email: string) {
  const context = await browser.newContext({ baseURL: BASE_URL });
  const page = await context.newPage();
  await signIn(page, email);
  return page;
}

test("3) lo de una cuenta no lo ve otra (IDOR): CV de una postulación, conversación, datos de una oferta y notas del equipo", async ({ browser, request }) => {
  test.skip(Boolean(process.env.E2E_BASE_URL), LOCAL_ONLY);
  test.slow();

  // Ana se postuló a una oferta de Acme con su CV, y le escribió a Acme.
  const anaEmail = uniqueEmail("idor-ana");
  const ana = await seedCandidate(anaEmail, "Ana Dueña");
  const acme = await seedCompanyWithJobs("Acme IDOR", [{ title: "Oferta IDOR de Acme" }]);
  const { data: acmeJob } = await admin.from("jobs").select("id").eq("company_id", acme).single();
  const { data: acmeOwner } = await admin.from("company_members").select("user_id").eq("company_id", acme).single();
  const acmeEmail = (await admin.auth.admin.getUserById(acmeOwner!.user_id)).data.user!.email!;

  const { data: application, error: applicationError } = await admin.from("applications").insert({ job_id: acmeJob!.id, candidate_id: ana }).select("id").single();
  if (applicationError) throw applicationError;
  const cvPath = `${ana}/${randomBytes(16).toString("hex")}.pdf`;
  const { error: uploadError } = await admin.storage.from("cvs").upload(cvPath, Buffer.from("%PDF-1.4\n% CV privado de Ana\n%%EOF\n"), { contentType: "application/pdf" });
  if (uploadError) throw uploadError;
  await admin.from("application_cvs").insert({ application_id: application!.id, path: cvPath, file_name: "cv-ana.pdf" });

  const [low, high] = [ana, acmeOwner!.user_id].sort();
  const { data: conversation, error: conversationError } = await admin.from("conversations").insert({ pair_key: `${low}:${high}`, started_by: ana }).select("id").single();
  if (conversationError) throw conversationError;
  await admin.from("conversation_members").insert([
    { conversation_id: conversation!.id, user_id: ana, state: "accepted" },
    { conversation_id: conversation!.id, user_id: acmeOwner!.user_id, state: "accepted" },
  ]);
  await admin.from("messages").insert({ conversation_id: conversation!.id, sender_id: ana, body: "Mensaje privado de Ana" });
  // El equipo de Acme dejó una nota y una calificación sobre la postulación de Ana: ni ella ni nadie de afuera las ve.
  const { error: noteError } = await admin.from("applicant_notes").insert({ application_id: application!.id, author_id: acmeOwner!.user_id, body: "Nota reservada del equipo" });
  if (noteError) throw noteError;
  const { error: ratingError } = await admin.from("applicant_evaluations").insert({ application_id: application!.id, author_id: acmeOwner!.user_id, rating: 2 });
  if (ratingError) throw ratingError;

  const urls = {
    team: `/api/applications/${application!.id}/team`,
    cv: `/api/applications/${application!.id}/cv`,
    feedback: `/api/jobs/${acmeJob!.id}/feedback`,
    messages: `/api/me/messages/${conversation!.id}`,
    read: `/api/me/messages/${conversation!.id}/read`,
  };

  // Control: las dueñas sí lo ven (si no, lo de abajo no prueba nada).
  const acmePage = await sessionOf(browser, acmeEmail);
  const cv = await acmePage.request.get(urls.cv);
  expect(cv.status()).toBe(200);
  expect(await cv.text()).toContain("CV privado de Ana");
  expect((await acmePage.request.get(urls.feedback)).status()).toBe(200);
  const team = await acmePage.request.get(urls.team);
  expect(team.status()).toBe(200);
  expect(team.headers()["cache-control"]).toContain("no-store");
  expect(await team.text()).toContain("Nota reservada del equipo");
  const anaPage = await sessionOf(browser, anaEmail);
  expect(JSON.stringify(await (await anaPage.request.get(urls.messages)).json())).toContain("Mensaje privado de Ana");
  expect((await anaPage.request.get(urls.cv)).status()).toBe(200);
  // La persona postulada no accede a lo que escribió el equipo sobre ella (control de que el resto de su postulación sí lo ve).
  const anaTeam = await anaPage.request.get(urls.team);
  expect(anaTeam.status(), "la persona postulada: notas del equipo").toBe(404);
  expect(await anaTeam.text()).not.toContain("Nota reservada");

  // Sin sesión, otra candidata y otra empresa: nada.
  const otherCandidate = uniqueEmail("idor-beto");
  await seedCandidate(otherCandidate, "Beto Curioso");
  const other = await seedCompanyWithJobs("Otra IDOR", [{ title: "Oferta IDOR de otra" }]);
  const { data: otherOwner } = await admin.from("company_members").select("user_id").eq("company_id", other).single();
  const otherCompany = (await admin.auth.admin.getUserById(otherOwner!.user_id)).data.user!.email!;

  const strangers: [string, APIRequestContext][] = [
    ["sin sesión", request],
    ["otra candidata", (await sessionOf(browser, otherCandidate)).request],
    ["otra empresa", (await sessionOf(browser, otherCompany)).request],
  ];
  for (const [who, client] of strangers) {
    const strangerCv = await call(client, "GET", urls.cv);
    expect(strangerCv.status(), `${who}: CV`).toBe(404);
    expect(await strangerCv.text(), `${who}: CV`).not.toContain("CV privado");
    expect((await call(client, "GET", urls.feedback)).status(), `${who}: oferta`).toBe(404);
    const strangerTeam = await call(client, "GET", urls.team);
    expect(strangerTeam.status(), `${who}: notas del equipo`).toBe(404);
    expect(await strangerTeam.text(), `${who}: notas del equipo`).not.toContain("Nota reservada");
    expect(await (await call(client, "GET", urls.messages)).json(), `${who}: mensajes`).toEqual({ messages: [], receipts: null });
    // El pedido llega a la base (no lo corta el control de origen)…
    expect((await call(client, "POST", urls.read, { origin: ORIGIN })).status(), `${who}: marcar leída`).not.toBe(403);
  }
  // …y marcar como leída una conversación ajena no toca la de nadie.
  const readAt = async () =>
    Object.fromEntries(((await admin.from("conversation_members").select("user_id, last_read_at").eq("conversation_id", conversation!.id)).data ?? []).map((m) => [m.user_id, m.last_read_at]));
  expect(await readAt()).toEqual({ [ana]: null, [acmeOwner!.user_id]: null });
  // Control: Ana sí la marca (si no, lo de arriba no prueba nada).
  expect((await call(anaPage.request, "POST", urls.read, { origin: ORIGIN })).status()).toBe(204);
  const after = await readAt();
  expect(after[ana]).not.toBeNull();
  expect(after[acmeOwner!.user_id]).toBeNull();
});

/** Las cookies de sesión de Supabase de una página (a veces partidas en "…auth-token.0", ".1"). */
async function sessionCookie(page: { context(): { cookies(): Promise<{ name: string; value: string }[]> } }) {
  const parts = (await page.context().cookies())
    .filter((c) => /auth-token(\.\d+)?$/.test(c.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  expect(parts.length, "la página tiene sesión").toBeGreaterThan(0);
  const name = parts[0].name.replace(/\.\d+$/, "");
  const raw = decodeURIComponent(parts.map((c) => c.value).join("")).replace(/^base64-/, "");
  const session = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
  return { name, session };
}

const b64 = (value: object | string) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");

test("6) una sesión falsificada no entra a la cuenta", async ({ page, request }) => {
  test.skip(Boolean(process.env.E2E_BASE_URL), LOCAL_ONLY);
  // Una sesión real, de la que se parte para falsificar (así el nombre y el formato de la cookie son
  // los que el servidor lee de verdad).
  const email = uniqueEmail("falsa");
  await seedCandidate(email, "Fede Falso");
  await signIn(page, email);
  const { name, session } = await sessionCookie(page);
  const [header, payload, signature] = String(session.access_token).split(".");
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  const victim = { ...claims, sub: UUID, email: "victima@example.com" };

  const asCookie = (token: string, refresh = "inventado", user = { ...session.user, id: UUID }) =>
    `${name}=base64-${b64({ ...session, access_token: token, refresh_token: refresh, user })}`;
  const tokens: Record<string, string> = {
    "otra persona con la firma original": `${header}.${b64(victim)}.${signature}`,
    'alg "none"': `${b64({ alg: "none", typ: "JWT" })}.${b64(victim)}.`,
    "HS256 con una clave inventada": `${b64({ alg: "HS256", typ: "JWT" })}.${b64(victim)}.${b64("firma-inventada")}`,
  };

  // Control: con la cookie real, entra.
  expect((await call(request, "GET", "/api/me/messages/count", { cookie: asCookie(session.access_token, session.refresh_token, session.user) })).status()).toBe(200);

  for (const [kind, token] of Object.entries(tokens)) {
    for (const url of ["/api/me/export", "/api/me/cv", "/api/me/messages/count"]) {
      expect((await call(request, "GET", url, { cookie: asCookie(token) })).status(), `${kind} (cookie) ${url}`).toBe(401);
      expect((await call(request, "GET", url, { authorization: `Bearer ${token}` })).status(), `${kind} (cabecera) ${url}`).toBe(401);
    }
    // Una página de la cuenta manda a ingresar.
    const profile = await call(request, "GET", "/es/perfil", { cookie: asCookie(token) });
    expect(profile.status(), `${kind} /es/perfil`).toBe(307);
    expect(profile.headers().location).toContain("/es/ingresar");
  }
});

test("9) adivinar el código del email: después de 5 equivocados, ni el correcto sirve por 15 minutos", async ({ page }) => {
  test.skip(Boolean(process.env.E2E_BASE_URL), LOCAL_ONLY);
  const email = uniqueEmail("adivina");
  await createUserWithPassword(email, "Frase-de-prueba-2026");
  await page.goto("/es/recuperar-contrasena");
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("button", { name: "Enviarme el código" }).click();
  await expect(page.getByRole("heading", { name: "Revisá tu email" })).toBeFocused();

  for (let attempt = 0; attempt < 5; attempt++) {
    await page.getByLabel("Código de 6 dígitos").fill(String(100_000 + attempt));
    await fillNewPassword(page, "Mi-Nueva-Frase-2026");
    await page.getByRole("button", { name: "Guardar la contraseña" }).click();
    // El campo se vacía cuando llega la respuesta: recién ahí el siguiente intento.
    await expect(page.getByLabel("Código de 6 dígitos")).toHaveValue("");
    await expect(page.getByText("El código no es correcto o ya venció")).toBeVisible();
  }
  // El código correcto (uno nuevo, sin mandar otro email): igual hay que esperar.
  const { data, error } = await admin.auth.admin.generateLink({ type: "recovery", email });
  if (error) throw error;
  await page.getByLabel("Código de 6 dígitos").fill(data.properties.email_otp);
  await fillNewPassword(page, "Mi-Nueva-Frase-2026");
  await page.getByRole("button", { name: "Guardar la contraseña" }).click();
  await expect(page.getByText(/Esperá 15 minutos/)).toBeVisible();
  await expect(page).toHaveURL(/\/es\/recuperar-contrasena/);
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

test("11) inyección donde va un identificador: nunca un error del servidor ni una espera", async ({ request, browser }) => {
  // Sin sesión las páginas de detalle cortan en el salto a ingresar; con sesión llegan a la consulta: se prueban las dos.
  const reader = await (await browser.newContext()).newPage();
  await signInAsReader(reader);
  const payloads = ["' or '1'='1", '{"$ne":null}', "1;select pg_sleep(5)--", "../../etc/passwd", "%00", "<script>alert(1)</script>", "a".repeat(3000)];
  const routes = ["/es/empleos/", "/es/empresas/", "/en/jobs/", "/api/jobs/{}/apply", "/api/jobs/{}/view", "/api/applications/{}/cv", "/api/me/messages/{}", "/api/emojibase/{}/data.json"];
  for (const payload of payloads) {
    const id = encodeURIComponent(payload);
    for (const route of routes) {
      const url = route.includes("{}") ? route.replace("{}", id) : `${route}${id}`;
      for (const client of [request, reader.request]) {
        const started = Date.now();
        const response = await call(client, url.includes("/view") ? "POST" : "GET", url);
        expect(response.status(), `${url}`).toBeLessThan(500);
        expect(Date.now() - started, `${url} tardó`).toBeLessThan(4_000);
      }
    }
  }
});

const TRICKY_NEXTS = [
  "https://evil.example.com",
  "//evil.example.com",
  "/\\evil.example.com",
  "\\\\evil.example.com",
  "/%2F%2Fevil.example.com",
  "https:evil.example.com",
  "/es@evil.example.com",
  "/es#@evil.example.com",
  "javascript:alert(1)",
  "/es/../\\/evil.example.com",
  "/\t/evil.example.com",
  "/\n/evil.example.com",
  "/%09/evil.example.com",
  // Segmentos de punto: al normalizar quedaban "//evil.example.com".
  "/.//evil.example.com",
  "/es/..//evil.example.com",
  "/%2e//evil.example.com",
  "/es/%2e%2e//evil.example.com",
];

/** Un destino seguro: una ruta de este sitio ("/algo"), nunca "//host" ni "/\host". */
const isLocalPath = (value: string) => /^\/(?![/\\])/.test(value) && new URL(value, ORIGIN).origin === ORIGIN;

test("21) las redirecciones del ingreso nunca llevan a otro sitio, ni con un link válido", async ({ request }) => {
  test.skip(Boolean(process.env.E2E_BASE_URL), LOCAL_ONLY);
  const email = uniqueEmail("redirige");
  await seedCandidate(email, "Rita Redirige");
  for (const next of TRICKY_NEXTS) {
    // Con un link mágico válido: el ingreso funciona y redirige a `next`… si es de este sitio.
    const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
    if (error) throw error;
    const params = new URLSearchParams({ token_hash: data.properties.hashed_token, type: "email", next });
    const response = await call(request, "GET", `/api/auth/confirm?${params}`);
    expect(response.status(), next).toBe(303);
    const location = response.headers().location ?? "";
    expect(new URL(location, ORIGIN).origin, `${next} → ${location}`).toBe(ORIGIN);
    expect(new URL(location, ORIGIN).pathname, `${next} → ${location}`).not.toMatch(/^\/ingresar|^\/es\/ingresar/);
  }
});

test("21) con un link vencido o inventado, el `next` que viaja al ingreso ya es seguro", async ({ request }) => {
  for (const next of TRICKY_NEXTS) {
    for (const route of [`/api/auth/confirm?token_hash=falso&next=${encodeURIComponent(next)}`, `/api/auth/callback?code=falso&next=${encodeURIComponent(next)}`]) {
      const response: APIResponse = await call(request, "GET", route);
      const location = new URL(response.headers().location ?? "", ORIGIN);
      expect(location.origin, route).toBe(ORIGIN);
      const carried = location.searchParams.get("next") ?? "/";
      expect(isLocalPath(carried), `${route} → next=${carried}`).toBe(true);
    }
  }
});
