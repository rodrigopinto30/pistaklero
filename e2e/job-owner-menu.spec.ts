import { admin, confirmDialog, expect, expectNoA11yViolations, expectToast, onboardAsCompany, publishJobFor, seedCandidate, seedOldApplication, signIn, test, uniqueEmail } from "./support/fixtures";

// La empresa gestiona sus ofertas desde el menú ⋮ de las tarjetas: editar, pausar y eliminar, con aviso a los postulantes.
test("la empresa oculta, vuelve a mostrar y elimina su oferta desde el menú de la tarjeta", async ({ page }) => {
  const run = Date.now().toString(36);
  const domain = `menu-${run}.com`;
  const company = `Menú ${run} SA`;
  await signIn(page, uniqueEmail("rrhh", domain));
  await onboardAsCompany(page, company, domain);
  const title = `Soporte técnico ${run}`;
  const job = await publishJobFor(company, title);
  const candidateId = await seedCandidate(uniqueEmail("postulante"));
  await seedOldApplication(job.id, candidateId, 1);

  // En Empleos, solo en sus propias ofertas aparece el menú.
  await page.goto(`/es?q=${encodeURIComponent(title)}`);
  const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: title }) });
  const menuButton = card.getByRole("button", { name: `Opciones de «${title}»` });
  await menuButton.click();
  const menu = page.getByRole("menu", { name: `Opciones de «${title}»` });
  await expect(menu.getByRole("menuitem")).toHaveText(["Editar", "Pausar", "Finalizar búsqueda", "Eliminar"]);
  await expect(menu.getByRole("menuitem", { name: "Editar" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(menu.getByRole("menuitem", { name: "Pausar" })).toBeFocused();
  await expectNoA11yViolations(page);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(menuButton).toBeFocused();

  // Pausar: pide confirmación, deja de verse y avisa a quien se postuló.
  await menuButton.click();
  await menu.getByRole("menuitem", { name: "Pausar" }).click();
  await expect(page.getByRole("alertdialog", { name: `¿Pausar «${title}»?` })).toBeVisible();
  await confirmDialog(page, "Sí, pausar");
  await expectToast(page, "Pausamos la oferta y avisamos a quienes se postularon.");
  await expect(card).toHaveCount(0);

  // En Mis ofertas se puede volver a mostrar.
  await page.goto("/es/panel/ofertas");
  const row = page.getByRole("article").filter({ has: page.getByRole("heading", { name: title }) });
  // Ahí la tarjeta no tiene botones sueltos: todo va en el ⋮, que además lleva a los postulantes.
  await expect(row.getByRole("link", { name: "Editar" })).toHaveCount(0);
  await row.getByRole("button", { name: `Opciones de «${title}»` }).click();
  await expect(page.getByRole("menu", { name: `Opciones de «${title}»` }).getByRole("menuitem")).toHaveText(["Ver postulantes", "Editar", "Volver a publicar", "Finalizar búsqueda", "Eliminar"]);
  await page.getByRole("menuitem", { name: "Volver a publicar" }).click();
  await confirmDialog(page, "Sí, publicar");
  await expectToast(page, "La oferta está publicada de nuevo.");

  // Eliminar: en rojo, con confirmación; desaparece también de Mis ofertas.
  await page.goto(`/es?q=${encodeURIComponent(title)}`);
  await menuButton.click();
  await menu.getByRole("menuitem", { name: "Eliminar" }).click();
  await confirmDialog(page, "Sí, eliminar");
  await expectToast(page, "Eliminamos la oferta y avisamos a quienes se postularon.");
  await expect(card).toHaveCount(0);
  await page.goto("/es/panel/ofertas");
  await expect(page.getByRole("heading", { name: title })).toHaveCount(0);

  // La postulante recibió los dos avisos (al eliminarla, su postulación pasa a "Búsqueda finalizada") y la conserva.
  const { data: notices } = await admin.from("notifications").select("kind, data").eq("user_id", candidateId).order("created_at");
  expect((notices ?? []).map((n) => n.kind)).toEqual(["job_paused", "application_status"]);
  expect((notices?.[1]?.data as { status?: string } | undefined)?.status).toBe("job_closed");
  const { count } = await admin.from("applications").select("id", { count: "exact", head: true }).eq("candidate_id", candidateId);
  expect(count).toBe(1);
});

test("en las ofertas de otras empresas no aparece el menú", async ({ page }) => {
  const run = Date.now().toString(36);
  const other = `Ajena ${run} SA`;
  await signIn(page, uniqueEmail("rrhh", `ajena-${run}.com`));
  await onboardAsCompany(page, other, `ajena-${run}.com`);
  const mine = `Mía ${run}`;
  await publishJobFor(other, mine);
  await signIn(page, uniqueEmail("rrhh", `propia-${run}.com`));
  await onboardAsCompany(page, `Propia ${run} SA`, `propia-${run}.com`);
  await page.goto(`/es?q=${encodeURIComponent(mine)}`);
  await expect(page.getByRole("heading", { name: mine })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Opciones de/ })).toHaveCount(0);
});
