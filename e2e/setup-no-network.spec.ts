import type { Locator, Page } from "@playwright/test";
import { admin, expect, expectToast, onboardAsCandidate, onboardAsCompany, PNG, signIn, test, uniqueEmail, userIdOf } from "./support/fixtures";
import { cutNetwork, loseResponses } from "./support/network";

/*
 * Las dos altas (empresa y candidata) son el primer formulario largo de la app: imágenes, datos, grupos de experiencia y, en el caso
 * de la candidata, a veces un CV leído por la IA (que cuesta lecturas). Con la red cortada al «Finalizar registro», Next mostraba su
 * pantalla de error y se perdía todo, en el peor momento: justo al registrarse. Ahora el formulario sigue como estaba, avisa con el
 * foco en el aviso y deja reintentar.
 * Reintentar es seguro: si el servidor llegó a terminar el alta (se perdió solo la respuesta), el segundo envío lleva al panel o
 * al perfil sin volver a escribir nada, y las experiencias no se duplican.
 */

const NOT_SAVED = "No sabemos si ya se guardó. Probá de nuevo: si ya estaba hecho, te lo avisamos.";
const ALREADY_DONE = "Tu registro ya estaba terminado";

const token = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** Lo que tiene un campo: el valor si es un input, el texto si es un editor con formato. */
const textOf = (field: Locator) => field.evaluate((el) => ("value" in el ? String((el as HTMLInputElement).value) : (el.textContent ?? "")));

/** Una empresa nueva frente al formulario del alta, con logo, descripción y una tecnología cargados. */
async function fillCompanySetup(page: Page, run: string) {
  const domain = `alta-sinred-${run}.com`;
  await signIn(page, uniqueEmail("rrhh", domain));
  await onboardAsCompany(page, `Alta Sinred ${run}`, domain, "Rita Reclutadora", { finishSetup: false });
  const images = page.getByRole("region", { name: "Logo y portada" });
  await images.getByLabel(/^Logo/).setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG });
  const details = page.getByRole("region", { name: "Datos de la empresa" });
  const about = details.getByRole("textbox", { name: /Quiénes somos/ });
  await about.fill("Armamos todo de una sola vez.");
  // La industria es obligatoria: sin ella el servidor rechaza el alta por validación, que no es lo que se prueba acá.
  await details.getByLabel("Industria").selectOption({ label: "Otra…" });
  await details.getByLabel(/¿Cuál\?/).fill("Robótica submarina");
  const stack = page.getByRole("region", { name: "Stack tecnológico (opcional)" });
  await stack.getByLabel("Tecnología").selectOption({ label: "TypeScript" });
  await stack.getByRole("button", { name: "Agregar" }).click();
  return { images, about, stack, finish: page.getByRole("main").getByRole("button", { name: "Finalizar registro" }), alert: page.getByRole("alert").filter({ hasText: NOT_SAVED }) };
}

const companyDone = async (run: string) => (await admin.from("companies").select("setup_completed_at").eq("name", `Alta Sinred ${run}`).single()).data?.setup_completed_at;

