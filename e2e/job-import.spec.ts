import { admin, expect, expectNoA11yViolations, expectToast, onboardAsCompany, signIn, test, uniqueEmail } from "./support/fixtures";

// La respuesta de Claude es fija (JOB_IMPORT_FAKE): una posición, o tres si el texto dice "varias".
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);

test("la empresa crea una oferta desde una imagen y varias desde un texto, revisando cada posición", async ({ page }) => {
  test.slow();
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const companyName = `Generadora ${run}`;
  await signIn(page, uniqueEmail("rrhh", `gen-${run}.com`));
  await onboardAsCompany(page, companyName, `gen-${run}.com`);
  await page.goto("/es/panel/ofertas/nueva");

  // Las dos opciones van primero, con su descripción, y los botones arrancan desactivados.
  const section = page.getByRole("region", { name: "Crear desde una imagen o un texto" });
  await expect(section.getByText(/PNG, JPG, WebP o PDF, hasta 5 MB/)).toBeVisible();
  await expect(section.getByText(/Pegá la oferta tal cual/)).toBeVisible();
  const [imageButton, textButton] = [section.getByRole("button", { name: "Generar oferta" }).first(), section.getByRole("button", { name: "Generar oferta" }).last()];
  await expect(imageButton).toBeDisabled();
  await expect(textButton).toBeDisabled();
  await expectNoA11yViolations(page);

  // Un archivo que no es imagen ni PDF: se avisa y el botón sigue desactivado.
  const file = section.getByLabel("Imagen o PDF de la oferta");
  await file.setInputFiles({ name: "oferta.png", mimeType: "image/png", buffer: Buffer.from("no soy una imagen") });
  await expect(section.getByText("El archivo tiene que ser una imagen PNG, JPG o WebP, o un PDF.")).toBeVisible();
  await expect(imageButton).toBeDisabled();

  // Una imagen: completa el formulario y dice qué revisar.
  await file.setInputFiles({ name: "oferta.png", mimeType: "image/png", buffer: PNG });
  await expect(imageButton).toBeEnabled();
  await imageButton.click();
  await expect(section.getByText("¡Listo! Completamos el formulario.")).toBeVisible();
  await expect(section.getByRole("listitem").filter({ hasText: "Modalidad" })).toContainText("lo dedujimos de una pista");
  await expect(section.getByRole("listitem").filter({ hasText: "Tipo de contrato" })).toContainText("no estaba en la oferta");
  await expect(page.locator("#job-form").getByRole("textbox", { name: /^Puesto/ })).toHaveValue("Senior Software Engineer – Full Stack");
  await expect(page.locator("#job-form").getByRole("combobox", { name: /^Seniority/ })).toHaveValue("senior");
  await expect(page.getByRole("group", { name: "Requisitos" }).getByRole("textbox", { name: "Requisito 2", exact: true })).toHaveValue("Python");
  await expect(page.locator("#job-form")).toContainText("#Hiring #FullStackDeveloper #RemoteJobs");
  await expectNoA11yViolations(page);
  // No se guardó nada todavía.
  const { data: company } = await admin.from("companies").select("id").eq("name", companyName).single();
  expect((await admin.from("jobs").select("id", { count: "exact", head: true }).eq("company_id", company!.id)).count).toBe(0);

  // Al irse a otra sección y volver, el texto pegado y la imagen elegida ya no están.
  await section.getByLabel("Texto de la oferta").fill("Un texto que quedó a medio pegar en la caja de la oferta.");
  await page.getByRole("link", { name: "Empleos", exact: true }).first().click();
  await page.waitForURL("/es");
  await page.getByRole("link", { name: "Publicar empleo" }).first().click();
  await page.waitForURL("/es/panel/ofertas/nueva");
  await expect(section.getByLabel("Texto de la oferta")).toHaveValue("");
  await expect(section.getByLabel("Imagen o PDF de la oferta")).toHaveValue("");
  await expect(section.getByText("¡Listo! Completamos el formulario.")).toHaveCount(0);

  // Un texto corto no habilita el botón.
  const text = section.getByLabel("Texto de la oferta");
  await text.fill("Buscamos dev");
  await expect(section.getByText("Pegá al menos 50 caracteres.")).toBeVisible();
  await expect(textButton).toBeDisabled();

  // Con varias posiciones se abre el asistente. Salir pide confirmación; si confirma, no se crea nada.
  const several = "Estamos buscando varias personas para el equipo de producto en Córdoba: backend, diseño y QA.";
  await text.fill(several);
  await textButton.click();
  const wizard = page.getByRole("dialog", { name: /Revisá las 3 posiciones/ });
  await expect(wizard).toBeVisible();
  await page.keyboard.press("Escape");
  const exit = page.getByRole("alertdialog", { name: "¿Salir sin crear las ofertas?" });
  await expect(exit).toContainText("Vas a perder las 3 posiciones generadas");
  await expect(exit.getByRole("button", { name: "Seguir revisando" })).toBeFocused();
  await exit.getByRole("button", { name: "Salir y descartar" }).click();
  await expect(wizard).toHaveCount(0);

  await textButton.click();
  await expect(wizard).toBeVisible();
  await expect(wizard.getByRole("heading", { name: /^Posición 1 de 3/ })).toBeFocused();
  await expectNoA11yViolations(page);
  // La X y un clic afuera también avisan; "Seguir revisando" vuelve al asistente.
  await wizard.getByRole("button", { name: "Cerrar" }).click();
  await exit.getByRole("button", { name: "Seguir revisando" }).click();
  await expect(exit).toBeHidden();
  await page.mouse.click(4, 4);
  await expect(exit).toBeVisible();
  await exit.getByRole("button", { name: "Seguir revisando" }).click();
  await expect(wizard).toBeVisible();

  // Esc en el calendario de la fecha de cierre cierra solo el calendario (no pide salir del asistente).
  await wizard.getByRole("button", { name: "Elegir la fecha en el calendario" }).click();
  const calendar = wizard.getByRole("dialog", { name: "Calendario" });
  await expect(calendar).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(calendar).toHaveCount(0);
  await expect(exit).toBeHidden();
  await expect(wizard).toBeVisible();

  // Posición 1: se corrige ahí mismo y "Siguiente".
  await wizard.getByRole("textbox", { name: /^Puesto/ }).fill("Backend Developer Semi Senior");
  await wizard.getByRole("button", { name: "Siguiente" }).click();
  await expect(wizard.getByRole("heading", { name: /^Posición 2 de 3/ })).toBeFocused();
  // Posición 2: sin puesto no avanza, y el foco va al campo.
  await wizard.getByRole("textbox", { name: /^Puesto/ }).fill("");
  await wizard.getByRole("button", { name: "Siguiente" }).click();
  await expect(wizard.getByText("Revisá los campos marcados antes de seguir.")).toBeVisible();
  await expect(wizard.getByRole("textbox", { name: /^Puesto/ })).toBeFocused();
  await wizard.getByRole("textbox", { name: /^Puesto/ }).fill("Diseñadora UX/UI Junior");
  // "Volver" conserva lo cambiado en la anterior.
  await wizard.getByRole("button", { name: "Volver" }).click();
  await expect(wizard.getByRole("textbox", { name: /^Puesto/ })).toHaveValue("Backend Developer Semi Senior");
  await wizard.getByRole("button", { name: "Siguiente" }).click();
  await expect(wizard.getByRole("textbox", { name: /^Puesto/ })).toHaveValue("Diseñadora UX/UI Junior");
  await wizard.getByRole("button", { name: "Siguiente" }).click();
  // Posición 3: se descarta y pasa a confirmar.
  await expect(wizard.getByRole("heading", { name: /^Posición 3 de 3/ })).toBeFocused();
  await wizard.getByRole("button", { name: "Descartar esta posición" }).click();
  await expect(wizard.getByRole("heading", { name: "¿Qué hacemos con las 2 ofertas?" })).toBeFocused();
  await expect(wizard.getByRole("region", { name: "Se crean (2)" })).toContainText("Backend Developer Semi Senior");
  await expect(wizard.getByRole("region", { name: "Descartadas (1)" })).toContainText("QA Analyst Trainee");
  await expectNoA11yViolations(page);
  await wizard.getByRole("button", { name: "Publicar las 2 ofertas" }).click();
  await expectToast(page, "Publicamos las ofertas");
  await page.waitForURL("/es/panel/ofertas");

  // Se publicaron solo las dos confirmadas, con lo corregido y sus requisitos.
  const { data: jobs } = await admin.from("jobs").select("title, status, job_requirements(name)").eq("company_id", company!.id).order("title");
  expect(jobs?.map((j) => [j.title, j.status])).toEqual([
    ["Backend Developer Semi Senior", "published"],
    ["Diseñadora UX/UI Junior", "published"],
  ]);
  expect(jobs?.[0].job_requirements.map((r) => r.name)).toEqual(["Node.js", "PostgreSQL"]);
});
