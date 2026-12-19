import {
  admin,
  expect,
  jobSlug,
  seedCandidate,
  seedCandidateWithPassword,
  seedCompanyWithJobs,
  signIn,
  signInWithPassword,
  test,
  uniqueEmail,
  waitForHydration,
} from "./support/fixtures";

// Quien no inició sesión ve las listas de empleos, empresas y publicaciones, pero no puede abrir el detalle ni postularse:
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

test("el enlace directo a un empleo, una empresa o una publicación pide ingresar, sin adelantar nada", async ({ request }) => {
  const title = `Secreto ${token()}`;
  const company = `Reservada ${token()}`;
  const companyId = await seedCompanyWithJobs(company, [{ title }]);
  const { data: row } = await admin.from("companies").select("slug").eq("id", companyId).single();
  const jobPath = `/es/empleos/${await jobSlug(title)}`;
  const postTitle = `Consejo ${token()}`;
  const postPath = `/es/publicaciones/${await seedPost(postTitle)}`;
  const companyPath = `/es/empresas/${row!.slug}`;

  for (const [path, motivo, secret] of [
    [jobPath, "job", title],
    [companyPath, "company", company],
    [postPath, "post", postTitle],
  ] as const) {
    // Sin seguir la redirección: la respuesta es solo un salto al ingreso, sin el contenido.
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(307);
    const location = response.headers()["location"] ?? "";
    expect(location, path).toContain("/es/ingresar");
    expect(location, path).toContain(`motivo=${motivo}`);
    expect(location, path).toContain(`next=${encodeURIComponent(path)}`);
    expect(await response.text(), path).not.toContain(secret);
  }
  // También en inglés.
  const english = await request.get(`/en/jobs/${await jobSlug(title)}`, { maxRedirects: 0 });
  expect(english.status()).toBe(307);
  expect(english.headers()["location"]).toContain("/en/sign-in");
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

test("con sesión, la tarjeta sí tiene postularse y el detalle se abre; postularse en el sitio original sin sesión no sale", async ({ page, request }) => {
  const title = `Abierto ${token()}`;
  await seedCompanyWithJobs("Abierta SA", [{ title }]);
  const slug = await jobSlug(title);
  const { data: job } = await admin.from("jobs").select("id").eq("slug", slug).single();

  // Sin sesión, la ruta de "Postularme en el sitio original" no cuenta clics ni manda afuera: vuelve al inicio.
  const out = await request.get(`/api/jobs/${job!.id}/apply`, { maxRedirects: 0 });
  expect(out.status()).toBe(303);
  expect(out.headers()["location"] ?? "").not.toMatch(/^https:\/\/(?!127\.0\.0\.1)/);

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

test("el mapa del sitio ya no lista los detalles, pero sí las páginas de listas", async ({ request }) => {
  const title = `Mapa ${token()}`;
  await seedCompanyWithJobs("Mapa SA", [{ title }]);
  const slug = await jobSlug(title);
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).not.toContain(`/empleos/${slug}`);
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
