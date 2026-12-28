import { createClient } from "@supabase/supabase-js";
import {
  admin,
  chooseArea,
  codeFromEmail,
  createUserWithPassword,
  expect,
  expectNoA11yViolations,
  fillNewPassword,
  fillPersonName,
  jobSlug,
  seedCandidate,
  seedCandidateWithPassword,
  seedCompanyWithJobs,
  signIn,
  signInAsReader,
  signInWithPassword,
  test,
  uniqueEmail,
  waitForHydration,
} from "./support/fixtures";

// Quien no inició sesión ve las listas de empleos, empresas y publicaciones (y las tarjetas de Talento), pero no puede abrir el detalle ni postularse:
// tocar una tarjeta (o abrir un enlace directo) lleva a ingresar y, al entrar, vuelve a esa página. Me gusta y guardar
// quedan visibles y llevan a ingresar.

const token = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const PASSWORD = "Frase-De-La-Candidata-1";

async function seedPost(title: string) {
  const email = uniqueEmail("autora");
  const authorId = await seedCandidate(email);
  const slug = `post-${token()}`;
  const { error } = await admin.from("posts").insert({ author_id: authorId, slug, title, body: "Un cuerpo con suficiente texto para publicar." });
  if (error) throw error;
  return slug;
}

// Un perfil con su dirección: público por defecto; también «solo empresas» u oculto, y con titular si se quiere.
async function seedProfile(name: string, { visibility = "public", headline }: { visibility?: "public" | "companies_only" | "hidden"; headline?: string } = {}) {
  const userId = await seedCandidate(uniqueEmail("perfil"), name);
  const { data, error } = await admin
    .from("candidates")
    .update({ visibility, ...(headline && { headline }) })
    .eq("user_id", userId)
    .select("slug")
    .single();
  if (error) throw error;
  return data.slug;
}

// Un perfil público, con su dirección.
const seedPublicProfile = (name: string) => seedProfile(name);

test("un visitante ve la tarjeta del empleo sin el botón de postularse; tocarla lo lleva a ingresar y vuelve", async ({ page }) => {
  const title = `Cerrado ${token()}`;
  await seedCompanyWithJobs("Cerrada SA", [{ title }]);
  const slug = await jobSlug(title);
  const email = uniqueEmail("lectora");
  await seedCandidateWithPassword(email, PASSWORD, "Lía Lectora");

  await page.goto(`/es?q=${encodeURIComponent(title)}`);
  await waitForHydration(page);
  const card = page.getByRole("article").filter({ hasText: title });
  await expect(card).toBeVisible();
  // Postularse no se ve (ni la rápida ni la de afuera); guardar sí, y lleva a ingresar.
  await expect(card.getByRole("link", { name: /Postul/ })).toHaveCount(0);
  await expect(card.getByRole("button", { name: /Postul/ })).toHaveCount(0);
  await expect(card.getByRole("button", { name: `Ingresá para guardar ${title}` })).toBeVisible();

  await card.getByRole("link", { name: new RegExp(title) }).first().click();
  await expect(page).toHaveURL(/\/es\/ingresar\?next=.*motivo=job/);
  await expect(page.getByText("Ingresá o creá tu cuenta para ver este empleo.")).toBeVisible();

  await signInWithPassword(page, email, PASSWORD);
  await page.waitForURL(new RegExp(`/es/empleos/${slug}`));
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
});

