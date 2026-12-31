import { admin, expect, onboardAsCompany, signIn, signInAsAdmin, test, uniqueEmail } from "./support/fixtures";
import { cutNetwork } from "./support/network";

/*
 * El asistente de varias posiciones (el de las empresas y el del admin) vive en el navegador: lo generado por la IA
 * (que cuesta lecturas y tiene tope diario) y lo corregido a mano. Un corte de red no puede dejar «Siguiente»
 * deshabilitado para siempre ni sacar la pantalla de error de Next al confirmar: se avisa, se conserva todo y se reintenta.
 *
 * La respuesta de Claude es fija (JOB_IMPORT_FAKE): tres posiciones para las empresas y dos para el admin, si el texto
 * dice «varias».
 */

const CHECK_FAILED = "No pudimos revisar esta posición. Probá de nuevo.";
const CREATE_FAILED = "No pudimos crear las ofertas. Probá de nuevo.";

test("asistente de la empresa: sin red no se traba «Siguiente» ni se pierden las posiciones al confirmar", async ({ page, consoleErrors }) => {
  test.slow();
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const companyName = `Sinred ${run}`;
  await signIn(page, uniqueEmail("rrhh", `sinred-${run}.com`));
  await onboardAsCompany(page, companyName, `sinred-${run}.com`);
  await page.goto("/es/panel/ofertas/nueva");

  const section = page.getByRole("region", { name: "Crear desde una imagen o un texto" });
  await section.getByLabel("Texto de la oferta").fill("Estamos buscando varias personas para el equipo de producto en Córdoba: backend, diseño y QA.");
  await section.getByRole("button", { name: "Generar oferta" }).last().click();
  const wizard = page.getByRole("dialog", { name: /Revisá las 3 posiciones/ });
  await expect(wizard).toBeVisible();
  const puesto = wizard.getByRole("textbox", { name: /^Puesto/ });
  const siguiente = wizard.getByRole("button", { name: "Siguiente" });
  await puesto.fill(`Backend corregido ${run}`);

  // Sin red, «Siguiente» avisa y se puede reintentar: no queda en «Revisando…» para siempre.
  let restore = await cutNetwork(page, consoleErrors);
  await siguiente.click();
  await expect(wizard.getByRole("alert").filter({ hasText: CHECK_FAILED })).toBeVisible();
  await expect(siguiente).toBeEnabled();
  await expect(wizard.getByRole("heading", { name: /^Posición 1 de 3/ })).toBeVisible();
  await expect(puesto).toHaveValue(`Backend corregido ${run}`);
  // Un segundo fallo igual se vuelve a anunciar: el aviso se inserta de nuevo (el texto es el mismo).
  const fallo = wizard.getByRole("alert").filter({ hasText: CHECK_FAILED });
  const primero = await fallo.elementHandle();
  await siguiente.click();
  await expect.poll(() => primero!.evaluate((nodo) => nodo.isConnected)).toBe(false);
  await expect(fallo).toBeVisible();
  await restore();

  // Con red vuelve a andar, y el aviso no se arrastra a la posición siguiente.
  await siguiente.click();
  await expect(wizard.getByRole("heading", { name: /^Posición 2 de 3/ })).toBeFocused();
  await expect(wizard.getByText(CHECK_FAILED)).toHaveCount(0);
  await siguiente.click();
  await expect(wizard.getByRole("heading", { name: /^Posición 3 de 3/ })).toBeFocused();
  await siguiente.click();
  await expect(wizard.getByRole("heading", { name: "¿Qué hacemos con las 3 ofertas?" })).toBeFocused();

  // Al confirmar sin red: el asistente sigue abierto con las tres posiciones, avisa y se puede reintentar.
  const borradores = wizard.getByRole("button", { name: "Guardar como borradores" });
  const aviso = wizard.getByRole("alert").filter({ hasText: CREATE_FAILED });
  restore = await cutNetwork(page, consoleErrors, 800);
  await borradores.click();
  await expect(aviso).toBeVisible();
  await expect(wizard).toBeVisible();
  await expect(borradores).toBeEnabled();
  await expect(wizard.getByRole("region", { name: "Se crean (3)" })).toContainText(`Backend corregido ${run}`);
  const { data: company } = await admin.from("companies").select("id").eq("name", companyName).single();
  expect((await admin.from("jobs").select("id", { count: "exact", head: true }).eq("company_id", company!.id)).count).toBe(0);

  // Un segundo fallo igual se vuelve a anunciar: el aviso se inserta de nuevo (un lector de pantalla solo anuncia
  // lo que aparece o cambia, y acá el texto es el mismo).
  const primerAviso = await aviso.elementHandle();
  await borradores.click();
  await expect.poll(() => primerAviso!.evaluate((nodo) => nodo.isConnected)).toBe(false);
  await expect(aviso).toBeVisible();
  await restore();

  // Con red, se crean las tres como borradores, con lo que se había corregido.
  await borradores.click();
  // Los borradores llevan a la lista filtrada (`/ofertas/nueva`, donde estaba, también empieza igual).
  await page.waitForURL(/\/es\/panel\/ofertas\?status=draft/);
  const { data: jobs } = await admin.from("jobs").select("title, status").eq("company_id", company!.id).order("title");
  expect(jobs).toHaveLength(3);
  expect(jobs?.every((job) => job.status === "draft")).toBe(true);
  expect(jobs?.map((job) => job.title)).toContain(`Backend corregido ${run}`);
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
  await expect(wizard.getByRole("alert").filter({ hasText: CHECK_FAILED })).toBeVisible();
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
  const aviso = wizard.getByRole("alert").filter({ hasText: CREATE_FAILED });
  restore = await cutNetwork(page, consoleErrors, 800);
  await publicar.click();
  await expect(aviso).toBeVisible();
  await expect(wizard).toBeVisible();
  await expect(publicar).toBeEnabled();
  expect((await admin.from("jobs").select("id", { count: "exact", head: true }).ilike("title", `%corregida ${run}%`)).count).toBe(0);
  const primero = await aviso.elementHandle();
  await publicar.click();
  await expect.poll(() => primero!.evaluate((nodo) => nodo.isConnected)).toBe(false);
  await expect(aviso).toBeVisible();
  await restore();

  // Con red, se publica con lo corregido.
  await publicar.click();
  await expect(wizard).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /^¡Listo!/ })).toBeVisible();
  expect((await admin.from("jobs").select("id", { count: "exact", head: true }).ilike("title", `%corregida ${run}%`)).count).toBe(1);
});
