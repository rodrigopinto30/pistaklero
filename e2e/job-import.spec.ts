import { admin, expect, expectNoA11yViolations, expectToast, onboardAsCompany, signIn, test, uniqueEmail } from "./support/fixtures";

// La respuesta de Claude es fija (JOB_IMPORT_FAKE): una posición, o tres si el texto dice "varias".
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);

test("la empresa crea una oferta desde una imagen y varias desde un texto, como borradores", async ({ page }) => {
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

  // Un texto corto no habilita el botón; uno con varias posiciones las ofrece como borradores.
  const text = section.getByLabel("Texto de la oferta");
  await text.fill("Buscamos dev");
  await expect(section.getByText("Pegá al menos 50 caracteres.")).toBeVisible();
  await expect(textButton).toBeDisabled();
  await text.fill("Estamos buscando varias personas para el equipo de producto en Córdoba: backend, diseño y QA.");
  await textButton.click();
  const review = section.getByRole("heading", { name: /Encontramos 3 posiciones/ });
  await expect(review).toBeFocused();
  await expectNoA11yViolations(page);
  await section.getByRole("checkbox", { name: /QA Analyst Trainee/ }).uncheck();
  await section.getByRole("button", { name: "Crear borradores" }).click();
  await expectToast(page, "Creamos los borradores");
  await page.waitForURL(/\/es\/panel\/ofertas\?status=draft$/);
  await expect(page.getByRole("article").filter({ hasText: "Desarrolladora Backend Semi Senior" }).getByText("Borrador", { exact: true })).toBeVisible();
  await expect(page.getByRole("article").filter({ hasText: "Diseñadora UX/UI Junior" })).toBeVisible();

  // Ninguna se publicó: quedan dos borradores, con sus requisitos.
  const { data: jobs } = await admin.from("jobs").select("title, status, job_requirements(name)").eq("company_id", company!.id).order("title");
  expect(jobs?.map((j) => [j.title, j.status])).toEqual([
    ["Desarrolladora Backend Semi Senior", "draft"],
    ["Diseñadora UX/UI Junior", "draft"],
  ]);
  expect(jobs?.[0].job_requirements.map((r) => r.name)).toEqual(["Node.js", "PostgreSQL"]);
});