test("el enlace directo a un empleo, una empresa, una publicación o un perfil pide ingresar, sin adelantar nada", async ({ request }) => {
  const title = `Secreto ${token()}`;
  const company = `Reservada ${token()}`;
  const companyId = await seedCompanyWithJobs(company, [{ title }]);
  const { data: row } = await admin.from("companies").select("slug").eq("id", companyId).single();
  const jobPath = `/es/empleos/${await jobSlug(title)}`;
  const postTitle = `Consejo ${token()}`;
  const postPath = `/es/publicaciones/${await seedPost(postTitle)}`;
  const companyPath = `/es/empresas/${row!.slug}`;
  // Un perfil público (el más expuesto antes de esta barrera): tampoco se adelanta el nombre ni el titular.
  // Y los que no son públicos («solo empresas» y oculto): la barrera es la misma, no distingue por visibilidad.
  const personName = `Persona Pública ${token()}`;
  const personHeadline = `Titular Público ${token()}`;
  const profilePath = `/es/p/${await seedProfile(personName, { headline: personHeadline })}`;
  const companiesOnlyName = `Persona Reservada ${token()}`;
  const companiesOnlyHeadline = `Titular Reservado ${token()}`;
  const companiesOnlyPath = `/es/p/${await seedProfile(companiesOnlyName, { visibility: "companies_only", headline: companiesOnlyHeadline })}`;
  const hiddenName = `Persona Oculta ${token()}`;
  const hiddenHeadline = `Titular Oculto ${token()}`;
  const hiddenPath = `/es/p/${await seedProfile(hiddenName, { visibility: "hidden", headline: hiddenHeadline })}`;

  for (const [path, motivo, secrets] of [
    [jobPath, "job", [title]],
    [companyPath, "company", [company]],
    [postPath, "post", [postTitle]],
    [profilePath, "profile", [personName, personHeadline]],
    [companiesOnlyPath, "profile", [companiesOnlyName, companiesOnlyHeadline]],
    [hiddenPath, "profile", [hiddenName, hiddenHeadline]],
  ] as const) {
    // Sin seguir la redirección: la respuesta es solo un salto al ingreso, sin el contenido.
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(307);
    const location = response.headers()["location"] ?? "";
    expect(location, path).toContain("/es/ingresar");
    expect(location, path).toContain(`motivo=${motivo}`);
    expect(location, path).toContain(`next=${encodeURIComponent(path)}`);
    const body = await response.text();
    for (const secret of secrets) expect(body, path).not.toContain(secret);
  }
  // Exista o no, la respuesta es la misma (307 a ingresar): un 404 solo para lo que no existe dejaría enumerar contenido.
  for (const [prefix, motivo] of [["empleos", "job"], ["empresas", "company"], ["publicaciones", "post"], ["p", "profile"]] as const) {
    const missing = await request.get(`/es/${prefix}/no-existe-${token()}`, { maxRedirects: 0 });
    expect(missing.status(), prefix).toBe(307);
    expect(missing.headers()["location"] ?? "", prefix).toContain(`motivo=${motivo}`);
  }
  // También en inglés.
  const english = await request.get(`/en/jobs/${await jobSlug(title)}`, { maxRedirects: 0 });
  expect(english.status()).toBe(307);
  expect(english.headers()["location"]).toContain("/en/sign-in");
  const englishProfilePath = profilePath.replace("/es/", "/en/");
  const englishProfile = await request.get(englishProfilePath, { maxRedirects: 0 });
  expect(englishProfile.status()).toBe(307);
  const englishLocation = englishProfile.headers()["location"] ?? "";
  expect(englishLocation).toContain("/en/sign-in");
  expect(englishLocation).toContain("motivo=profile");
  expect(englishLocation).toContain(`next=${encodeURIComponent(englishProfilePath)}`);
  expect(await englishProfile.text()).not.toContain(personName);
});

test("Talento: un visitante toca la tarjeta de un perfil, va a ingresar y al entrar vuelve a ese perfil", async ({ page }) => {
  const word = token();
  const name = `Perfil ${word}`;
  const slug = await seedPublicProfile(name);
  const email = uniqueEmail("lectora");
  await seedCandidateWithPassword(email, PASSWORD, "Lía Lectora");

  await page.goto(`/es/talento?q=${word}`);
  await waitForHydration(page);
  const card = page.getByRole("article", { name });
  await expect(card).toBeVisible();
  await card.getByRole("link", { name }).click();
  await expect(page).toHaveURL(/\/es\/ingresar\?next=.*motivo=profile/);
  await expect(page.getByText("Ingresá o creá tu cuenta para ver este perfil.")).toBeVisible();
  // El aviso nuevo del perfil también cumple accesibilidad (contraste, roles, nombres).
  await expectNoA11yViolations(page);
  // Todavía no se ve el perfil (por rol: la pantalla anterior, con la tarjeta, queda guardada oculta).
  await expect(page.getByRole("heading", { level: 1, name })).toHaveCount(0);

  await signInWithPassword(page, email, PASSWORD);
  await page.waitForURL(new RegExp(`/es/p/${slug}$`));
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
});

