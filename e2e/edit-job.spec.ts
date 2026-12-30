import type { Page } from "@playwright/test";
import { admin, expect, expectNoA11yViolations, expectToast, onboardAsCompany, publishJobFor, seedCandidate, seedOldApplication, signIn, signInAsAdmin, test, uniqueEmail, addQuestions } from "./support/fixtures";

// Una oferta importada a mano, directo en la base (como la deja «Importar una oferta»).
async function seedImportedJob(run: string, title: string) {
  const { data: official } = await admin.rpc("official_company_id");
  const { data: job, error } = await admin
    .from("jobs")
    .insert({
      company_id: official!,
      source: "imported",
      external_provider: "manual",
      external_employer: true,
      employer_name: `Origen ${run}`,
      employer_website: `https://origen-${run}.com`,
      external_url: `https://origen-${run}.com/empleos/1`,
      title,
      summary: "Responder consultas de clientes por chat y por correo.",
      language: "es",
      seniority: "junior",
      employment_type: "full_time",
      work_mode: "remote",
      status: "published",
      valid_through: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    })
    .select("id, slug")
    .single();
  if (error) throw error;
  return job!;
}

test("el admin edita una oferta importada: cualquier dato, desde la oferta y desde Mis ofertas", async ({ page, browser }) => {
  test.slow();
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const title = `Soporte editable ${run}`;
  const job = await seedImportedJob(run, title);
  await signInAsAdmin(page);

  // Desde la oferta: la barra de moderación suma «Editar».
  await page.goto(`/es/empleos/${job.slug}`);
  await page.getByRole("region", { name: "Moderación" }).getByRole("link", { name: "Editar" }).click();
  await expect(page).toHaveURL(new RegExp(`/es/panel/ofertas/${job.id}/editar$`));
  await expect(page.getByRole("heading", { level: 1, name: "Editar oferta importada" })).toBeVisible();

  // El formulario trae lo guardado, y «Guardar cambios» espera a que algo cambie.
  const form = page.getByRole("main");
  await expect(form.getByLabel(/^Puesto/)).toHaveValue(title);
  await expect(form.getByRole("textbox", { name: /^Empresa/ })).toHaveValue(`Origen ${run}`);
  await expect(form.getByLabel(/^Enlace a la oferta o al posteo original/)).toHaveValue(`https://origen-${run}.com/empleos/1`);
  const save = form.getByRole("button", { name: "Guardar cambios" });
  await expect(save).toHaveAttribute("aria-disabled", "true");
  await expectNoA11yViolations(page);

  // Se cambia casi todo: empresa, sitio, enlace, puesto, descripción, requisito, nivel, ciudad y salario.
  await form.getByRole("textbox", { name: /^Empresa/ }).fill(`Nueva ${run}`);
  await form.getByLabel(/^Sitio de la empresa/).fill(`https://nueva-${run}.com`);
  await form.getByLabel(/^Enlace a la oferta o al posteo original/).fill(`https://nueva-${run}.com/empleos/9`);
  await form.getByLabel(/^Puesto/).fill(`${title} (corregido)`);
  await form.getByRole("textbox", { name: /^Descripción de la oferta/ }).fill("Atender consultas de clientes y escalar los casos difíciles al equipo técnico.");
  await form.getByRole("textbox", { name: "Requisito 1", exact: true }).fill("Atención al cliente");
  await form.getByRole("spinbutton", { name: /^Años .*requisito 1/i }).fill("2");
  await form.getByLabel(/^Seniority/).selectOption("senior");
  await form.getByLabel(/^Ciudad/).fill("Montevideo");
  await form.getByLabel(/^Mínimo/).fill("2000");
  await form.getByLabel(/^Máximo/).fill("3000");
  await form.getByLabel(/^Moneda/).selectOption("USD");
  await form.getByLabel(/^Período/).selectOption("month");
  await form.getByLabel(/^Bruto o neto/).selectOption("gross");
  await expect(save).not.toHaveAttribute("aria-disabled");
  await save.click();
  await expectToast(page, "Oferta guardada.");
  // Se queda en la página con lo guardado (no vuelve a lo anterior) y el botón espera el próximo cambio.
  await expect(form.getByLabel(/^Puesto/)).toHaveValue(`${title} (corregido)`);
  await expect(form.getByRole("textbox", { name: /^Empresa/ })).toHaveValue(`Nueva ${run}`);
  await expect(form.getByRole("textbox", { name: "Requisito 1", exact: true })).toHaveValue("Atención al cliente");
  await expect(save).toHaveAttribute("aria-disabled", "true");

  const { data: saved } = await admin.from("jobs").select("*").eq("id", job.id).single();
  expect(saved).toMatchObject({
    employer_name: `Nueva ${run}`,
    employer_website: `https://nueva-${run}.com`,
    external_url: `https://nueva-${run}.com/empleos/9`,
    title: `${title} (corregido)`,
    seniority: "senior",
    city: "Montevideo",
    salary_min: 2000,
    salary_max: 3000,
    salary_currency: "USD",
    status: "published",
    external_employer: true,
    source: "imported",
  });
  expect(saved!.summary).toContain("escalar los casos difíciles");
  const { data: requirements } = await admin.from("job_requirements").select("name, years").eq("job_id", job.id);
  expect(requirements).toEqual([{ name: "Atención al cliente", years: 2 }]);

  // Se ve ya en el sitio: con el nombre nuevo, el sueldo y los requisitos, y se encuentra por el nombre nuevo.
  await page.goto(`/es/empleos/${job.slug}`);
  const detail = page.getByRole("article", { name: `${title} (corregido)` });
  await expect(detail.getByText(`Nueva ${run}`)).toBeVisible();
  await expect(detail.getByText("Atención al cliente · 2+ años")).toBeVisible();
  await page.goto(`/es?q=${encodeURIComponent(`Nueva ${run}`)}`);
  await expect(page.getByRole("article").filter({ hasText: `${title} (corregido)` })).toBeVisible();

  // Pasarla a «Empresa confidencial» (sin nombre ni sitio) y volver a abrirla: el formulario lo recuerda.
  await page.goto(`/es/panel/ofertas/${job.id}/editar`);
  await expect(form.getByLabel(/^Puesto/)).toHaveValue(`${title} (corregido)`);
  await form.getByRole("checkbox", { name: "Empresa confidencial" }).check();
  await save.click();
  await expectToast(page, "Oferta guardada.");
  const { data: confidential } = await admin.from("jobs").select("employer_name, employer_website").eq("id", job.id).single();
  expect(confidential).toEqual({ employer_name: null, employer_website: null });
  await page.goto(`/es/panel/ofertas/${job.id}/editar`);
  await expect(form.getByRole("checkbox", { name: "Empresa confidencial" })).toBeChecked();

  // Un dato inválido no se guarda y lo dice en el campo, sin perder lo escrito.
  await form.getByLabel(/^Puesto/).fill("ab");
  await save.click();
  await expect(form.getByLabel(/^Puesto/)).toHaveAccessibleDescription(/al menos 3 caracteres/);
  await expect(form.getByLabel(/^Puesto/)).toHaveValue("ab");

  // Desde «Mis ofertas», en el celular: el menú ⋮ lleva a la edición y nada se sale de la pantalla.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/es/panel/ofertas?q=${run}`);
  const row = page.getByRole("main").getByRole("article", { name: `${title} (corregido)` });
  await row.getByRole("button", { name: `Opciones de «${title} (corregido)»` }).click();
  await page.getByRole("menuitem", { name: "Editar" }).click();
  await expect(page).toHaveURL(new RegExp(`/es/panel/ofertas/${job.id}/editar$`));
  await expect(page.getByRole("heading", { level: 1, name: "Editar oferta importada" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  // Una empresa no la edita: para ella esa dirección no existe.
  const companyPage = await (await browser.newContext()).newPage();
  const domain = `ajena-${run}.com`;
  await signIn(companyPage, uniqueEmail("rrhh", domain));
  await onboardAsCompany(companyPage, `Ajena ${run}`, domain);
  expect((await companyPage.goto(`/es/panel/ofertas/${job.id}/editar`))?.status()).toBe(404);
});

test("si el guardado falla no se pierde lo escrito y se puede reintentar; una oferta vencida se corrige sin tocarle la fecha", async ({ page, consoleErrors }) => {
  test.slow();
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const title = `Vencida editable ${run}`;
  const job = await seedImportedJob(run, title);
  // Vencida: se publicó con fecha futura (la base no deja publicar una vencida) y después pasó el día.
  const closedOn = new Date(Date.now() - 20 * 86_400_000);
  await admin.from("jobs").update({ valid_through: new Date(closedOn.setUTCHours(23, 59, 59)).toISOString() }).eq("id", job.id);
  await signInAsAdmin(page);
  await page.goto(`/es/panel/ofertas/${job.id}/editar`);
  const main = page.getByRole("main");
  // La pantalla dice cuál es la oferta y que, vencida, no se ve en el sitio.
  await expect(main.getByText(title, { exact: true })).toBeVisible();
  await expect(main.getByText(/Esta oferta está vencida y no se ve en el sitio/)).toBeVisible();

  // Sin red: el pedido ni llega. No aparece la pantalla de error de Next, lo escrito queda y el botón sigue activo.
  const description = "Atender consultas de clientes y escalar los casos difíciles al equipo técnico.";
  await main.getByLabel(/^Puesto/).fill(`${title} (corregida)`);
  await main.getByRole("textbox", { name: /^Descripción de la oferta/ }).fill(description);
  // También un requisito y una región (listas de varios campos con el mismo nombre): tampoco se pierden.
  await main.getByRole("textbox", { name: "Requisito 1", exact: true }).fill("Atención al cliente");
  await main.getByRole("spinbutton", { name: /^Años .*requisito 1/i }).fill("2");
  await main.getByRole("radio", { name: "Elegir regiones o países" }).check();
  await main.getByRole("checkbox", { name: "LATAM" }).check();
  await main.getByRole("checkbox", { name: "Europa" }).check();
  await page.route("**/*", (route) => (route.request().method() === "POST" && route.request().headers()["next-action"] ? route.abort() : route.continue()));
  const save = main.getByRole("button", { name: "Guardar cambios" });
  await save.click();
  await expect(main.getByText(/No pudimos guardar/)).toBeVisible();
  await expect(main.getByLabel(/^Puesto/)).toHaveValue(`${title} (corregida)`);
  await expect(main.getByRole("textbox", { name: "Requisito 1", exact: true })).toHaveValue("Atención al cliente");
  await expect(main.getByRole("spinbutton", { name: /^Años .*requisito 1/i })).toHaveValue("2");
  await expect(main.getByRole("checkbox", { name: "LATAM" })).toBeChecked();
  await expect(main.getByRole("checkbox", { name: "Europa" })).toBeChecked();
  await expect(main.getByRole("textbox", { name: /^Descripción de la oferta/ })).toContainText("escalar los casos difíciles");
  await expect(save).not.toHaveAttribute("aria-disabled");
  // El navegador anota el pedido cortado en la consola: es lo que se provocó (cualquier otro error sí hace fallar el test).
  const cut = (message: string) => message.includes("net::ERR_FAILED");
  expect(consoleErrors.some(cut)).toBe(true);
  consoleErrors.splice(0, consoleErrors.length, ...consoleErrors.filter((message) => !cut(message)));

  // Vuelve la red: se reintenta con un clic y se guarda, sin cambiarle la fecha de cierre (sigue vencida).
  await page.unroute("**/*");
  await save.click();
  await expectToast(page, "Oferta guardada.");
  const { data: saved } = await admin.from("jobs").select("title, valid_through").eq("id", job.id).single();
  expect(saved!.title).toBe(`${title} (corregida)`);
  expect(new Date(saved!.valid_through).getTime()).toBeLessThan(Date.now());
  const { data: lists } = await admin.from("jobs").select("regions").eq("id", job.id).single();
  expect([...lists!.regions].sort()).toEqual(["europe", "latam"]);
  const { data: reqs } = await admin.from("job_requirements").select("name, years").eq("job_id", job.id).order("position");
  expect(reqs).toEqual([{ name: "Atención al cliente", years: 2 }]);
});

test("una oferta de empresa con postulaciones se edita entera, y las preguntas quedan fijas con un aviso", async ({ page }) => {
  test.slow();
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const domain = `editora-${run}.com`;
  const companyName = `Editora ${run}`;
  const title = `Backend editable ${run}`;
  await signIn(page, uniqueEmail("rrhh", domain));
  await onboardAsCompany(page, companyName, domain);
  const job = await publishJobFor(companyName, title);
  await addQuestions(title);
  await seedOldApplication(job.id, await seedCandidate(uniqueEmail("postula")), 0);

  await page.goto(`/es/panel/ofertas/${job.id}/editar`);
  // Con postulaciones, las preguntas se ven pero no se cambian, y la página lo explica (antes se descartaban en silencio).
  const questions = page.getByRole("group", { name: "Preguntas filtro" });
  await expect(questions.getByText(/ya recibió postulaciones/)).toBeVisible();
  await expect(questions.getByLabel(/^Enunciado/).first()).toBeDisabled();
  await expect(questions.getByLabel(/^Tipo/).first()).toBeDisabled();
  await expectNoA11yViolations(page);

  // Un error en otro campo no cambia lo que muestran las preguntas bloqueadas (no vuelven a «Sin pregunta» ni se vacían).
  await page.getByRole("main").getByLabel(/^Puesto/).fill("ab");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByRole("main").getByText(/al menos 3 caracteres/)).toBeVisible();
  await expect(questions.getByLabel(/^Tipo/).first()).toHaveValue("short_text");
  await expect(questions.getByLabel(/^Tipo/).nth(1)).toHaveValue("single_choice");
  await expect(questions.getByLabel(/^Enunciado/).first()).toHaveValue("¿Por qué te interesa?");

  // Todo lo demás sí se cambia, y las preguntas siguen como estaban.
  await page.getByRole("main").getByLabel(/^Puesto/).fill(`${title} (v2)`);
  await page.getByRole("main").getByLabel(/^Ciudad/).fill("Rosario");
  // Aunque la única postulación desaparezca con el formulario abierto (la persona borró su cuenta), las preguntas
  // que se veían bloqueadas no se borran: el formulario avisa al servidor que no las toque.
  await admin.from("applications").delete().eq("job_id", job.id);
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expectToast(page, "Oferta guardada.");
  const { data: saved } = await admin.from("jobs").select("title, city").eq("id", job.id).single();
  expect(saved).toEqual({ title: `${title} (v2)`, city: "Rosario" });
  const { data: kept } = await admin.from("job_questions").select("prompt").eq("job_id", job.id).order("position");
  expect(kept?.map((q) => q.prompt)).toEqual(["¿Por qué te interesa?", "¿Qué nivel de inglés tenés?"]);
});

// El pedido de guardar ni llega (sin red). El navegador anota el corte en la consola: es lo que se provocó, y el
// test lo quita para que cualquier otro error siga haciéndolo fallar.
async function cutNetwork(page: Page, consoleErrors: string[]) {
  await page.route("**/*", (route) => (route.request().method() === "POST" && route.request().headers()["next-action"] ? route.abort() : route.continue()));
  return async () => {
    const cut = (message: string) => message.includes("net::ERR_FAILED");
    expect(consoleErrors.some(cut)).toBe(true);
    consoleErrors.splice(0, consoleErrors.length, ...consoleErrors.filter((message) => !cut(message)));
    await page.unroute("**/*");
  };
}

test("una empresa que edita su oferta sin red no pierde lo escrito y puede reintentar", async ({ page, consoleErrors }) => {
  test.slow();
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const domain = `sinred-${run}.com`;
  const companyName = `Sin red ${run}`;
  const title = `Oferta sin red ${run}`;
  await signIn(page, uniqueEmail("rrhh", domain));
  await onboardAsCompany(page, companyName, domain);
  const job = await publishJobFor(companyName, title);
  await page.goto(`/es/panel/ofertas/${job.id}/editar`);
  const main = page.getByRole("main");

  await main.getByLabel(/^Puesto/).fill(`${title} (v2)`);
  await main.getByLabel(/^Ciudad/).fill("Rosario");
  const restore = await cutNetwork(page, consoleErrors);
  const save = main.getByRole("button", { name: "Guardar cambios" });
  await save.click();
  // Nada de pantalla de error de Next: el aviso común, lo escrito intacto y el botón activo.
  await expect(main.getByText(/No pudimos guardar/)).toBeVisible();
  await expect(main.getByLabel(/^Puesto/)).toHaveValue(`${title} (v2)`);
  await expect(main.getByLabel(/^Ciudad/)).toHaveValue("Rosario");
  await expect(save).not.toHaveAttribute("aria-disabled");
  await restore();

  // Vuelve la red: con un clic se guarda lo que estaba escrito.
  await save.click();
  await expectToast(page, "Oferta guardada.");
  const { data: saved } = await admin.from("jobs").select("title, city").eq("id", job.id).single();
  expect(saved).toEqual({ title: `${title} (v2)`, city: "Rosario" });
});

test("publicar sin red conserva lo escrito, y con red sigue llevando a Mis ofertas", async ({ page, consoleErrors }) => {
  test.slow();
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const domain = `publica-${run}.com`;
  await signIn(page, uniqueEmail("rrhh", domain));
  await onboardAsCompany(page, `Publica ${run}`, domain);
  await page.goto("/es/panel/ofertas/nueva");
  const main = page.getByRole("main");
  const title = `Publicación sin red ${run}`;
  await main.getByLabel(/^Puesto/).fill(title);
  await main.getByRole("combobox", { name: "Área" }).selectOption({ label: "Tecnología y desarrollo" });
  await page.getByRole("textbox", { name: /^Descripción/ }).click();
  await page.keyboard.type("Vas a trabajar en un equipo chico con React y TypeScript.");

  const restore = await cutNetwork(page, consoleErrors);
  await main.getByRole("button", { name: "Publicar" }).click();
  await expect(main.getByText(/No pudimos guardar/)).toBeVisible();
  await expect(main.getByLabel(/^Puesto/)).toHaveValue(title);
  await expect(page.getByRole("textbox", { name: /^Descripción/ })).toContainText("equipo chico con React");
  await expect(main.getByRole("button", { name: "Publicar" })).toBeEnabled();
  await restore();

  // Con red la redirección de Next sigue funcionando (el envoltorio no se la traga).
  await main.getByRole("button", { name: "Publicar" }).click();
  await page.waitForURL(/\/es\/panel\/ofertas\?nueva=[0-9a-f-]{36}$/);
  await expect(page.locator("article[data-highlighted]").getByRole("heading", { name: title })).toBeVisible();
});

test("sin red no se pierden los requisitos ni las regiones, y al reintentar se guardan (no se borran)", async ({ page, consoleErrors }) => {
  test.slow();
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const domain = `listas-${run}.com`;
  const companyName = `Listas ${run}`;
  const title = `Oferta con listas ${run}`;
  await signIn(page, uniqueEmail("rrhh", domain));
  await onboardAsCompany(page, companyName, domain);
  const job = await publishJobFor(companyName, title);
  // Ya tiene dos requisitos guardados (el caso en que un reintento sin ellos los borraría).
  await admin.from("job_requirements").insert([
    { job_id: job.id, position: 1, name: "React", years: 2 },
    { job_id: job.id, position: 2, name: "Testing", years: null },
  ]);
  await page.goto(`/es/panel/ofertas/${job.id}/editar`);
  const main = page.getByRole("main");
  const requirements = main.getByRole("group", { name: "Requisitos" });
  await expect(requirements.getByRole("textbox", { name: "Requisito 2", exact: true })).toHaveValue("Testing");

  // Se cambia el puesto y se eligen dos regiones; el pedido no llega.
  await main.getByLabel(/^Puesto/).fill(`${title} (v2)`);
  await main.getByRole("radio", { name: "Elegir regiones o países" }).check();
  await main.getByRole("checkbox", { name: "LATAM" }).check();
  await main.getByRole("checkbox", { name: "Europa" }).check();
  const restore = await cutNetwork(page, consoleErrors);
  const save = main.getByRole("button", { name: "Guardar cambios" });
  await save.click();
  await expect(main.getByText(/No pudimos guardar/)).toBeVisible();
  // Los requisitos y las regiones siguen en pantalla, con sus años.
  await expect(requirements.getByRole("textbox", { name: "Requisito 1", exact: true })).toHaveValue("React");
  await expect(requirements.getByRole("spinbutton", { name: /requisito 1 / })).toHaveValue("2");
  await expect(requirements.getByRole("textbox", { name: "Requisito 2", exact: true })).toHaveValue("Testing");
  await expect(main.getByRole("checkbox", { name: "LATAM" })).toBeChecked();
  await expect(main.getByRole("checkbox", { name: "Europa" })).toBeChecked();
  await restore();

  // Con red, el reintento guarda todo y los requisitos siguen en la base.
  await save.click();
  await expectToast(page, "Oferta guardada.");
  const { data: saved } = await admin.from("jobs").select("title, regions").eq("id", job.id).single();
  expect(saved!.title).toBe(`${title} (v2)`);
  expect([...saved!.regions].sort()).toEqual(["europe", "latam"]);
  const { data: kept } = await admin.from("job_requirements").select("name, years").eq("job_id", job.id).order("position");
  expect(kept).toEqual([
    { name: "React", years: 2 },
    { name: "Testing", years: null },
  ]);
});
