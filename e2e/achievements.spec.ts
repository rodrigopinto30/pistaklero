import { admin, expect, expectNoA11yViolations, signInAsReader, signInAsReadyCandidate, test } from "./support/fixtures";

/* "Logros": lo que la persona hizo y consiguió, aunque no haya sido en un trabajo. Hasta 10. */
test("agrega un logro, se ve en su perfil público y hay un máximo de 10", async ({ page, browser }) => {
  const userId = await signInAsReadyCandidate(page, "Lola Logros");
  await admin.from("candidates").update({ visibility: "public" }).eq("user_id", userId);
  await page.goto("/es/perfil");
  const section = page.getByRole("region", { name: "Logros" });
  await expect(section).toContainText("aunque no haya sido en un trabajo");

  await section.getByText("Agregar logro", { exact: true }).first().click();
  await section.getByLabel(/^Título/).fill("Primer puesto en la Hackatón Ciudad Abierta");
  await section.getByRole("textbox", { name: /Qué hiciste/ }).fill("Armamos en 48 horas un mapa de rampas accesibles con datos abiertos.");
  await section.getByLabel(/^Resultado/).fill("Primer puesto entre 40 equipos");
  // Sin "Dónde" no se guarda, y lo escrito no se pierde.
  await section.getByRole("button", { name: "Agregar logro" }).click();
  const where = section.getByRole("combobox", { name: /Dónde/ });
  await expect(where).toHaveAttribute("aria-invalid", "true");
  await expect(section.getByLabel(/^Título/)).toHaveValue("Primer puesto en la Hackatón Ciudad Abierta");
  await expectNoA11yViolations(page);

  await where.selectOption({ label: "Hackatón" });
  await section.getByLabel(/^Enlace/).fill("ciudadabierta.example.com");
  await section.getByRole("button", { name: "Agregar logro" }).click();
  await expect(section.getByRole("heading", { name: "Primer puesto en la Hackatón Ciudad Abierta" })).toBeVisible();
  await expect(section.locator("li p").filter({ hasText: /^Hackatón$/ })).toBeVisible();

  // En el perfil público (lo ve otra persona con cuenta: el perfil es solo con sesión), con lo que hizo, el resultado y el enlace.
  const slug = (await admin.from("candidates").select("slug").eq("user_id", userId).single()).data!.slug;
  const visitor = await (await browser.newContext()).newPage();
  await signInAsReader(visitor, `/es/p/${slug}`);
  const card = visitor.getByRole("region", { name: "Logros" });
  await expect(card.getByRole("link", { name: /Primer puesto en la Hackatón Ciudad Abierta/ })).toHaveAttribute("href", "https://ciudadabierta.example.com");
  await expect(card).toContainText("Armamos en 48 horas");
  await expect(card).toContainText("Resultado: Primer puesto entre 40 equipos");
  await expectNoA11yViolations(visitor);

  // Con 10, ya no se ofrece agregar otro.
  await admin
    .from("candidate_achievements")
    .insert(Array.from({ length: 9 }, (_, i) => ({ candidate_id: userId, title: `Logro ${i + 2}`, context: "personal_project" as const, description: "Algo." })));
  await page.reload();
  await expect(section).toContainText("Llegaste al máximo de 10.");
  await expect(section.getByText("Agregar logro", { exact: true })).toHaveCount(0);
});
