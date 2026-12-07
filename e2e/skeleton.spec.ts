import { expect, expectNoA11yViolations, test } from "./support/fixtures";

// Al entrar a una sección con tarjetas, mientras llega la página se ve su esqueleto (y no la anterior).
test("al entrar a una sección se ve el esqueleto hasta que llegan las tarjetas", async ({ page }) => {
  await page.goto("/es");
  // La página nueva tarda: se demoran los pedidos de la navegación (los de React Server Components).
  let release!: () => void;
  const slow = new Promise<void>((resolve) => (release = resolve));
  await page.route(/[?&]_rsc=/, async (route) => {
    await slow;
    await route.continue();
  });

  await page.getByRole("link", { name: "Empresas" }).first().click();
  const loading = page.getByRole("status").filter({ hasText: "Cargando…" });
  await expect(loading).toBeVisible();
  // La página anterior ya no se ve.
  await expect(page.getByRole("heading", { name: "Resultados" })).toBeHidden();
  await expectNoA11yViolations(page);

  release();
  await expect(page.getByRole("heading", { level: 1, name: /Empresas/ })).toBeVisible();
  await expect(loading).toHaveCount(0);

  // Al recargar (página entera) no hay esqueleto: el HTML trae todo.
  const html = await (await page.request.get("/es/empresas")).text();
  expect(html).not.toContain("skeleton-appear");
  expect(html).toContain("Conocé dónde podrías trabajar:");
});
