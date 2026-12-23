import { admin, expect, expectNoA11yViolations, expectToast, onboardAsCompany, seedCandidate, signIn, signInAsReadyCandidate, test, uniqueEmail, waitForHydration } from "./support/fixtures";

test("las empresas exploran talento, ven también los «solo empresas» y lo guardan", async ({ page }) => {
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const visible = `Tala Visible${run}`;
  const visibleId = await seedCandidate(uniqueEmail("talento"), visible);
  // Su trabajo actual aparece en la tarjeta.
  await admin.from("candidate_experiences").insert({ candidate_id: visibleId, title: "Frontend Developer", company_name: `Acme ${run}`, start_date: "2022-01-01" });

  // La empresa sí: busca por nombre desde el buscador del encabezado.
  const domain = `talento-${run}.com`;
  await signIn(page, uniqueEmail("rrhh", domain));
  await onboardAsCompany(page, `Busca Talento ${run}`, domain);
  await page.getByRole("navigation", { name: "Secciones" }).first().getByRole("link", { name: "Talento" }).click();
  await expect(page).toHaveURL("/es/talento");
  await expect(page.getByRole("heading", { level: 1, name: "Talento" })).toBeVisible();
  await expectNoA11yViolations(page);
  await page.getByRole("searchbox", { name: "Nombre, puesto o habilidad" }).fill(`Visible${run}`);
  await page.getByRole("searchbox", { name: "Nombre, puesto o habilidad" }).press("Enter");
  await expect(page.getByRole("status")).toHaveText(`1 perfil para «Visible${run}»`);
  const card = page.getByRole("article", { name: visible });
  await expect(card).toContainText(`Frontend Developer en Acme ${run}`);

  // La guarda desde la tarjeta: queda en "Perfiles guardados" del equipo, con quién la guardó.
  await page.getByRole("button", { name: `Guardar el perfil de ${visible}` }).click();
  await expectToast(page, "Guardamos el perfil");
  await expect(page.getByRole("button", { name: `Quitar a ${visible} de guardados` })).toHaveAttribute("aria-pressed", "true");
  await page.goto("/es/guardados");
  const savedPeople = page.getByRole("region", { name: "Perfiles guardados" });
  await expect(savedPeople.getByRole("heading", { name: visible })).toBeVisible();
  await expect(savedPeople.getByText("Guardado por Rita Reclutadora")).toBeVisible();
  await expectNoA11yViolations(page);

  // En su perfil, el botón muestra que ya está guardada (y se puede quitar).
  await savedPeople.getByRole("link", { name: visible, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: visible })).toBeVisible();
  const saveButton = page.getByRole("button", { name: "Guardado" });
  await expect(saveButton).toHaveAttribute("aria-pressed", "true");
  await saveButton.click();
  await expectToast(page, "Lo quitamos de guardados");
  await page.goto("/es/guardados");
  await expect(page.getByText("Todavía no guardaron perfiles.")).toBeVisible();
});

test("una candidata también ve Talento, pero solo los perfiles públicos y sin los botones de las empresas", async ({ page }) => {
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const publicName = `Tala Publica${run}`;
  const privateName = `Tala Privada${run}`;
  const publicId = await seedCandidate(uniqueEmail("publica"), publicName);
  await admin.from("candidates").update({ visibility: "public", headline: "Analista de datos" }).eq("user_id", publicId);
  // «Solo empresas» (lo que tenían todas las cuentas hasta ahora).
  await seedCandidate(uniqueEmail("privada"), privateName);

  await signInAsReadyCandidate(page, "Cami Candidata");
  const tabs = page.getByRole("navigation", { name: "Secciones" }).first();
  await tabs.getByRole("link", { name: "Talento" }).click();
  await expect(page).toHaveURL("/es/talento");
  await expect(page.getByRole("heading", { level: 1, name: "Talento" })).toBeVisible();
  await expectNoA11yViolations(page);

  // Encuentra a la pública…
  await page.goto(`/es/talento?q=Publica${run}`);
  const card = page.getByRole("article", { name: publicName });
  await expect(card).toBeVisible();
  await expect(card).toContainText("Analista de datos");
  // …sin guardar ni escribir (eso es de las empresas), y sin la invitación de los visitantes.
  await expect(card.getByRole("button")).toHaveCount(0);
  await expect(page.getByText(/Una muestra de/)).toHaveCount(0);
  // …y no a la que eligió «solo empresas».
  await page.goto(`/es/talento?q=Privada${run}`);
  await expect(page.getByRole("article", { name: privateName })).toHaveCount(0);

  // Abre el perfil público desde la tarjeta.
  await page.goto(`/es/talento?q=Publica${run}`);
  await page.getByRole("article", { name: publicName }).getByRole("link", { name: publicName }).click();
  await expect(page.getByRole("heading", { level: 1, name: publicName })).toBeVisible();
});

test("un visitante ve la pestaña Talento, una muestra difuminada de perfiles públicos y no el total", async ({ page, request }) => {
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const word = `Muestra${run}`;
  // Siete públicos (más de los que entran en la muestra) y uno «solo empresas» que no debe aparecer.
  await Promise.all(
    Array.from({ length: 7 }, async (_, i) => {
      const id = await seedCandidate(uniqueEmail(`muestra${i}`), `Tala ${word} ${i + 1}`);
      await admin.from("candidates").update({ visibility: "public" }).eq("user_id", id);
    })
  );
  await seedCandidate(uniqueEmail("muestra-privada"), `Tala ${word} Privada`);

  await page.goto("/es");
  await page.getByRole("navigation", { name: "Secciones" }).first().getByRole("link", { name: "Talento" }).click();
  await expect(page).toHaveURL("/es/talento");
  await expectNoA11yViolations(page);

  await page.goto(`/es/talento?q=${word}`);
  await waitForHydration(page);
  // En compu: 2 filas de 3. Hay 7 públicos, pero llegan 6, sin el total.
  await expect(page.getByRole("article")).toHaveCount(6);
  await expect(page.getByText("Una muestra de los perfiles. Ingresá para verlos todos.")).toBeVisible();
  await expect(page.getByText(/\b\d+ perfiles?\b/)).toHaveCount(0);
  await expect(page.getByRole("article", { name: `Tala ${word} Privada` })).toHaveCount(0);
  const invite = page.getByRole("region", { name: "Ingresá para ver todos los perfiles" });
  await expect(invite.getByRole("link", { name: "Ingresar" })).toHaveAttribute("href", new RegExp(`/es/ingresar\\?next=%2Fes%2Ftalento%3Fq%3D${word}$`));
  await expectNoA11yViolations(page);

  // Lo que viaja en la respuesta (no solo lo que se ve): como mucho 6 perfiles, aunque se pida otra página.
  const body = await (await request.get(`/es/talento?q=${word}&page=3`)).text();
  const names = new Set(body.match(new RegExp(`Tala ${word} \\d+`, "g")));
  expect(names.size).toBe(6);
  expect(body).not.toContain("total_count");
});