test("si crea la cuenta desde un perfil, al terminar el alta vuelve a ese perfil", async ({ page }) => {
  const name = `Perfil ${token()}`;
  const slug = await seedPublicProfile(name);

  await page.goto(`/es/p/${slug}`);
  await expect(page).toHaveURL(/\/es\/ingresar\?next=.*motivo=profile/);
  await page.getByRole("link", { name: "Creá tu cuenta" }).click();
  await page.getByRole("link", { name: /Busco trabajo/ }).click();
  await expect(page).toHaveURL(/motivo=profile/);

  const email = uniqueEmail("registro-perfil");
  const created = new Date(Date.now() - 1000);
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await fillNewPassword(page, "Frase-Del-Perfil-1");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await page.getByLabel("Código de 6 dígitos").fill(await codeFromEmail(email, /confirmar el email/, created));
  await page.getByRole("button", { name: "Confirmar" }).click();

  await expect(page).toHaveURL(/\/es\/bienvenida\?role=candidate/);
  await fillPersonName(page, "Rita Registro");
  await page.getByLabel(/Titular/).fill("Data Analyst Jr");
  await chooseArea(page, "Datos y analítica");
  await page.getByRole("button", { name: "Continuar" }).click();
  // Termina el alta y vuelve al perfil que quería ver (no al suyo).
  await page.waitForURL(new RegExp(`/es/p/${slug}$`));
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
});

test("empresas y publicaciones: las tarjetas se ven, tocarlas lleva a ingresar y vuelve; me gusta sigue pidiendo ingresar", async ({ page }) => {
  const company = `Visible ${token()}`;
  const companyId = await seedCompanyWithJobs(company, [{ title: `Oferta de ${company}` }]);
  const { data: row } = await admin.from("companies").select("slug").eq("id", companyId).single();
  const postTitle = `Consejo ${token()}`;
  await seedPost(postTitle);
  const email = uniqueEmail("lectora");
  await seedCandidateWithPassword(email, PASSWORD, "Lía Lectora");

  await page.goto(`/es/empresas?q=${encodeURIComponent(company)}`);
  await waitForHydration(page);
  const card = page.getByRole("article").filter({ hasText: company });
  await expect(card.getByRole("button", { name: `Ingresá para darle me gusta a ${company}` })).toBeVisible();
  await card.getByRole("link", { name: new RegExp(company) }).first().click();
  await expect(page).toHaveURL(/\/es\/ingresar\?next=.*motivo=company/);
  await expect(page.getByText("Ingresá o creá tu cuenta para ver esta empresa.")).toBeVisible();
  await signInWithPassword(page, email, PASSWORD);
  await page.waitForURL(new RegExp(`/es/empresas/${row!.slug}`));
  await expect(page.getByRole("heading", { level: 1, name: company })).toBeVisible();

  // Publicaciones: la lista se ve; la tarjeta lleva a ingresar.
  await page.context().clearCookies();
  await page.goto("/es/publicaciones");
  await waitForHydration(page);
  const post = page.getByRole("article").filter({ hasText: postTitle });
  await expect(post).toBeVisible();
  await post.getByRole("link", { name: new RegExp(postTitle) }).first().click();
  await expect(page).toHaveURL(/\/es\/ingresar\?next=.*motivo=post/);
  await expect(page.getByText("Ingresá o creá tu cuenta para ver esta publicación.")).toBeVisible();
});

test("con sesión, la tarjeta sí tiene postularse y el detalle se abre", async ({ page }) => {
  const title = `Abierto ${token()}`;
  await seedCompanyWithJobs("Abierta SA", [{ title }]);
  const slug = await jobSlug(title);

  const candidate = uniqueEmail("candidata");
  await seedCandidate(candidate);
  await signIn(page, candidate);
  await page.goto(`/es?q=${encodeURIComponent(title)}`);
  await waitForHydration(page);
  const card = page.getByRole("article").filter({ hasText: title });
  await expect(card.getByRole("button", { name: /Postulación rápida|Postul/ }).or(card.getByRole("link", { name: /Postul/ })).first()).toBeVisible();
  await page.goto(`/es/empleos/${slug}`);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
});

