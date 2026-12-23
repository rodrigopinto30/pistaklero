import {
  admin,
  confirmDialog,
  emailOf,
  expect,
  expectNoA11yViolations,
  expectToast,
  onboardAsCandidate,
  publishJobFor,
  reportJobAs,
  seedCandidate,
  seedCompanyWithJobs,
  signIn,
  signInAsAdmin,
  signInAsReadyCandidate,
  test,
  uniqueEmail,
} from "./support/fixtures";
import type { Browser } from "@playwright/test";

/**
 * Lo que ve "el público" en un detalle: una candidata con sesión (los detalles son solo con sesión; un visitante
 * anónimo solo ve el ingreso). Sirve para comprobar qué está oculto (404) y qué no (200).
 */
async function publicReader(browser: Browser) {
  const reader = await (await browser.newContext()).newPage();
  const email = uniqueEmail("publico");
  await seedCandidate(email);
  await signIn(reader, email);
  return reader;
}

test("tres reportes ocultan una oferta y el admin la revisa", async ({ page, browser }) => {
  const companyName = `Sospechosa ${Date.now()}`;
  await seedCompanyWithJobs(companyName, []);
  const title = `Gana dinero fácil ${Date.now().toString(36)}`;
  const job = await publishJobFor(companyName, title);
  await reportJobAs(job.id, "scam");
  await reportJobAs(job.id, "fake");

  // El tercer reporte, desde la interfaz
  await signIn(page, uniqueEmail("vigilante"));
  await onboardAsCandidate(page);
  await page.goto(`/es/empleos/${job.slug}`);
  await page.getByText("Reportar esta oferta").click();
  await page.getByLabel(/Parece una estafa/).check();
  await page.getByLabel(/Contanos más/).fill("Piden una transferencia para empezar.");
  await page.getByRole("button", { name: "Enviar reporte" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Gracias por avisar" })).toBeVisible();

  const visitor = await publicReader(browser);
  expect((await visitor.goto(`/es/empleos/${job.slug}`))?.status()).toBe(404);

  // El admin la revisa y descarta los reportes
  const adminPage = await (await browser.newContext()).newPage();
  await signInAsAdmin(adminPage);
  await adminPage.goto("/es/admin");
  const reports = adminPage.getByRole("region", { name: "Reportes abiertos" });
  const report = reports.getByRole("listitem").filter({ hasText: title });
  // También figura en "Ofertas ocultas" (se ocultó sola con 3 reportes).
  await expect(adminPage.getByRole("region", { name: "Ofertas ocultas" }).getByRole("link", { name: title })).toBeVisible();
  await expect(report).toContainText("3 reportes");
  await expect(report).toContainText("Piden una transferencia para empezar.");
  await expectNoA11yViolations(adminPage);
  await report.getByRole("button", { name: `Descartar reportes: ${title}` }).click();
  await expect(reports.getByRole("listitem").filter({ hasText: title })).toHaveCount(0);
  await expect(adminPage.getByRole("region", { name: "Ofertas ocultas" }).getByRole("link", { name: title })).toHaveCount(0);
  expect((await visitor.goto(`/es/empleos/${job.slug}`))?.status()).toBe(200);

  // Suspender la empresa oculta sus ofertas
  await adminPage.getByLabel("Nombre de la empresa").fill(companyName);
  await adminPage.getByRole("region", { name: "Empresas" }).getByRole("button", { name: "Buscar" }).click();
  await adminPage.getByRole("button", { name: `Suspender: ${companyName}` }).click();
  await expect(adminPage.getByRole("button", { name: `Reactivar: ${companyName}` })).toBeVisible();
  expect((await visitor.goto(`/es/empleos/${job.slug}`))?.status()).toBe(404);
  await adminPage.getByRole("button", { name: `Reactivar: ${companyName}` }).click();
  await expect(adminPage.getByRole("button", { name: `Suspender: ${companyName}` })).toBeVisible();
  expect((await visitor.goto(`/es/empleos/${job.slug}`))?.status()).toBe(200);
});

test("una cuenta suspendida ve el aviso", async ({ browser }) => {
  const candidate = await (await browser.newContext()).newPage();
  const candidateId = await signIn(candidate, uniqueEmail("suspendida"));
  await onboardAsCandidate(candidate);
  const email = await emailOf(candidateId);

  const adminPage = await (await browser.newContext()).newPage();
  await signInAsAdmin(adminPage);
  await adminPage.goto(`/es/admin?cuenta=${encodeURIComponent(email)}`);
  await adminPage.getByRole("button", { name: `Suspender: ${email}` }).click();
  await expect(adminPage.getByRole("button", { name: `Reactivar: ${email}` })).toBeVisible();

  await candidate.reload();
  await expect(candidate.getByRole("alert").filter({ hasText: "Tu cuenta está suspendida" })).toBeVisible();
});

test("una cuenta que no es admin no entra al panel de admin", async ({ page }) => {
  await signIn(page, uniqueEmail("curiosa"));
  await onboardAsCandidate(page);
  await page.goto("/es/admin");
  await expect(page).toHaveURL("/es");
});

test("el admin modera desde cada página: oferta, publicación, empresa y perfil", async ({ page, browser }) => {
  // Recorre cuatro páginas con varias acciones cada una: acá tarda ~40 s de los 60 s, y en el CI (más lento)
  // se quedaba sin tiempo. Se triplica el límite en lugar de partir el recorrido.
  test.slow();
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const companyName = `Moderable ${run}`;
  const companyId = await seedCompanyWithJobs(companyName, []);
  const { data: company } = await admin.from("companies").select("slug").eq("id", companyId).single();
  const title = `Oferta dudosa ${run}`;
  const job = await publishJobFor(companyName, title);
  const scam = await publishJobFor(companyName, `Estafa ${run}`);

  // Una candidata con una publicación.
  const candidate = await (await browser.newContext()).newPage();
  const candidateId = await signInAsReadyCandidate(candidate, `Cata Moderada${run}`);
  const { data: profile } = await admin.from("candidates").select("slug").eq("user_id", candidateId).single();
  const { data: post } = await admin
    .from("posts")
    .insert({ author_id: candidateId, slug: `post-moderable-${run}`, title: `Publicación ${run}`, body: "Un cuerpo con suficiente texto para publicar." })
    .select("slug")
    .single();
  // Quien no es admin no ve la barra.
  await candidate.goto(`/es/empleos/${job.slug}`);
  await expect(candidate.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(candidate.getByRole("region", { name: "Moderación" })).toHaveCount(0);

  const visitor = await publicReader(browser);
  await signInAsAdmin(page);
  const bar = page.getByRole("region", { name: "Moderación" });

  // Oferta: ocultarla desde su página; queda en "Ofertas ocultas" del panel y se vuelve a publicar desde ahí.
  await page.goto(`/es/empleos/${job.slug}`);
  await expectNoA11yViolations(page);
  await bar.getByRole("button", { name: "Ocultar" }).click();
  await confirmDialog(page, "Sí, ocultar");
  await expectToast(page, "Oferta oculta: el público ya no la ve.");
  await expect(bar).toContainText("Oferta oculta: el público no la ve.");
  expect((await visitor.goto(`/es/empleos/${job.slug}`))?.status()).toBe(404);
  await page.goto("/es/admin");
  await page.getByRole("button", { name: `Volver a publicar: ${title}` }).click();
  await expectToast(page, "La oferta ya no está oculta.");
  await expect(page.getByRole("button", { name: `Volver a publicar: ${title}` })).toHaveCount(0);
  expect((await visitor.goto(`/es/empleos/${job.slug}`))?.status()).toBe(200);

  // Borrar cualquier oferta (no solo borradores): vuelve al panel.
  await page.goto(`/es/empleos/${scam.slug}`);
  await bar.getByRole("button", { name: "Borrar" }).click();
  await confirmDialog(page, "Sí, borrar");
  await page.waitForURL(/\/es\/admin$/);
  expect((await visitor.goto(`/es/empleos/${scam.slug}`))?.status()).toBe(404);

  // Publicación: ocultar y volver a publicar.
  await page.goto(`/es/publicaciones/${post!.slug}`);
  await bar.getByRole("button", { name: "Ocultar" }).click();
  await confirmDialog(page, "Sí, ocultar");
  await expectToast(page, "Publicación oculta: el público ya no la ve.");
  expect((await visitor.goto(`/es/publicaciones/${post!.slug}`))?.status()).toBe(404);
  await bar.getByRole("button", { name: "Volver a publicar" }).click();
  await expect(bar.getByRole("button", { name: "Ocultar" })).toBeVisible();
  expect((await visitor.goto(`/es/publicaciones/${post!.slug}`))?.status()).toBe(200);

  // Empresa: suspenderla oculta su página.
  await page.goto(`/es/empresas/${company!.slug}`);
  await bar.getByRole("button", { name: "Suspender" }).click();
  await confirmDialog(page, "Sí, suspender");
  await expectToast(page, "Empresa suspendida.");
  expect((await visitor.goto(`/es/empresas/${company!.slug}`))?.status()).toBe(404);
  await bar.getByRole("button", { name: "Reactivar" }).click();
  await expectToast(page, "Empresa reactivada.");
  expect((await visitor.goto(`/es/empresas/${company!.slug}`))?.status()).toBe(200);

  // Perfil: suspender la cuenta.
  await page.goto(`/es/p/${profile!.slug}`);
  await bar.getByRole("button", { name: "Suspender" }).click();
  await confirmDialog(page, "Sí, suspender");
  await expect(bar).toContainText("Cuenta suspendida: no puede ingresar.");
  await candidate.reload();
  await expect(candidate.getByRole("alert").filter({ hasText: "Tu cuenta está suspendida" })).toBeVisible();
  await bar.getByRole("button", { name: "Reactivar" }).click();
  await expectToast(page, "Cuenta reactivada.");
});

test("el admin borra cuentas desde el perfil o desde el panel, pero no la de otro admin", async ({ page, browser }) => {
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const candidate = await (await browser.newContext()).newPage();
  const candidateId = await signInAsReadyCandidate(candidate, `Bruna Borrable${run}`);
  const candidateEmail = await emailOf(candidateId);
  const { data: profile } = await admin.from("candidates").select("slug").eq("user_id", candidateId).single();
  const otherEmail = uniqueEmail("borrable");
  const otherId = await seedCandidate(otherEmail, `Otra Borrable${run}`);
  const otherAdmin = await (await browser.newContext()).newPage();
  const { email: otherAdminEmail } = await signInAsAdmin(otherAdmin);

  await signInAsAdmin(page);

  // Desde el perfil: la cuenta se borra con todos sus datos y vuelve al panel.
  await page.goto(`/es/p/${profile!.slug}`);
  await page.getByRole("region", { name: "Moderación" }).getByRole("button", { name: "Borrar cuenta" }).click();
  await confirmDialog(page, "Sí, borrar");
  await page.waitForURL(/\/es\/admin$/);
  await expectToast(page, "Cuenta borrada, con todos sus datos.");
  expect((await admin.auth.admin.getUserById(candidateId)).data.user).toBeNull();
  expect((await admin.from("candidates").select("user_id").eq("user_id", candidateId)).data).toEqual([]);
  const { data: audit } = await admin.from("audit_log").select("action, metadata").eq("target_id", candidateId);
  expect(audit).toEqual([{ action: "user.deleted", metadata: { email: candidateEmail, role: "candidate" } }]);

  // Desde el panel.
  await page.goto(`/es/admin?cuenta=${encodeURIComponent(otherEmail)}`);
  await page.getByRole("button", { name: `Borrar: ${otherEmail}` }).click();
  await confirmDialog(page, "Sí, borrar");
  await expectToast(page, "Cuenta borrada, con todos sus datos.");
  expect((await admin.auth.admin.getUserById(otherId)).data.user).toBeNull();

  // A otro admin no se lo borra (se lo suspende, si hace falta).
  await page.goto(`/es/admin?cuenta=${encodeURIComponent(otherAdminEmail)}`);
  await expect(page.getByRole("region", { name: "Cuentas" }).getByText(otherAdminEmail)).toBeVisible();
  await expect(page.getByRole("button", { name: `Borrar: ${otherAdminEmail}` })).toHaveCount(0);
});

test("el historial muestra quién moderó qué y cuándo, con filtros", async ({ page }) => {
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const companyName = `Historial ${run}`;
  await seedCompanyWithJobs(companyName, []);
  const title = `Oferta del historial ${run}`;
  const job = await publishJobFor(companyName, title);
  const { email } = await signInAsAdmin(page);

  // Ocultar la oferta y suspender la empresa.
  await page.goto(`/es/empleos/${job.slug}`);
  const bar = page.getByRole("region", { name: "Moderación" });
  await bar.getByRole("button", { name: "Ocultar" }).click();
  await confirmDialog(page, "Sí, ocultar");
  await expectToast(page, "Oferta oculta: el público ya no la ve.");
  await page.goto(`/es/admin?empresa=${encodeURIComponent(companyName)}`);
  await page.getByRole("button", { name: `Suspender: ${companyName}` }).click();
  await expectToast(page, "Empresa suspendida.");

  // El historial, desde el panel.
  await page.getByRole("link", { name: "Ver historial" }).click();
  await page.waitForURL(/\/es\/admin\/historial$/);
  const list = page.getByRole("list", { name: "Acciones de moderación" });
  const hidden = list.getByRole("listitem").filter({ hasText: `Ocultó la oferta ${title}` });
  await expect(hidden).toContainText(email);
  await expect(hidden.getByRole("link", { name: title })).toHaveAttribute("href", `/es/empleos/${job.slug}`);
  await expect(list.getByRole("listitem").filter({ hasText: `Suspendió la empresa ${companyName}` })).toBeVisible();
  await expectNoA11yViolations(page);

  // Filtrar: solo ofertas.
  await page.getByRole("navigation", { name: "Filtrar el historial" }).getByRole("link", { name: "Ofertas" }).click();
  await page.waitForURL(/tipo=ofertas/);
  await expect(list.getByRole("listitem").filter({ hasText: `Ocultó la oferta ${title}` })).toBeVisible();
  await expect(list.getByRole("listitem").filter({ hasText: companyName }).filter({ hasText: "Suspendió" })).toHaveCount(0);
});

test("un admin nombra a otro desde el panel: una cuenta con el registro completo sí, una con actividad no", async ({ page, browser }) => {
  // Quien va a administrar se registra entero (como candidata) y recién después se lo nombra.
  const newcomer = await (await browser.newContext()).newPage();
  const newcomerEmail = uniqueEmail("nuevo-admin");
  const newcomerId = await signIn(newcomer, newcomerEmail);
  await onboardAsCandidate(newcomer);
  // Otra cuenta que ya publicó algo.
  const active = await (await browser.newContext()).newPage();
  const activeId = await signInAsReadyCandidate(active, "Activa Publica");
  const activeEmail = await emailOf(activeId);
  await admin.from("posts").insert({ author_id: activeId, slug: `post-activa-${Date.now().toString(36)}`, title: "Una publicación", body: "Un cuerpo con suficiente texto para publicar." });

  const { email } = await signInAsAdmin(page);
  await page.goto("/es/admin");
  const admins = page.getByRole("region", { name: "Admins" });
  await expect(admins.getByRole("listitem").filter({ hasText: email })).toContainText("Vos");
  const field = admins.getByRole("textbox", { name: "Email de la cuenta nueva" });

  // Con actividad, no.
  await field.fill(activeEmail);
  await admins.getByRole("button", { name: "Nombrar admin" }).click();
  await expect(admins.getByRole("status")).toHaveText(
    "Esa cuenta ya tiene actividad (postulaciones, publicaciones, mensajes, ofertas o equipo). Para administrar, usá una cuenta recién registrada."
  );

  // Recién registrada (con la bienvenida completa), sí: deja de ser candidata y entra al panel.
  await field.fill(newcomerEmail);
  await admins.getByRole("button", { name: "Nombrar admin" }).click();
  await expect(admins.getByRole("status")).toHaveText(`Listo: ${newcomerEmail} ya es admin.`);
  await expect(admins.getByRole("listitem").filter({ hasText: newcomerEmail })).toBeVisible();
  await expectNoA11yViolations(page);
  expect((await admin.from("candidates").select("user_id").eq("user_id", newcomerId)).data).toEqual([]);
  await newcomer.goto("/es/admin");
  await expect(newcomer.getByRole("heading", { level: 1, name: "Administración" })).toBeVisible();

  // Se le quita el acceso suspendiéndolo.
  await admins.getByRole("button", { name: `Suspender: ${newcomerEmail}` }).click();
  await expectToast(page, "Cuenta suspendida.");
  await newcomer.goto("/es/admin");
  await expect(newcomer).toHaveURL("/es");
});