test("alta de la empresa sin red: no se pierde lo cargado, avisa y se puede reintentar", async ({ page, consoleErrors }) => {
  test.slow();
  const run = token();
  const { images, about, stack, finish, alert } = await fillCompanySetup(page, run);

  const restore = await cutNetwork(page, consoleErrors);
  await finish.click();
  await expect(alert).toBeVisible();
  // El botón se deshabilita mientras envía y el foco se perdía: pasa al aviso.
  await expect(alert).toBeFocused();
  // Un solo aviso: el mensaje común del formulario no repite el texto.
  await expect(page.getByText(NOT_SAVED).filter({ visible: true })).toHaveCount(1);
  await expect(finish).toBeEnabled();
  await expect(images.getByRole("img", { name: "Vista previa de la imagen elegida" })).toHaveCount(1);
  await expect.poll(() => textOf(about)).toContain("Armamos todo de una sola vez.");
  await expect(stack.getByRole("button", { name: "Quitar TypeScript" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Datos de la empresa" }).getByLabel(/¿Cuál\?/)).toHaveValue("Robótica submarina");
  expect(await companyDone(run)).toBeNull();

  // Un segundo fallo igual se vuelve a anunciar y enfocar.
  const first = await alert.elementHandle();
  await finish.click();
  await expect.poll(() => first!.evaluate((node) => node.isConnected)).toBe(false);
  await expect(alert).toBeFocused();

  // Vuelve la red: con el mismo formulario se termina el alta, con el logo incluido.
  await restore();
  await finish.click();
  await page.waitForURL("/es/panel");
  await expectToast(page, "La página de tu empresa ya está en Pistaklero");
  expect(await companyDone(run)).not.toBeNull();
  await page.goto("/es/panel/empresa");
  await expect(page.getByRole("region", { name: "Logo", exact: true }).getByRole("img", { name: "Imagen actual" })).toBeVisible();
});

test("alta de la empresa: si el servidor la termina y se pierde la respuesta, reintentar lleva al panel", async ({ page, consoleErrors }) => {
  test.slow();
  const run = token();
  const { finish, alert } = await fillCompanySetup(page, run);

  const restore = await loseResponses(page, consoleErrors);
  await finish.click();
  await expect(alert).toBeVisible();
  // El alta sí se terminó en el servidor.
  await expect.poll(() => companyDone(run), { timeout: 15_000 }).not.toBeNull();
  await restore();

  await finish.click();
  await page.waitForURL("/es/panel");
  // No se vuelve a aplicar nada: se avisa que ya estaba terminado.
  await expectToast(page, ALREADY_DONE);
});

/** Una candidata frente al formulario del alta, con titular, una experiencia, la casilla de privacidad y una habilidad. */
async function fillCandidateSetup(page: Page) {
  await signIn(page, uniqueEmail("alta-sinred"));
  await onboardAsCandidate(page, "Cata Sinred", { finishSetup: false });
  await page.getByRole("region", { name: "Tu foto" }).getByLabel(/^Foto de perfil/).setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: PNG });
  const headline = page.getByRole("region", { name: "Datos básicos" }).getByLabel(/Titular/);
  await headline.fill("Frontend Trainee");
  const skills = page.getByRole("region", { name: "Habilidades" });
  await skills.getByLabel("Habilidad").selectOption({ label: "React" });
  await skills.getByRole("button", { name: "Agregar" }).click();
  const experience = page.getByRole("region", { name: "Experiencia" });
  await experience.getByRole("button", { name: "Agregar experiencia" }).click();
  const group = experience.getByRole("group", { name: "Ítem 1" });
  await group.getByLabel(/Puesto/).fill("Pasante");
  await group.getByLabel(/Empresa/).fill("Startup Dos");
  await group.getByLabel(/Inicio/).fill("01/06/2025");
  await group.getByLabel(/Fin/).fill("31/12/2025");
  const privateProfile = page.getByRole("region", { name: "Disponibilidad y privacidad" }).getByLabel("Que mi perfil lo vean solo las empresas registradas");
  await privateProfile.check();
  return { headline, skills, group, privateProfile, finish: page.getByRole("main").getByRole("button", { name: "Finalizar registro" }), alert: page.getByRole("alert").filter({ hasText: NOT_SAVED }) };
}

test("alta de la candidata sin red: no se pierde lo cargado, avisa y se puede reintentar", async ({ page, consoleErrors }) => {
  test.slow();
  const { headline, skills, group, privateProfile, finish, alert } = await fillCandidateSetup(page);

  const restore = await cutNetwork(page, consoleErrors);
  await finish.click();
  await expect(alert).toBeVisible();
  await expect(alert).toBeFocused();
  // Un solo aviso: el mensaje común del formulario no repite el texto.
  await expect(page.getByText(NOT_SAVED).filter({ visible: true })).toHaveCount(1);
  await expect(finish).toBeEnabled();
  await expect(headline).toHaveValue("Frontend Trainee");
  await expect(group.getByLabel(/Puesto/)).toHaveValue("Pasante");
  await expect(group.getByLabel(/Fin/)).toHaveValue("31/12/2025");
  await expect(privateProfile).toBeChecked();
  await expect(skills.getByRole("button", { name: "Quitar React" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Tu foto" }).getByRole("figure", { name: "Así se va a ver" })).toBeVisible();

  // Un segundo fallo igual se vuelve a anunciar y enfocar.
  const first = await alert.elementHandle();
  await finish.click();
  await expect.poll(() => first!.evaluate((node) => node.isConnected)).toBe(false);
  await expect(alert).toBeFocused();

  await restore();
  await finish.click();
  await expectToast(page, "Tu perfil ya está en Pistaklero");
  const userId = await userIdOf(page);
  expect((await admin.from("candidates").select("visibility").eq("user_id", userId).single()).data?.visibility).toBe("companies_only");
  expect((await admin.from("candidate_experiences").select("id").eq("candidate_id", userId)).data).toHaveLength(1);
});

test("alta de la candidata: si el servidor la termina y se pierde la respuesta, reintentar no duplica nada", async ({ page, consoleErrors }) => {
  test.slow();
  const { finish, alert } = await fillCandidateSetup(page);
  const userId = await userIdOf(page);

  const restore = await loseResponses(page, consoleErrors);
  await finish.click();
  await expect(alert).toBeVisible();
  // El alta sí se terminó en el servidor, con su experiencia.
  await expect.poll(async () => (await admin.from("candidates").select("setup_completed_at").eq("user_id", userId).single()).data?.setup_completed_at, { timeout: 15_000 }).not.toBeNull();
  await restore();

  await finish.click();
  await expect(page.getByRole("heading", { level: 1, name: "Mi perfil" })).toBeVisible();
  await expectToast(page, ALREADY_DONE);
  expect((await admin.from("candidate_experiences").select("id").eq("candidate_id", userId)).data).toHaveLength(1);
});

test("alta de la candidata: si el servidor la termina público y al reintentar pide perfil privado, la privacidad no se descarta", async ({ page, consoleErrors }) => {
  test.slow();
  const { finish, alert, privateProfile } = await fillCandidateSetup(page);
  // Primer envío: sin la casilla, el perfil queda visible para cualquier persona con cuenta.
  await privateProfile.uncheck();
  const userId = await userIdOf(page);

  const restore = await loseResponses(page, consoleErrors);
  await finish.click();
  await expect(alert).toBeVisible();
  await expect.poll(async () => (await admin.from("candidates").select("setup_completed_at").eq("user_id", userId).single()).data?.setup_completed_at, { timeout: 15_000 }).not.toBeNull();
  expect((await admin.from("candidates").select("visibility").eq("user_id", userId).single()).data?.visibility).toBe("public");
  await restore();

  // Ya sin la respuesta, ella marca la casilla y reintenta: la acción ve el alta terminada, pero no descarta lo que pidió.
  await privateProfile.check();
  await finish.click();
  await expect(page.getByRole("heading", { level: 1, name: "Mi perfil" })).toBeVisible();
  await expectToast(page, "pedimos que tu perfil sea privado");
  await expect.poll(async () => (await admin.from("candidates").select("visibility").eq("user_id", userId).single()).data?.visibility).toBe("companies_only");
});

test("alta de la candidata: al reintentar, la privacidad nunca se ensancha si ya eligió algo más cerrado desde su perfil", async ({ page, consoleErrors }) => {
  test.slow();
  const { finish, alert, privateProfile } = await fillCandidateSetup(page);
  await privateProfile.uncheck();
  const userId = await userIdOf(page);

  const restore = await loseResponses(page, consoleErrors);
  await finish.click();
  await expect(alert).toBeVisible();
  await expect.poll(async () => (await admin.from("candidates").select("setup_completed_at").eq("user_id", userId).single()).data?.setup_completed_at, { timeout: 15_000 }).not.toBeNull();
  await restore();

  // En otra pestaña ya la dejó en «solo las empresas donde me postulo» (más cerrado que «solo empresas registradas»).
  await admin.from("candidates").update({ visibility: "hidden" }).eq("user_id", userId);
  await privateProfile.check();
  await finish.click();
  await expect(page.getByRole("heading", { level: 1, name: "Mi perfil" })).toBeVisible();
  expect((await admin.from("candidates").select("visibility").eq("user_id", userId).single()).data?.visibility).toBe("hidden");
});

test("alta de la candidata: enviar con Enter y que falle lleva el foco al aviso (no se confunde con estar escribiendo)", async ({ page, consoleErrors }) => {
  test.slow();
  const { headline, alert } = await fillCandidateSetup(page);

  const restore = await cutNetwork(page, consoleErrors);
  await headline.click();
  await headline.press("Enter");
  await expect(alert).toBeVisible();
  await expect(alert).toBeFocused();
  await restore();
});

test("alta de la candidata: si el fallo llega mientras escribe en otro campo, el foco no se le roba", async ({ page, consoleErrors }) => {
  test.slow();
  const { headline, finish, alert } = await fillCandidateSetup(page);

  const restore = await cutNetwork(page, consoleErrors, 1500);
  await finish.click();
  // El corte tarda en llegar: mientras tanto sigue escribiendo.
  await headline.click();
  await headline.press("End");
  // Sin `keydown`: así escriben el teclado virtual, el dictado y «pegar» (solo dispara `input`).
  await page.keyboard.insertText(" Jr");
  await expect(alert).toBeVisible();
  await expect(headline).toBeFocused();
  await expect(headline).toHaveValue("Frontend Trainee Jr");
  await restore();
});