// Una cuenta que ya existe pero todavía no terminó el alta (entró con Google o GitHub, o dejó el email sin confirmar).
async function finishWelcome(page: import("@playwright/test").Page, fullName: string) {
  await page.getByLabel(/Busco trabajo/).check();
  await fillPersonName(page, fullName);
  await page.getByLabel(/Titular/).fill("Data Analyst Jr");
  await chooseArea(page, "Datos y analítica");
  await page.getByRole("button", { name: "Continuar" }).click();
}

test("quien ingresa por primera vez desde un perfil (Google, GitHub o un email por confirmar) completa el alta y vuelve a ese perfil", async ({ page }) => {
  const name = `Perfil ${token()}`;
  const slug = await seedPublicProfile(name);
  const email = uniqueEmail("sin-alta");
  await createUserWithPassword(email, PASSWORD);

  // El mismo camino que el ingreso con proveedor: sesión nueva, sin perfil, con `next` = el perfil.
  await signIn(page, email, `/es/p/${slug}`);
  await expect(page).toHaveURL(new RegExp(`/es/bienvenida\\?next=%2Fes%2Fp%2F${slug}$`));
  await finishWelcome(page, "Nuri Nueva");
  await page.waitForURL(new RegExp(`/es/p/${slug}$`));
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
});

test("con sesión pero sin el alta terminada, abrir un perfil lleva a la bienvenida y, al terminarla, vuelve a ese perfil", async ({ page }) => {
  const name = `Perfil ${token()}`;
  const slug = await seedPublicProfile(name);
  const email = uniqueEmail("sin-alta");
  await createUserWithPassword(email, PASSWORD);

  await signIn(page, email);
  await expect(page).toHaveURL("/es/bienvenida");
  await page.goto(`/es/p/${slug}`);
  await expect(page).toHaveURL(new RegExp(`/es/bienvenida\\?next=%2Fes%2Fp%2F${slug}$`));
  // No se adelanta nada del perfil.
  await expect(page.getByRole("heading", { level: 1, name })).toHaveCount(0);
  await finishWelcome(page, "Nuri Nueva");
  await page.waitForURL(new RegExp(`/es/p/${slug}$`));
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
});

test("con sesión pero sin el alta terminada, Ingresar y Registro llevan a la bienvenida con el destino y, al terminarla, vuelve ahí", async ({ page }) => {
  const name = `Perfil ${token()}`;
  const slug = await seedPublicProfile(name);
  const email = uniqueEmail("sin-alta");
  await createUserWithPassword(email, PASSWORD);
  await signIn(page, email);
  await expect(page).toHaveURL("/es/bienvenida");

  // Un enlace de ingreso o de registro con sesión abierta no pierde adónde se quería ir.
  await page.goto(`/es/ingresar?next=%2Fes%2Fp%2F${slug}`);
  await expect(page).toHaveURL(new RegExp(`/es/bienvenida\\?next=%2Fes%2Fp%2F${slug}$`));
  await page.goto(`/es/registro?role=candidate&next=%2Fes%2Fp%2F${slug}`);
  await expect(page).toHaveURL(new RegExp(`/es/bienvenida\\?next=%2Fes%2Fp%2F${slug}$`));

  await finishWelcome(page, "Nuri Nueva");
  await page.waitForURL(new RegExp(`/es/p/${slug}$`));
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
});

