import type { Page } from "@playwright/test";
import { admin, expect, onboardAsCompany, signIn, signInAsAdmin, test, uniqueEmail } from "./support/fixtures";
import { cutNetwork, delayNetwork, loseResponses } from "./support/network";

/*
 * El asistente de varias posiciones (el de las empresas y el del admin) vive en el navegador: lo generado por la IA
 * (que cuesta lecturas y tiene tope diario) y lo corregido a mano. Un corte de red no puede dejar «Siguiente»
 * deshabilitado para siempre ni sacar la pantalla de error de Next al confirmar: se avisa, se conserva todo y se reintenta.
 * Y como sin respuesta no se sabe si el servidor llegó a crear las ofertas, el aviso del último paso no afirma que no
 * se crearon: manda a mirar antes de reintentar (reintentar duplicaría las ofertas).
 *
 * La respuesta de Claude es fija (JOB_IMPORT_FAKE): tres posiciones para las empresas y dos para el admin, si el texto
 * dice «varias».
 */

const CHECK_FAILED = "No pudimos revisar esta posición. Revisá tu conexión o tu sesión y probá de nuevo.";
const UNCONFIRMED = "No sabemos si se crearon. Antes de reintentar, abrí Mis ofertas en otra pestaña y mirá cuáles ya están.";

const token = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Una empresa nueva con el asistente abierto en sus tres posiciones. */
async function openCompanyWizard(page: Page, run: string) {
  const companyName = `Sinred ${run}`;
  await signIn(page, uniqueEmail("rrhh", `sinred-${run}.com`));
  await onboardAsCompany(page, companyName, `sinred-${run}.com`);
  await page.goto("/es/panel/ofertas/nueva");
  const section = page.getByRole("region", { name: "Crear desde una imagen o un texto" });
  await section.getByLabel("Texto de la oferta").fill("Estamos buscando varias personas para el equipo de producto en Córdoba: backend, diseño y QA.");
  await section.getByRole("button", { name: "Generar oferta" }).last().click();
  const wizard = page.getByRole("dialog", { name: /Revisá las 3 posiciones/ });
  await expect(wizard).toBeVisible();
  const { data: company } = await admin.from("companies").select("id").eq("name", companyName).single();
  return { wizard, companyId: company!.id };
}

const jobsOf = async (companyId: string) => (await admin.from("jobs").select("title, status").eq("company_id", companyId).order("title")).data ?? [];

