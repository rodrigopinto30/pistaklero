import { expect, expectNoA11yViolations, openAccountMenu, signInAsAdmin, test } from "./support/fixtures";

// El admin es el equipo de la empresa oficial (Pistaklero): modera y además hace todo lo de una empresa.
test("el admin publica ofertas como Pistaklero, ve Talento y sigue moderando", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto("/es");

  // La pestaña Talento y el atajo para publicar, como cualquier empresa.
  const tabs = page.getByRole("navigation", { name: "Secciones" }).first();
  await expect(tabs.getByRole("link", { name: "Talento" })).toBeVisible();
  await expect(page.getByRole("banner").getByRole("link", { name: "Publicar empleo" })).toBeVisible();

  // En el menú: el panel de moderación y lo de la empresa.
  const menu = await openAccountMenu(page);
  for (const item of ["Admin", "Panel", "Mis ofertas", "Mi empresa", "Equipo", "Mis publicaciones"]) {
    await expect(menu.getByRole("menuitem", { name: item, exact: true })).toBeVisible();
  }
  await page.keyboard.press("Escape");

  // Publica una oferta a nombre de Pistaklero.
  const title = `Soporte a usuarios ${Date.now().toString(36)}`;
  await page.getByRole("banner").getByRole("link", { name: "Publicar empleo" }).click();
  await page.waitForURL("/es/panel/ofertas/nueva");
  await expect(page.getByRole("heading", { level: 1, name: /Publicar una oferta/ })).toBeVisible();
  await page.getByRole("main").getByRole("textbox", { name: "Puesto" }).fill(title);
  await page.getByRole("main").getByRole("combobox", { name: "Área" }).selectOption({ label: "Ventas y atención al cliente" });
  await page.getByRole("textbox", { name: /^Descripción/ }).click();
  await page.keyboard.type("Ayudar a candidatas y empresas a usar Pistaklero, por chat y por mail.");
  await page.getByLabel(/^Mínimo/).fill("1000");
  await page.getByLabel(/^Máximo/).fill("1500");
  await page.getByRole("button", { name: "Publicar" }).click();
  await page.waitForURL(/\/es\/panel\/ofertas\?nueva=/);
  await page.locator("article[data-highlighted]").getByRole("link", { name: title }).click();
  await page.getByRole("link", { name: "Ver oferta publicada" }).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Pistaklero" }).first()).toBeVisible();
  // No se postula: eso es de candidatas y candidatos.
  await expect(page.getByText("Solo las cuentas de candidato pueden postularse.")).toBeVisible();

  // Talento abre.
  await page.goto("/es/talento");
  await expect(page.getByRole("heading", { level: 1, name: /Talento/ })).toBeVisible();

  // El equipo de Pistaklero se arma con "Nombrar admin", no con invitaciones.
  await page.goto("/es/panel/equipo");
  await expect(page.getByText("El equipo de Pistaklero son los admins.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Invitar a alguien" })).toHaveCount(0);
  await expectNoA11yViolations(page);

  // Y sigue moderando: el panel de Admin abre.
  await page.goto("/es/admin");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page).toHaveURL("/es/admin");
});