test("con sesión pero sin el alta terminada, Ingresar y Registro no recuerdan el inicio ni una ruta de la API", async ({ page }) => {
  const email = uniqueEmail("sin-alta");
  await createUserWithPassword(email, PASSWORD);
  await signIn(page, email);

  // El inicio es el destino por defecto y una ruta de la API (aceptar una invitación, confirmar un enlace) nunca se dispara desde un enlace de ingreso.
  for (const next of ["%2Fes", "%2F", "%2Fapi%2Fauth%2Fconfirm%3Ftoken_hash%3Dabc", "%2Fapi%2Fteam%2Faccept%3Ftoken%3Dabc", "%2F%2561pi%2Fteam%2Faccept%3Ftoken%3Dabc"]) {
    for (const entry of ["ingresar", "registro?role=candidate&"]) {
      await page.goto(`/es/${entry}${entry.endsWith("&") ? "" : "?"}next=${next}`);
      await expect(page, `${entry} con next=${next}`).toHaveURL("/es/bienvenida");
    }
  }
});

test("la bienvenida no lleva a una ruta de la API al terminar el alta, ni siquiera si el enlace la trae", async ({ page }) => {
  const email = uniqueEmail("sin-alta");
  await createUserWithPassword(email, PASSWORD);
  await signIn(page, email);

  // Un enlace con la bienvenida y, adentro, una ruta de la API (la regla de «solo páginas» no se salta anidándola).
  await page.goto("/es/bienvenida?next=%2Fapi%2Fauth%2Fconfirm%3Ftoken_hash%3Dabc%26type%3Demail");
  await finishWelcome(page, "Nuri Nueva");
  await page.waitForURL("/es/perfil");
});

test("con la clave pública de la API, un visitante no lee perfiles de personas, ni siquiera los públicos", async () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  expect(key, "falta la clave pública en el entorno de los tests").toBeTruthy();
  const visitor = createClient(url, key!, { auth: { persistSession: false, autoRefreshToken: false } });
  const name = `Perfil ${token()}`;
  const slug = await seedPublicProfile(name);

  // Lo que la página ya no entrega a un visitante, la base tampoco: nada de perfiles (nombre, historial, estudios, logros…).
  for (const table of [
    "candidates",
    "candidate_skills",
    "candidate_experiences",
    "candidate_education",
    "candidate_certifications",
    "candidate_projects",
    "candidate_achievements",
    "people",
  ] as const) {
    const { data, error } = await visitor.from(table).select("*").limit(1);
    expect(error?.code, `${table} debería negar el permiso`).toBe("42501");
    expect(data, table).toBeNull();
  }
  const lookup = await visitor.rpc("visible_candidate_id", { p_slug: slug });
  expect(lookup.error?.code).toBe("42501");
  expect(JSON.stringify(lookup)).not.toContain(name);

  // Lo público de siempre sigue a la vista: las empresas se listan.
  const companies = await visitor.from("companies").select("id").limit(1);
  expect(companies.error).toBeNull();
});

test("el mapa del sitio ya no lista los detalles (ni los perfiles públicos), pero sí las páginas de listas", async ({ request }) => {
  const title = `Mapa ${token()}`;
  await seedCompanyWithJobs("Mapa SA", [{ title }]);
  const slug = await jobSlug(title);
  const profileSlug = await seedPublicProfile(`Perfil ${token()}`);
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).not.toContain(`/empleos/${slug}`);
  expect(sitemap).not.toContain(profileSlug);
  expect(sitemap).not.toContain("/p/");
  expect(sitemap).not.toMatch(/\/es\/empresas\/[^<]/);
  expect(sitemap).not.toMatch(/\/es\/publicaciones\/[^<]/);
  expect(sitemap).toContain("/es/empresas</loc>");
  expect(sitemap).toContain("/es/publicaciones</loc>");
});

test("con la sesión abierta, 'ingresar' vuelve a la página pedida, pero nunca a una ruta de API", async ({ page }) => {
  const email = uniqueEmail("ya-adentro");
  await seedCandidate(email);
  await signIn(page, email);
  await page.goto("/es/ingresar?next=%2Fes%2Fguardados");
  await expect(page).toHaveURL(/\/es\/guardados$/);
  // Una ruta /api/ (por ejemplo, aceptar una invitación) no se dispara desde un enlace de ingreso.
  await page.goto("/es/ingresar?next=%2Fapi%2Fteam%2Faccept%3Ftoken%3Dx");
  await expect(page).toHaveURL(/\/es$/);
  await page.goto("/es/ingresar?next=https%3A%2F%2Fexample.com");
  await expect(page).toHaveURL(/\/es$/);
});