test("asistente de la empresa: sin red no se traba «Siguiente» ni se pierden las posiciones al confirmar", async ({ page, consoleErrors }) => {
  test.slow();
  const run = token();
  const { wizard, companyId } = await openCompanyWizard(page, run);
  const puesto = wizard.getByRole("textbox", { name: /^Puesto/ });
  const siguiente = wizard.getByRole("button", { name: "Siguiente" });
  await puesto.fill(`Backend corregido ${run}`);

  // Sin red, «Siguiente» avisa junto al botón, se puede reintentar y no queda en «Revisando…» para siempre.
  let restore = await cutNetwork(page, consoleErrors);
  await siguiente.click();
  const fallo = wizard.locator("footer").getByRole("alert").filter({ hasText: CHECK_FAILED });
  await expect(fallo).toBeVisible();
  // El botón estuvo deshabilitado: el foco pasa al aviso, no se pierde en la página.
  await expect(fallo).toBeFocused();
  await expect(siguiente).toBeEnabled();
  await expect(wizard.getByRole("heading", { name: /^Posición 1 de 3/ })).toBeVisible();
  await expect(puesto).toHaveValue(`Backend corregido ${run}`);
  // Un segundo fallo igual se vuelve a anunciar: el aviso se inserta de nuevo (el texto es el mismo).
  const primero = await fallo.elementHandle();
  await siguiente.click();
  await expect.poll(() => primero!.evaluate((nodo) => nodo.isConnected)).toBe(false);
  await expect(fallo).toBeFocused();
  await restore();

  // Con red vuelve a andar, y el aviso no se arrastra a la posición siguiente.
  await siguiente.click();
  await expect(wizard.getByRole("heading", { name: /^Posición 2 de 3/ })).toBeFocused();
  await expect(wizard.getByText(CHECK_FAILED)).toHaveCount(0);
  await siguiente.click();
  await expect(wizard.getByRole("heading", { name: /^Posición 3 de 3/ })).toBeFocused();
  await siguiente.click();
  await expect(wizard.getByRole("heading", { name: "¿Qué hacemos con las 3 ofertas?" })).toBeFocused();

  // Al confirmar sin red: el asistente sigue abierto con las tres posiciones y avisa. El texto no afirma que no se
  // crearon (no se sabe) y manda a mirar antes de reintentar.
  const borradores = wizard.getByRole("button", { name: "Guardar como borradores" });
  const aviso = wizard.getByRole("alert").filter({ hasText: UNCONFIRMED });
  restore = await cutNetwork(page, consoleErrors, 800);
  await borradores.click();
  await expect(aviso).toBeVisible();
  // Los botones estuvieron deshabilitados: el foco pasa al aviso, no se pierde en el diálogo.
  await expect(aviso).toBeFocused();
  await expect(wizard).toBeVisible();
  await expect(borradores).toBeEnabled();
  await expect(wizard.getByRole("region", { name: "Se crean (3)" })).toContainText(`Backend corregido ${run}`);
  expect(await jobsOf(companyId)).toHaveLength(0);

  // Un segundo fallo igual se vuelve a anunciar: el aviso se inserta de nuevo.
  const primerAviso = await aviso.elementHandle();
  await borradores.click();
  await expect.poll(() => primerAviso!.evaluate((nodo) => nodo.isConnected)).toBe(false);
  await expect(aviso).toBeVisible();
  await restore();

  // Con red, se crean las tres como borradores, con lo que se había corregido.
  await borradores.click();
  // Los borradores llevan a la lista filtrada (`/ofertas/nueva`, donde estaba, también empieza igual).
  await page.waitForURL(/\/es\/panel\/ofertas\?status=draft/);
  const jobs = await jobsOf(companyId);
  expect(jobs).toHaveLength(3);
  expect(jobs.every((job) => job.status === "draft")).toBe(true);
  expect(jobs.map((job) => job.title)).toContain(`Backend corregido ${run}`);
});

test("asistente de la empresa: con la sesión vencida «Siguiente» avisa en vez de no hacer nada", async ({ page }) => {
  test.slow();
  const run = token();
  const { wizard } = await openCompanyWizard(page, run);
  const puesto = wizard.getByRole("textbox", { name: /^Puesto/ });
  await puesto.fill(`Backend corregido ${run}`);

  // La sesión se vence con el asistente abierto: la revisión no dice nada de los campos porque no tiene permiso.
  await page.context().clearCookies();
  await wizard.getByRole("button", { name: "Siguiente" }).click();
  await expect(wizard.locator("footer").getByRole("alert").filter({ hasText: CHECK_FAILED })).toBeVisible();
  await expect(wizard.getByRole("button", { name: "Siguiente" })).toBeEnabled();
  await expect(wizard.getByRole("heading", { name: /^Posición 1 de 3/ })).toBeVisible();
  await expect(puesto).toHaveValue(`Backend corregido ${run}`);
});

test("asistente de la empresa: la respuesta lenta de «Siguiente» no pisa a quien ya volvió a la posición anterior", async ({ page }) => {
  test.slow();
  const { wizard } = await openCompanyWizard(page, token());
  await wizard.getByRole("button", { name: "Siguiente" }).click();
  await expect(wizard.getByRole("heading", { name: /^Posición 2 de 3/ })).toBeFocused();

  // La revisión de la posición 2 tarda; mientras espera, la persona toca «Volver».
  const restore = await delayNetwork(page, 1500);
  await wizard.getByRole("button", { name: "Siguiente" }).click();
  await expect(wizard.getByRole("button", { name: "Revisando…" })).toBeVisible();
  await wizard.getByRole("button", { name: "Volver" }).click();
  await expect(wizard.getByRole("heading", { name: /^Posición 1 de 3/ })).toBeFocused();

  // La respuesta (buena) llega tarde: no hay que avanzar a donde ya no está, ni saltarse la posición 2.
  await expect(wizard.getByRole("button", { name: "Siguiente" })).toBeEnabled();
  await expect(wizard.getByRole("heading", { name: /^Posición 1 de 3/ })).toBeVisible();
  await expect(wizard.locator("footer").getByRole("alert")).toHaveCount(0);
  await restore();
});

