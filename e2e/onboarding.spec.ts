import { admin, chooseArea, expect, expectNoA11yViolations, fillPersonName, openAccountMenu, signIn, test, uniqueEmail } from "./support/fixtures";

test("una candidata elige su rol y queda registrada", async ({ page }) => {
  await signIn(page, uniqueEmail("candidata"));
  await page.waitForURL("/es/bienvenida");

  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText("Elegí una de las dos opciones.")).toBeVisible();

  await page.getByLabel(/Busco trabajo/).check();
  await expect(page.getByLabel(/Nombre de la empresa/)).toBeHidden();
  await fillPersonName(page, "Ana Pérez");
  await page.getByLabel(/Titular/).fill("Frontend Junior");
  // El área de trabajo es obligatoria (una sola, con un selector).
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText("Elegí tu área de trabajo.")).toBeVisible();
  await expect(page.getByRole("combobox", { name: /En qué área trabajás/ })).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel(/Titular/)).toHaveValue("Frontend Junior");
  await chooseArea(page, "Datos y analítica");
  // Desde abajo del formulario: el perfil igual se abre arriba, no en el pie.
  await page.setViewportSize({ width: 390, height: 600 });
  await page.getByRole("button", { name: "Continuar" }).scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Continuar" }).click();

  await page.waitForURL("/es/perfil");
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(page.getByRole("link", { name: "Completá tu registro" })).toBeHidden();
  const menu = await openAccountMenu(page);
  await expect(menu.getByRole("menuitem", { name: "Mi perfil" })).toBeVisible();
});

test("una empresa con email de su dominio, y el mismo dominio no se repite", async ({ browser }) => {
  const domain = `acme-${Date.now()}.com`;

  const first = await (await browser.newContext()).newPage();
  await signIn(first, uniqueEmail("rrhh", domain));
  await first.waitForURL("/es/bienvenida");
  await first.getByLabel(/Busco talento/).check();
  await fillPersonName(first, "Rita Reclutadora");
  await first.getByLabel(/Sitio web/).fill(domain);
  await first.getByRole("button", { name: "Continuar" }).click();
  await expect(first.getByLabel(/Nombre de la empresa/)).toBeFocused();
  await expect(first.getByLabel(/Sitio web/)).toHaveValue(domain);
  await first.getByLabel(/Nombre de la empresa/).fill("Acme");
  await first.getByRole("button", { name: "Continuar" }).click();
  // Sigue directo a armar la página de la empresa.
  await first.waitForURL("/es/panel/empresa");

  const second = await (await browser.newContext()).newPage();
  await signIn(second, uniqueEmail("otra", domain));
  await second.waitForURL("/es/bienvenida");
  await second.getByLabel(/Busco talento/).check();
  await fillPersonName(second, "Rita Reclutadora");
  await second.getByLabel(/Nombre de la empresa/).fill("Acme Copia");
  await second.getByLabel(/Sitio web/).fill(`https://www.${domain}`);
  await second.getByRole("button", { name: "Continuar" }).click();
  await expect(second.getByText("Esa empresa ya está en Pistaklero")).toBeVisible();
});

test("quien entra con Google ve su nombre precargado y elige si usa su foto", async ({ page }) => {
  // Una cuenta como las que crea el ingreso con Google: nombre y foto en los metadatos.
  const email = uniqueEmail("google");
  const { error } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { full_name: "Gabriela Gómez", avatar_url: "https://lh3.googleusercontent.com/a/foto-de-prueba" },
  });
  if (error) throw error;
  // La foto la sirve Google: en el test, una imagen local.
  await page.route("https://lh3.googleusercontent.com/**", (route) =>
    route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56"><rect width="56" height="56" fill="#888"/></svg>' })
  );

  const userId = await signIn(page, email, "/es/bienvenida?role=candidate");
  await page.waitForURL(/\/es\/bienvenida/);

  await expect(page.getByLabel(/^Nombre(?! de)/)).toHaveValue("Gabriela");
  await expect(page.getByLabel(/^Apellido/)).toHaveValue("Gómez");
  // La foto no se usa sola: la casilla viene desmarcada.
  const usePhoto = page.getByRole("checkbox", { name: "Usar mi foto de Google como foto de perfil" });
  await expect(usePhoto).not.toBeChecked();
  await expect(page.locator('img[src^="https://lh3.googleusercontent.com/"]')).toBeVisible();
  await expectNoA11yViolations(page);

  await chooseArea(page);
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.waitForURL("/es/perfil");
  const { data: person } = await admin.from("people").select("avatar_path").eq("user_id", userId).single();
  expect(person?.avatar_path).toBeNull();
});