test("quien no ingresó no suma vistas ni clics de «Postularme» en el sitio original; quien sí, sí", async ({ page, request }) => {
  const title = `Con enlace ${token()}`;
  const destination = `https://ejemplo.test/empleos/${token()}`;
  await seedCompanyWithJobs("Enlace SA", [{ title }]);
  const { data: job } = await admin.from("jobs").select("id").eq("slug", await jobSlug(title)).single();
  // Una oferta de otro sitio: sin este enlace, la ruta mandaría al inicio con o sin sesión y el test no probaría nada.
  await admin.from("jobs").update({ external_url: destination }).eq("id", job!.id);
  // Un navegador común (los pedidos de robots no cuentan ni con sesión).
  const headers = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36" };
  const views = async () => {
    const { data } = await admin.from("job_view_days").select("views").eq("job_id", job!.id);
    return (data ?? []).reduce((total, day) => total + day.views, 0);
  };
  const clicks = async () => (await admin.from("external_apply_clicks").select("id", { count: "exact", head: true }).eq("job_id", job!.id)).count;

  // Sin sesión: la vista no se cuenta y la ruta de postularse vuelve al inicio, sin clic ni salida.
  expect((await request.post(`/api/jobs/${job!.id}/view`, { headers })).status()).toBe(204);
  const out = await request.get(`/api/jobs/${job!.id}/apply`, { headers, maxRedirects: 0 });
  expect(out.status()).toBe(303);
  expect(new URL(out.headers()["location"] ?? "", "http://x").pathname).toBe("/");
  expect(out.headers()["location"]).not.toContain("ejemplo.test");
  expect(await views()).toBe(0);
  expect(await clicks()).toBe(0);

  // Con sesión (control: si esto no cuenta, lo de arriba no probaría nada).
  await signInAsReader(page);
  expect((await page.request.post(`/api/jobs/${job!.id}/view`, { headers })).status()).toBe(204);
  const inside = await page.request.get(`/api/jobs/${job!.id}/apply`, { headers, maxRedirects: 0 });
  expect(inside.status()).toBe(303);
  expect(inside.headers()["location"]).toBe(destination);
  expect(await views()).toBe(1);
  expect(await clicks()).toBe(1);
});

test("«Creá tu cuenta» desde el aviso mantiene el motivo en los dos pasos del registro", async ({ page }) => {
  await page.goto("/es/ingresar?next=%2Fes%2Fempleos%2Fejemplo&motivo=job");
  await expect(page.getByText("Ingresá o creá tu cuenta para ver este empleo.")).toBeVisible();
  await page.getByRole("link", { name: "Creá tu cuenta" }).click();
  await expect(page).toHaveURL(/\/es\/registro\?.*motivo=job/);
  // Por rol (no por texto): la pantalla anterior queda guardada oculta, con su propio aviso.
  await expect(page.getByRole("status").filter({ hasText: "Ingresá o creá tu cuenta para ver este empleo." })).toBeVisible();

  await page.getByRole("link", { name: /Busco trabajo/ }).click();
  await expect(page).toHaveURL(/role=candidate/);
  await expect(page).toHaveURL(/motivo=job/);
  // Por rol (no por texto): la pantalla anterior queda guardada oculta, con su propio aviso.
  await expect(page.getByRole("status").filter({ hasText: "Ingresá o creá tu cuenta para ver este empleo." })).toBeVisible();
  // Cambiar el rol no pierde el motivo.
  await page.getByRole("link", { name: "Cambiar" }).click();
  await expect(page).toHaveURL(/motivo=job/);
  // «¿Ya tenés cuenta? Ingresá» tampoco pierde adónde volver ni el motivo.
  await page.getByRole("link", { name: "Ingresá", exact: true }).click();
  await expect(page).toHaveURL(/\/es\/ingresar\?.*next=%2Fes%2Fempleos%2Fejemplo/);
  await expect(page).toHaveURL(/motivo=job/);
});