test("asistente de la empresa: si el servidor crea las ofertas y se pierde la respuesta, el aviso no dice que no se crearon", async ({ page, consoleErrors }) => {
  test.slow();
  const run = token();
  const { wizard, companyId } = await openCompanyWizard(page, run);
  const siguiente = wizard.getByRole("button", { name: "Siguiente" });
  for (const titulo of [/^Posición 2 de 3/, /^Posición 3 de 3/, "¿Qué hacemos con las 3 ofertas?"]) {
    await siguiente.click();
    await expect(wizard.getByRole("heading", { name: titulo })).toBeFocused();
  }

  const restore = await loseResponses(page, consoleErrors);
  await wizard.getByRole("button", { name: "Guardar como borradores" }).click();
  // La persona lee «mirá en Mis ofertas», no «No pudimos crear»: reintentar a ciegas duplicaría las tres.
  await expect(wizard.getByRole("alert").filter({ hasText: UNCONFIRMED })).toBeVisible();
  await expect(wizard.getByText("No pudimos crear las ofertas")).toHaveCount(0);
  await expect(wizard).toBeVisible();
  // Y es cierto: el servidor las creó.
  await expect.poll(async () => (await jobsOf(companyId)).length).toBe(3);
  await restore();
});

test("asistente del admin: sin red no se traba «Siguiente» ni se pierden las posiciones al publicar", async ({ page, consoleErrors }) => {
  test.slow();
  const run = Date.now().toString(36);
  const post = `https://www.linkedin.com/posts/nimbo_busqueda-activity-${run}`;
  await signInAsAdmin(page);
  await page.goto("/es/admin");
  await page.getByRole("main").getByRole("link", { name: "Importar oferta" }).click();
  const read = page.getByRole("region", { name: "Leer la oferta con IA" });
  await read.getByLabel("Texto de la oferta").fill(`Nimbo Labs busca varias personas para su equipo de producto ${run}.`);
  await read.getByRole("button", { name: "Generar oferta" }).last().click();
  const wizard = page.getByRole("dialog", { name: /Revisá las 2 posiciones/ });
  await expect(wizard).toBeVisible();
  const puesto = wizard.getByRole("textbox", { name: /^Puesto/ });
  const siguiente = wizard.getByRole("button", { name: "Siguiente" });
  await wizard.getByLabel(/^Enlace a la oferta o al posteo original/).fill(post);
  await puesto.fill(`Frontend corregida ${run}`);

  let restore = await cutNetwork(page, consoleErrors);
  await siguiente.click();
  await expect(wizard.locator("footer").getByRole("alert").filter({ hasText: CHECK_FAILED })).toBeVisible();
  await expect(siguiente).toBeEnabled();
  await expect(wizard.getByRole("heading", { name: /^Posición 1 de 2/ })).toBeVisible();
  await expect(puesto).toHaveValue(`Frontend corregida ${run}`);
  await restore();

  await siguiente.click();
  await expect(wizard.getByRole("heading", { name: /^Posición 2 de 2/ })).toBeFocused();
  await siguiente.click();
  const publicar = wizard.getByRole("button", { name: "Publicar las 2 ofertas" });
  await expect(publicar).toBeVisible();

  // Sin red, publicar avisa: el asistente sigue abierto y no se creó nada.
  const aviso = wizard.getByRole("alert").filter({ hasText: UNCONFIRMED });
  restore = await cutNetwork(page, consoleErrors, 800);
  await publicar.click();
  await expect(aviso).toBeVisible();
  await expect(aviso).toBeFocused();
  await expect(wizard).toBeVisible();
  await expect(publicar).toBeEnabled();
  expect((await admin.from("jobs").select("id", { count: "exact", head: true }).ilike("title", `%corregida ${run}%`)).count).toBe(0);
  const primerAviso = await aviso.elementHandle();
  await publicar.click();
  await expect.poll(() => primerAviso!.evaluate((nodo) => nodo.isConnected)).toBe(false);
  await expect(aviso).toBeVisible();
  await restore();

  // Con red, se publica con lo corregido.
  await publicar.click();
  await expect(wizard).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /^¡Listo!/ })).toBeVisible();
  expect((await admin.from("jobs").select("id", { count: "exact", head: true }).ilike("title", `%corregida ${run}%`)).count).toBe(1);
});
