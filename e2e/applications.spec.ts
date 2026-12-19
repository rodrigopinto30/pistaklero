import {
  addQuestions,
  confirmDialog,
  expect,
  expectNoA11yViolations,
  jobSlug,
  onboardAsCandidate,
  seedCompanyWithJobs,
  signIn,
  signInAsReadyCandidate,
  test,
  uniqueEmail,
} from "./support/fixtures";

const unique = (label: string) => `${label} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

test("postulación en 1 clic, seguimiento y retiro", async ({ page, browser }) => {
  const title = unique("Frontend simple");
  await seedCompanyWithJobs("Postulaciones SA", [{ title }]);
  const slug = await jobSlug(title);

  // Sin sesión no se abre la oferta (ni se puede postular): pide ingresar y vuelve a la oferta
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(`/es/empleos/${slug}`);
  await expect(visitor).toHaveURL(new RegExp(`/es/ingresar\\?next=%2Fes%2Fempleos%2F${slug}&motivo=job`));
  await expect(visitor.getByRole("link", { name: "Postulación rápida" })).toHaveCount(0);

  await signInAsReadyCandidate(page);
  await page.goto(`/es/empleos/${slug}`);
  await page.getByRole("button", { name: "Postulación rápida" }).click();
  await page.getByRole("dialog", { name: "Postularme" }).getByRole("button", { name: "Enviar postulación" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Tu postulación fue enviada" })).toBeVisible();

  await page.reload();
  await expect(page.getByText("Ya te postulaste:")).toBeVisible();
  await page.getByRole("link", { name: "Ver mis postulaciones" }).click();
  await page.waitForURL("/es/mis-postulaciones");
  const item = page.getByRole("listitem").filter({ hasText: title });
  await expect(item.getByText("Recibida", { exact: true }).first()).toBeVisible();
  await expectNoA11yViolations(page);

  await item.getByRole("button", { name: `Retirar postulación: ${title}` }).click();
  await confirmDialog(page, "Sí, retirarla");
  await expect(page.getByRole("listitem").filter({ hasText: title }).getByText("Retirada", { exact: true }).first()).toBeVisible();

  // El nombre de la empresa lleva a su página.
  await page.getByRole("listitem").filter({ hasText: title }).getByRole("link", { name: "Postulaciones SA" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Postulaciones SA" })).toBeVisible();
});

test("las preguntas filtro se responden en un diálogo accesible", async ({ page }) => {
  const title = unique("Con preguntas");
  await seedCompanyWithJobs("Preguntas SA", [{ title }]);
  const slug = await addQuestions(title);

  await signInAsReadyCandidate(page);
  await page.goto(`/es/empleos/${slug}`);
  await page.getByRole("button", { name: "Postulación rápida" }).click();
  const dialog = page.getByRole("dialog", { name: "Postularme" });
  await expect(dialog).toBeVisible();
  await expectNoA11yViolations(page);

  // Esc cierra y devuelve el foco al botón
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Postulación rápida" })).toBeFocused();

  await page.getByRole("button", { name: "Postulación rápida" }).click();
  await dialog.getByLabel(/¿Por qué te interesa\?/).fill("Me encanta el producto y quiero aprender.");
  await dialog.getByLabel("Avanzado").check();
  await dialog.getByRole("button", { name: "Enviar postulación" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "Tu postulación fue enviada" })).toBeVisible();
});

test("con el perfil incompleto igual se postula, y se le recomienda qué completar", async ({ page }) => {
  const title = unique("Perfil incompleto");
  await seedCompanyWithJobs("Requisitos SA", [{ title }]);
  const slug = await jobSlug(title);

  await signIn(page, uniqueEmail("incompleta"));
  await onboardAsCandidate(page);
  await page.goto(`/es/empleos/${slug}`);
  const tips = page.getByRole("region", { name: /completá tu perfil para tener más chances/ });
  await expect(tips).toBeVisible();
  // Qué falta, cada cosa con su enlace a la sección del perfil.
  await expect(tips.getByRole("link", { name: /Un titular/ })).toHaveAttribute("href", "/es/perfil#basics-title");
  await expect(tips.getByRole("link", { name: "Una foto de perfil" })).toBeVisible();
  await expect(tips.getByRole("link", { name: /Completar mi perfil/ })).toBeVisible();
  await expectNoA11yViolations(page);

  // Y se postula igual.
  await page.getByRole("button", { name: "Postulación rápida" }).click();
  await page.getByRole("dialog", { name: "Postularme" }).getByRole("button", { name: "Enviar postulación" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Tu postulación fue enviada" })).toBeVisible();
});
