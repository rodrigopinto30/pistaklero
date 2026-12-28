import { admin, emailOf, expect, seedCompanyWithJobs, signIn, test } from "./support/fixtures";

// El grupo de la derecha del encabezado de una empresa (publicar, mensajes, campana y cuenta) tiene que entrar en un celular
// angosto con su margen. Sin el calendario prendido (como en producción) el nombre «Pistaklero» lo empujaba fuera de la
// pantalla por debajo de unos 369 px: aparecía scroll horizontal en toda la página.
test("el encabezado de una empresa entra en un celular angosto, con su margen y sin scroll horizontal", async ({ browser }) => {
  const companyId = await seedCompanyWithJobs(`Angosto ${Date.now().toString(36)}`, [{ title: "Analista de datos" }]);
  const { data: owner } = await admin.from("company_members").select("user_id").eq("company_id", companyId).single();
  const context = await browser.newContext({ viewport: { width: 360, height: 700 } });
  const page = await context.newPage();
  await signIn(page, await emailOf(owner!.user_id));

  for (const width of [320, 340, 360, 368, 390]) {
    await page.setViewportSize({ width, height: 700 });
    await page.goto("/es");
    const account = page.getByRole("button", { name: /^Menú de tu cuenta/ });
    await expect(account).toBeVisible();
    const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
    expect(noOverflow, `${width} px: sin scroll horizontal`).toBe(true);
    const box = (await account.boundingBox())!;
    expect(box.x + box.width, `${width} px: la cuenta conserva su margen derecho`).toBeLessThanOrEqual(width - 12);
  }
});
