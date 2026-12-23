import { expect, expectNoA11yViolations, onboardAsCandidate, onboardAsCompany, signIn, signInAsReader, test, uniqueEmail, PNG, SVG, expectToast, confirmDialog } from "./support/fixtures";

test.describe("perfil del candidato", () => {
  test("se edita por secciones y se ve en el perfil público", async ({ page }) => {
    await signIn(page, uniqueEmail("perfil"));
    await onboardAsCandidate(page, "Ana Pérez");
    await expectNoA11yViolations(page);

    // Datos básicos
    const basics = page.getByRole("region", { name: "Datos básicos" });
    await basics.getByLabel(/Titular/).fill("Frontend Junior · React");
    await basics.getByRole("textbox", { name: /Sobre mí/ }).fill("Me encanta hacer interfaces accesibles.");
    // Idiomas con nivel: se busca el idioma, se elige el nivel y se agregan los que hagan falta.
    await basics.getByRole("combobox", { name: "Idioma 1", exact: true }).fill("espa");
    await basics.getByRole("combobox", { name: "Idioma 1", exact: true }).press("Enter");
    await basics.getByLabel("Nivel del idioma 1").selectOption({ label: "Nativo o bilingüe" });
    await basics.getByRole("button", { name: "Agregar idioma" }).click();
    await expect(basics.getByRole("combobox", { name: "Idioma 2", exact: true })).toBeFocused();
    await page.keyboard.type("ingl");
    await page.keyboard.press("Enter");
    await basics.getByLabel("Nivel del idioma 2").selectOption({ label: "Profesional completo" });
    // El país, con el teclado: se escribe, se baja con la flecha y se elige con Enter.
    const country = basics.getByRole("combobox", { name: /País/ });
    await country.fill("urug");
    await country.press("ArrowDown");
    await country.press("Enter");
    await expect(country).toHaveValue("Uruguay");
    await basics.getByRole("button", { name: "Guardar" }).click();
    await expectToast(page, "Cambios guardados.");
    await page.reload();
    await expect(page.getByRole("region", { name: "Datos básicos" }).getByLabel(/Titular/)).toHaveValue("Frontend Junior · React");
    await expect(page.getByRole("region", { name: "Datos básicos" }).getByRole("combobox", { name: /País/ })).toHaveValue("Uruguay");
    await expect(basics.getByRole("combobox", { name: "Idioma 2", exact: true })).toHaveValue("Inglés");
    await expect(basics.getByLabel("Nivel del idioma 2")).toHaveValue("full_professional");

    // Habilidades
    const skills = page.getByRole("region", { name: "Habilidades" });
    await skills.getByLabel("Habilidad", { exact: true }).selectOption({ label: "React" });
    await skills.getByLabel("Nivel", { exact: true }).selectOption({ label: "Avanzado" });
    await skills.getByRole("button", { name: "Agregar habilidad" }).click();
    await expect(skills.getByRole("listitem").filter({ hasText: "React" })).toBeVisible();

    // Experiencia: primero con fechas al revés
    const experience = page.getByRole("region", { name: "Experiencia" });
    await experience.getByText("Agregar experiencia", { exact: true }).first().click();
    await experience.getByLabel(/Puesto/).fill("Pasante de desarrollo");
    await experience.getByLabel(/Empresa/).fill("Startup Uno");
    // La fecha se escribe a mano: las barras se agregan solas.
    await experience.getByLabel(/Inicio/).pressSequentially("01062025");
    await expect(experience.getByLabel(/Inicio/)).toHaveValue("01/06/2025");
    await experience.getByLabel(/Fin/).fill("15/01/2025");
    await experience.getByRole("button", { name: "Agregar experiencia" }).click();
    await expect(experience.getByText("La fecha de fin no puede ser anterior a la de inicio.")).toBeVisible();
    await expect(experience.getByLabel(/Fin/)).toBeFocused();
    await experience.getByLabel(/Fin/).fill("");
    await experience.getByRole("button", { name: "Agregar experiencia" }).click();
    await expect(experience.getByText("Completá la fecha de fin o marcá que sigue en curso.")).toBeVisible();
    await experience.getByLabel(/Fin/).fill("31/12/2025");
    await experience.getByRole("button", { name: "Agregar experiencia" }).click();
    await expect(experience.getByRole("heading", { name: "Pasante de desarrollo" })).toBeVisible();
    // Lo ya cargado también se edita.
    await experience.getByText("Editar Pasante de desarrollo").click();
    const editing = experience.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Pasante de desarrollo" }) });
    await expect(editing.getByLabel(/Inicio/)).toHaveValue("01/06/2025");
    await editing.getByLabel(/Puesto/).fill("Desarrollador junior");
    await editing.getByRole("button", { name: "Guardar" }).click();
    await expect(experience.getByRole("heading", { name: "Desarrollador junior" })).toBeVisible();

    // Formación en curso: sin fecha de fin, se muestra "Actualidad".
    const education = page.getByRole("region", { name: "Formación" });
    await education.getByText("Agregar formación", { exact: true }).first().click();
    await education.getByLabel(/Título o curso/).fill("Tecnicatura en Programación");
    await education.getByLabel(/Institución/).fill("UTN");
    // O se elige en el calendario, con selector de mes y de año.
    await education.getByRole("button", { name: "Elegir la fecha en el calendario" }).first().click();
    const calendar = page.getByRole("dialog", { name: "Calendario" });
    await calendar.getByRole("combobox", { name: "Año" }).selectOption("2024");
    await calendar.getByRole("combobox", { name: "Mes" }).selectOption({ label: "marzo" });
    await expectNoA11yViolations(page);
    await calendar.getByRole("button", { name: /^viernes, 1 de marzo de 2024$/ }).click();
    await expect(calendar).toBeHidden();
    await expect(education.getByLabel(/Inicio/)).toHaveValue("01/03/2024");
    // En curso: "Fin" no desaparece, queda deshabilitado.
    await education.getByLabel("Lo estoy cursando").check();
    await expect(education.getByLabel(/Fin/)).toBeDisabled();
    await education.getByRole("button", { name: "Agregar formación" }).click();
    await expect(education.getByText(/Actualidad/)).toBeVisible();

    // Proyecto
    const projects = page.getByRole("region", { name: "Proyectos" });
    await projects.getByText("Agregar proyecto", { exact: true }).first().click();
    await projects.getByLabel(/Título/).fill("Clon accesible de un todo-list");
    await projects.getByLabel(/^Enlace/).fill("ana.dev/todo");
    await projects.getByRole("button", { name: "Agregar proyecto" }).click();
    await expect(projects.getByRole("heading", { name: "Clon accesible de un todo-list" })).toBeVisible();

    // Expectativa salarial (privada)
    const salary = page.getByRole("region", { name: "Expectativa salarial" });
    await salary.getByLabel(/Monto/).fill("1200");
    await salary.getByRole("button", { name: "Guardar" }).click();
    await expectToast(page, "Cambios guardados.");

    // Perfil público
    await page.getByRole("link", { name: "Vista previa" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Ana Pérez" })).toBeVisible();
    await expect(page.getByText("Frontend Junior · React", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Clon accesible de un todo-list" })).toBeVisible();
    await expect(page.getByText("Español (Nativo o bilingüe) · Inglés (Profesional completo)")).toBeVisible();
    await expect(page.getByText("1200")).toBeHidden();
    await expectNoA11yViolations(page);
  });

  test("la visibilidad y el bloqueo deciden quién ve el perfil", async ({ browser }) => {
    const domain = `bloqueada-${Date.now()}${Math.random().toString(36).slice(2, 6)}.com`;

    // La empresa que después va a quedar bloqueada
    const companyPage = await (await browser.newContext()).newPage();
    await signIn(companyPage, uniqueEmail("rrhh", domain));
    await onboardAsCompany(companyPage, `Empleador ${domain}`, domain);

    // La candidata
    const page = await (await browser.newContext()).newPage();
    await signIn(page, uniqueEmail("privada"));
    await onboardAsCandidate(page, "Beto Gómez");
    const publicUrl = await page.getByRole("link", { name: "Vista previa" }).getAttribute("href");

    // Otra candidata, con su cuenta (el perfil es solo con sesión: un visitante nunca lo ve).
    const reader = await (await browser.newContext()).newPage();
    await signInAsReader(reader);
    const anonymous = await (await browser.newContext()).newPage();

    // Por defecto: solo empresas. Quien no ingresó va a ingresar y otra candidata no lo ve; la empresa sí.
    await anonymous.goto(publicUrl!);
    await expect(anonymous).toHaveURL(/\/es\/ingresar\?.*motivo=profile/);
    expect((await reader.goto(publicUrl!))?.status()).toBe(404);
    expect((await companyPage.goto(publicUrl!))?.status()).toBe(200);

    // Lo hace público: otra persona con cuenta ya lo ve (quien no ingresó sigue yendo a ingresar).
    const preferences = page.getByRole("region", { name: "Disponibilidad y privacidad" });
    await preferences.getByLabel(/^Público/).check();
    await preferences.getByRole("button", { name: "Guardar" }).click();
    await expectToast(page, "Cambios guardados.");
    // Con la suite cargada, el servidor de desarrollo puede tardar en reflejarlo: se reintenta unos segundos.
    await expect.poll(async () => (await reader.goto(publicUrl!))?.status(), { timeout: 15_000 }).toBe(200);
    await anonymous.goto(publicUrl!);
    await expect(anonymous).toHaveURL(/\/es\/ingresar\?.*motivo=profile/);

    // Bloquea a su empleador: la empresa deja de verlo aunque sea público.
    const blocked = page.getByRole("region", { name: "Empresas bloqueadas" });
    await blocked.getByLabel(/Buscar empresa/).fill(domain);
    await blocked.getByRole("button", { name: "Buscar" }).click();
    await blocked.getByRole("button", { name: /^Bloquear/ }).click();
    await expect(blocked.getByRole("button", { name: /^Desbloquear/ })).toBeVisible();
    await expect.poll(async () => (await companyPage.goto(publicUrl!))?.status(), { timeout: 15_000 }).toBe(404);
  });

  test("la foto de perfil se sube, se ve en público y se puede quitar", async ({ page }) => {
    await signIn(page, uniqueEmail("foto"));
    await onboardAsCandidate(page, "Flor Foto");
    const person = page.getByRole("region", { name: "Datos personales" });

    // Sin foto: se ven las iniciales.
    await expect(person.getByText("FF", { exact: true })).toBeVisible();

    await person.getByLabel(/^Foto de perfil/).setInputFiles({ name: "foto.svg", mimeType: "image/png", buffer: SVG });
    await person.getByRole("button", { name: "Guardar foto" }).click();
    await expect(person.getByText("Usá una imagen PNG, JPEG o WebP.")).toBeVisible();
    await person.getByLabel(/^Foto de perfil/).setInputFiles({ name: "grande.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(4_100_000, 1) });
    await expect(person.getByText("La imagen pesa más de 4 MB. Elegí una más liviana.")).toBeVisible();

    await person.getByLabel(/^Foto de perfil/).setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: PNG });
    await person.getByRole("button", { name: "Guardar foto" }).click();
    await expectToast(page, "Foto de perfil actualizada.");
    const photo = person.locator("img[src*='/avatars/']");
    await expect(photo).toBeVisible();
    expect(await photo.getAttribute("src")).toMatch(/\/avatars\/[0-9a-f-]{36}\/[0-9a-f]{32}\.webp$/);

    // El perfil público la muestra.
    const preferences = page.getByRole("region", { name: "Disponibilidad y privacidad" });
    await preferences.getByLabel(/^Público/).check();
    await preferences.getByRole("button", { name: "Guardar" }).click();
    await expectToast(page, "Cambios guardados.");
    await page.getByRole("link", { name: "Vista previa" }).click();
    await expect(page.getByRole("main").locator("img[src*='/avatars/']")).toBeVisible();

    await page.goto("/es/perfil");
    await page.getByRole("region", { name: "Datos personales" }).getByRole("button", { name: "Quitar", exact: true }).click();
    await confirmDialog(page, "Sí, quitar");
    await expect(page.getByRole("region", { name: "Datos personales" }).locator("img[src*='/avatars/']")).toHaveCount(0);
  });
  test("la portada se sube, se ve arriba del perfil público y se puede quitar", async ({ page }) => {
    await signIn(page, uniqueEmail("portada"));
    await onboardAsCandidate(page, "Pato Portada");
    const person = page.getByRole("region", { name: "Datos personales" });

    await person.getByLabel(/^Portada/).setInputFiles({ name: "portada.png", mimeType: "image/png", buffer: PNG });
    await person.getByRole("button", { name: "Guardar portada" }).click();
    await expectToast(page, "Portada actualizada.");
    const cover = person.locator("img[src*='/candidate-covers/']");
    await expect(cover).toBeVisible();
    expect(await cover.getAttribute("src")).toMatch(/\/candidate-covers\/[0-9a-f-]{36}\/[0-9a-f]{32}\.webp$/);

    // El perfil público la muestra arriba, con la foto (o las iniciales) montada sobre el borde.
    const preferences = page.getByRole("region", { name: "Disponibilidad y privacidad" });
    await preferences.getByLabel(/^Público/).check();
    await preferences.getByRole("button", { name: "Guardar" }).click();
    await expectToast(page, "Cambios guardados.");
    await page.getByRole("link", { name: "Vista previa" }).click();
    await expect(page.getByRole("main").locator("img[src*='/candidate-covers/']")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Pato Portada" })).toBeVisible();
    await expectNoA11yViolations(page);

    await page.goto("/es/perfil");
    await page.getByRole("region", { name: "Datos personales" }).getByRole("button", { name: "Quitar", exact: true }).click();
    await confirmDialog(page, "Sí, quitar");
    await expect(page.getByRole("region", { name: "Datos personales" }).locator("img[src*='/candidate-covers/']")).toHaveCount(0);
  });
});
