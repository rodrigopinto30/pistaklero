import type { Browser, Page } from "@playwright/test";
import { admin, confirmDialog, expect, expectToast, jobSlug, expectNoA11yViolations, onboardAsCompany, publishJobFor, seedCandidate, seedCompanyWithJobs, signIn, signInAsReader, test, uniqueEmail } from "./support/fixtures";

async function newCompany(page: Page) {
  const domain = `ofertas-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.com`;
  await signIn(page, uniqueEmail("rrhh", domain));
  await onboardAsCompany(page, "Ofertas SA", domain);
}

/** Una candidata con sesión en otra ventana (el detalle de una oferta es solo con sesión), con la zona horaria que se pida. */
async function readerPage(browser: Browser, { timezoneId, next }: { timezoneId?: string; next: string }) {
  const reader = await (await browser.newContext(timezoneId ? { timezoneId } : {})).newPage();
  const email = uniqueEmail("lectora");
  await seedCandidate(email);
  await signIn(reader, email, next);
  return reader;
}

async function fillJob(page: Page, title: string, { min = "1000", max = "1500" } = {}) {
  await page.getByRole("main").getByLabel(/^Puesto/).fill(title);
  await page.getByRole("main").getByRole("combobox", { name: "Área" }).selectOption({ label: "Tecnología y desarrollo" });
  // El editor visual: el formato se da con atajos (o con la barra), como en cualquier procesador de texto.
  await page.getByRole("textbox", { name: /^Descripción/ }).click();
  await page.keyboard.type("Vas a trabajar con ");
  await page.keyboard.press("Control+b");
  await page.keyboard.type("React");
  await page.keyboard.press("Control+b");
  await page.keyboard.type(" y TypeScript.");
  await page.keyboard.press("Enter");
  await page.keyboard.type("- Remoto");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Equipo chico");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  // Lo que parezca HTML o un enlace peligroso queda como texto.
  await page.keyboard.type("<script>alert('xss')</script> [trampa](javascript:alert(1))");
  await page.getByLabel(/^Mínimo/).fill(min);
  await page.getByLabel(/^Máximo/).fill(max);
}

test("una empresa publica una oferta y se ve en público, con Markdown seguro", async ({ page, browser }) => {
  await newCompany(page);
  // El atajo está siempre a la vista en el encabezado (y también en el panel).
  await expect(page.getByRole("main").getByRole("link", { name: "Publicar empleo" })).toBeVisible();
  await page.getByRole("banner").getByRole("link", { name: "Publicar empleo" }).click();
  await page.waitForURL("/es/panel/ofertas/nueva");
  await expectNoA11yViolations(page);

  // Rango salarial inválido
  await fillJob(page, "Desarrolladora Frontend Junior", { min: "1000", max: "9000" });
  await page.getByRole("button", { name: "Publicar" }).click();
  await expect(page.getByText("El máximo no puede superar 3 veces el mínimo.")).toBeVisible();
  await expect(page.getByLabel(/^Máximo/)).toBeFocused();
  await expectNoA11yViolations(page);

  // Pregunta filtro y tecnologías
  await page.getByLabel(/^Máximo/).fill("1500");
  const q1 = page.getByRole("group", { name: "Pregunta 1" });
  await q1.getByLabel(/^Tipo/).selectOption("single_choice");
  await q1.getByLabel(/^Enunciado/).fill("¿Qué nivel de inglés tenés?");
  await q1.getByLabel(/^Opciones/).fill("Básico\nIntermedio\nAvanzado");
  // Requisitos: con años ("React · 2+ años") o sin ("Testing"); Enter agrega otra fila.
  const requirements = page.getByRole("group", { name: "Requisitos" });
  await requirements.getByRole("textbox", { name: "Requisito 1", exact: true }).fill("React");
  await requirements.getByRole("spinbutton", { name: /requisito 1 / }).fill("2");
  await requirements.getByRole("textbox", { name: "Requisito 1", exact: true }).press("Enter");
  await expect(requirements.getByRole("textbox", { name: "Requisito 2", exact: true })).toBeFocused();
  await page.keyboard.type("Testing");
  await page.getByRole("button", { name: "Publicar" }).click();

  // Vuelve a "Mis ofertas", con la oferta recién creada resaltada como nueva.
  await page.waitForURL(/\/es\/panel\/ofertas\?nueva=[0-9a-f-]{36}$/);
  await expect(page.getByRole("region", { name: /^(Avisos|Notifications)$/ }).getByText("¡Tu oferta ya está publicada!")).toBeVisible();
  const created = page.locator("article[data-highlighted]");
  await expect(created.getByRole("heading", { name: "Desarrolladora Frontend Junior" })).toBeVisible();
  await expect(created.getByText("Nueva", { exact: true })).toBeVisible();
  await expectNoA11yViolations(page);
  await created.getByRole("link", { name: "Desarrolladora Frontend Junior" }).click();
  await expect(page.getByText("Publicada", { exact: true }).filter({ visible: true })).toBeVisible();

  // El detalle es solo con sesión: un visitante anónimo va a ingresar; una candidata con sesión lo lee.
  const publicHref = await page.getByRole("link", { name: "Ver oferta publicada" }).getAttribute("href");
  const anonymous = await (await browser.newContext()).newPage();
  await anonymous.goto(publicHref!);
  await expect(anonymous).toHaveURL(/\/es\/ingresar\?next=.*motivo=job/);
  await anonymous.close();
  const visitor = await readerPage(browser, { next: publicHref! });
  const dialogs: string[] = [];
  visitor.on("dialog", (d) => {
    dialogs.push(d.message());
    void d.dismiss();
  });
  await expect(visitor.getByRole("heading", { level: 1, name: "Desarrolladora Frontend Junior" })).toBeVisible();
  // En español, Intl no agrupa los miles por debajo de 10.000: "1000", no "1.000".
  await expect(visitor.getByText(/1[.,]?000/).first()).toBeVisible();
  await expect(visitor.getByRole("listitem").filter({ hasText: "Remoto" }).first()).toBeVisible();
  await expect(visitor.locator("article strong").filter({ hasText: "React" })).toBeVisible();
  const reqs = visitor.getByRole("region", { name: "Requisitos" });
  await expect(reqs.getByRole("listitem").filter({ hasText: "React · 2+ años" })).toBeVisible();
  await expect(reqs.getByRole("listitem").filter({ hasText: /^Testing$/ })).toBeVisible();
  expect(await visitor.locator("article script").count()).toBe(0);
  const trap = visitor.getByRole("link", { name: "trampa" });
  expect(await trap.count() === 0 || !(await trap.getAttribute("href"))?.startsWith("javascript:")).toBe(true);
  expect(dialogs).toEqual([]);
  await expectNoA11yViolations(visitor);

  // Panel: la oferta aparece en la lista
  await page.goto("/es/panel");
  await expect(page.getByRole("link", { name: "Desarrolladora Frontend Junior" })).toBeVisible();

  // Pausarla: deja de ser pública (se puede volver a publicar)
  await page.getByRole("link", { name: "Desarrolladora Frontend Junior" }).click();
  await page.getByRole("button", { name: "Opciones de «Desarrolladora Frontend Junior»" }).click();
  await page.getByRole("menuitem", { name: "Pausar" }).click();
  await confirmDialog(page, "Sí, pausar");
  await expect(page.getByText("Pausada", { exact: true }).filter({ visible: true })).toBeVisible();
  // Pausada, "Volver a publicar" queda a la vista en el encabezado.
  await expect(page.getByRole("button", { name: "Volver a publicar" })).toBeVisible();
  expect((await visitor.goto(publicHref!))?.status()).toBe(404);
});

test("un borrador no es público hasta publicarlo", async ({ page, browser }) => {
  await newCompany(page);
  await page.goto("/es/panel/ofertas/nueva");
  await fillJob(page, "Community Manager Trainee");
  await page.getByRole("button", { name: "Guardar borrador" }).click();
  await page.waitForURL(/\/es\/panel\/ofertas\?nueva=[0-9a-f-]{36}$/);
  const draft = page.locator("article[data-highlighted]");
  await expect(draft.getByText("Borrador", { exact: true })).toBeVisible();
  // En Mis ofertas todas las acciones van en el menú ⋮.
  await draft.getByRole("button", { name: "Opciones de «Community Manager Trainee»" }).click();
  await page.getByRole("menuitem", { name: "Editar" }).click();
  await expect(page.getByRole("link", { name: "Ver oferta publicada" })).toHaveCount(0);

  await page.getByRole("button", { name: "Publicar" }).click();
  await page.waitForURL(/\/es\/panel\/ofertas\?nueva=[0-9a-f-]{36}$/);
  await expect(page.locator("article[data-highlighted]").getByText("Publicada", { exact: true })).toBeVisible();
  await page.locator("article[data-highlighted]").getByRole("link", { name: "Community Manager Trainee" }).click();
  const href = await page.getByRole("link", { name: "Ver oferta publicada" }).getAttribute("href");
  const visitor = await (await browser.newContext()).newPage();
  expect((await visitor.goto(href!))?.status()).toBe(200);
});

test("una oferta puede no tener salario, ser para varios países o global, y marcar el salario como aproximado", async ({ page }) => {
  await newCompany(page);
  await page.goto("/es/panel/ofertas/nueva");
  const title = `Analista de datos ${Date.now().toString(36)}`;
  await page.getByRole("main").getByLabel(/^Puesto/).fill(title);
  await page.getByRole("main").getByRole("combobox", { name: "Área" }).selectOption({ label: "Datos y analítica" });
  await page.getByRole("textbox", { name: /^Descripción/ }).click();
  await page.keyboard.type("Vas a armar tableros y reportes para el equipo comercial.");
  const reqs = page.getByRole("group", { name: "Requisitos" });
  await reqs.getByRole("textbox", { name: "Requisito 1", exact: true }).fill("SQL");
  await reqs.getByRole("spinbutton", { name: /requisito 1 / }).fill("3");

  // Regiones y países: a la vista pero deshabilitados hasta marcar «Elegir regiones o países».
  const countries = page.getByRole("combobox", { name: /^Países/ });
  const latam = page.getByRole("checkbox", { name: "LATAM" });
  await expect(countries).toBeDisabled();
  await expect(latam).toBeDisabled();
  await page.getByRole("radio", { name: "Elegir regiones o países" }).check();
  await page.getByRole("button", { name: "Publicar" }).click();
  await expect(page.getByText("Elegí al menos una región o un país, o marcá «Sin especificar» o «Global».")).toBeVisible();
  // Después de un error no se pierde nada de lo escrito.
  await expect(reqs.getByRole("textbox", { name: "Requisito 1", exact: true })).toHaveValue("SQL");
  await expect(reqs.getByRole("spinbutton", { name: /requisito 1 / })).toHaveValue("3");
  await expect(page.getByRole("main").getByLabel(/^Puesto/)).toHaveValue(title);
  // Se eligen desordenados (y uno que antes no estaba, como Japón): quedan en orden alfabético, con bandera.
  const chosen = page.getByRole("list", { name: "Países elegidos" }).getByRole("listitem");
  for (const search of ["uru", "japon", "arg"]) {
    await countries.fill(search);
    await countries.press("Enter");
  }
  await expect(chosen).toHaveText(["Argentina", "Japón", "Uruguay"]);
  await expect(chosen.first().locator('img[src="/flags/ar.svg"]')).toBeVisible();
  await page.getByRole("button", { name: "Quitar Japón" }).click();
  await expect(chosen).toHaveText(["Argentina", "Uruguay"]);
  await latam.check();
  await expectNoA11yViolations(page);

  // Salario: un solo monto no alcanza; sin ninguno, «a convenir».
  await page.getByLabel(/^Mínimo/).fill("1000");
  await page.getByRole("button", { name: "Publicar" }).click();
  await expect(page.getByText("Completá el mínimo y el máximo, o dejá los dos vacíos.")).toBeVisible();
  await page.getByLabel(/^Mínimo/).fill("");
  await page.getByRole("button", { name: "Publicar" }).click();
  await page.waitForURL(/\/es\/panel\/ofertas\?nueva=/);
  const created = page.locator("article[data-highlighted]");
  await created.getByRole("link", { name: title }).click();
  await page.getByRole("link", { name: "Ver oferta publicada" }).click();
  await expect(page.getByText("Salario a convenir").first()).toBeVisible();
  // En el detalle, todo en orden alfabético y con bandera (las regiones primero, con un globo).
  await expect(page.getByRole("article").getByText(/^(LATAM|Argentina|Uruguay)$/)).toHaveText(["LATAM", "Argentina", "Uruguay"]);
  await expect(page.getByRole("article").locator('img[src="/flags/uy.svg"]')).toBeVisible();

  // Quien filtra por Perú la encuentra (está en LATAM); por España, no.
  await page.goto(`/es?q=${encodeURIComponent(title)}&country=PE`);
  await expect(page.getByRole("article").filter({ hasText: title })).toBeVisible();
  await page.goto(`/es?q=${encodeURIComponent(title)}&country=ES`);
  await expect(page.getByRole("status").filter({ hasText: "No hay empleos con estos filtros" })).toBeVisible();
  await page.goBack();
  await page.goBack();
  await expect(page.getByRole("region", { name: "Requisitos" }).getByText("SQL · 3+ años")).toBeVisible();

  // Se edita: global y con un salario aproximado.
  await page.goBack();
  await page.getByRole("link", { name: "Editar" }).first().click();
  await expect(page.getByRole("radio", { name: "Elegir regiones o países" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "LATAM" })).toBeChecked();
  await page.getByRole("radio", { name: "Global (cualquier país)" }).check();
  await page.getByLabel(/^Mínimo/).fill("1000");
  await page.getByLabel(/^Máximo/).fill("1500");
  await page.getByRole("checkbox", { name: /^Es un salario aproximado/ }).check();
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expectToast(page, "Oferta guardada.");
  const slug = await jobSlug(title);
  await page.goto(`/es/empleos/${slug}`);
  await expect(page.getByText(/aproximado, a negociar/).first()).toBeVisible();
  await expect(page.getByRole("banner").or(page.getByRole("main")).getByText("Global", { exact: true }).first()).toBeVisible();
});

test("una oferta indica su horario y zona horaria, y quien la mira lo ve también en su hora", async ({ page, browser }) => {
  await newCompany(page);
  await page.goto("/es/panel/ofertas/nueva");
  const title = `Soporte en horario ${Date.now().toString(36)}`;
  const main = page.getByRole("main");
  await main.getByLabel(/^Puesto/).fill(title);
  await main.getByRole("combobox", { name: "Área" }).selectOption({ label: "Datos y analítica" });
  await page.getByRole("textbox", { name: /^Descripción/ }).click();
  await page.keyboard.type("Vas a dar soporte a clientes de la región en un horario fijo.");

  // Las horas sin zona horaria no dicen nada; una sola hora tampoco.
  const schedule = main.getByRole("group", { name: "Horario" });
  await schedule.getByLabel(/^Desde/).fill("09:00");
  await page.getByRole("button", { name: "Publicar" }).click();
  await expect(page.getByText("Completá la hora de inicio y la de fin, o dejá las dos vacías.")).toBeVisible();
  await schedule.getByLabel(/^Hasta/).fill("18:00");
  await page.getByRole("button", { name: "Publicar" }).click();
  await expect(page.getByText("Elegí la zona horaria: sin ella, las horas no dicen nada.")).toBeVisible();
  await expectNoA11yViolations(page);

  // La zona se busca por ciudad o por país, y el horario puede ser flexible.
  const zone = schedule.getByRole("combobox", { name: /^Zona horaria/ });
  await zone.fill("buenos aires");
  await zone.press("Enter");
  await expect(zone).toHaveValue("Buenos Aires (GMT-3)");
  await schedule.getByRole("checkbox", { name: /^Horario flexible/ }).check();
  await page.getByRole("button", { name: "Publicar" }).click();
  await page.waitForURL(/\/es\/panel\/ofertas\?nueva=/);
  await page.locator("article[data-highlighted]").getByRole("link", { name: title }).click();
  await page.getByRole("link", { name: "Ver oferta publicada" }).click();
  await expect(page.getByText("09:00 – 18:00 · Buenos Aires (GMT-3)")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Horario flexible" })).toBeVisible();
  const detailUrl = page.url();

  // Quien mira desde otra zona lo ve también en su hora (Kolkata, sin horario de verano: 12:00 UTC es 17:30).
  const india = await readerPage(browser, { timezoneId: "Asia/Kolkata", next: new URL(detailUrl).pathname });
  await expect(india.getByText(/En tu zona horaria, Kolkata \(GMT\+5:30\): 17:30\s–\s02:30/)).toBeVisible();
  await india.close();
  // Desde la misma zona, lo dice.
  const sameZone = await readerPage(browser, { timezoneId: "America/Argentina/Buenos_Aires", next: new URL(detailUrl).pathname });
  await expect(sameZone.getByText("Es la misma hora en tu zona.")).toBeVisible();
  await expectNoA11yViolations(sameZone);
  await sameZone.close();

  // Al editar, vuelve lo cargado; se puede dejar solo la zona (sin horas) y sin horario flexible.
  await page.goBack();
  await page.getByRole("link", { name: "Editar" }).first().click();
  const editSchedule = page.getByRole("main").getByRole("group", { name: "Horario" });
  await expect(editSchedule.getByLabel(/^Desde/)).toHaveValue("09:00");
  await expect(editSchedule.getByLabel(/^Hasta/)).toHaveValue("18:00");
  await expect(editSchedule.getByRole("combobox", { name: /^Zona horaria/ })).toHaveValue("Buenos Aires (GMT-3)");
  await expect(editSchedule.getByRole("checkbox", { name: /^Horario flexible/ })).toBeChecked();
  await editSchedule.getByLabel(/^Desde/).fill("");
  await editSchedule.getByLabel(/^Hasta/).fill("");
  await editSchedule.getByRole("checkbox", { name: /^Horario flexible/ }).uncheck();
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expectToast(page, "Oferta guardada.");
  await page.goto(detailUrl);
  await expect(page.getByText("Horario de Buenos Aires (GMT-3)")).toBeVisible();
});

test("la fecha de cierre es opcional y se elige con el mouse en un calendario", async ({ page }) => {
  await newCompany(page);
  await page.goto("/es/panel/ofertas/nueva");
  await fillJob(page, "Analista con fecha");
  const field = page.getByRole("main").getByRole("textbox", { name: /^Fecha de cierre/ });
  await expect(field).toHaveValue("");

  // Con el mouse: el mes que viene, día 15. Los días que ya pasaron no se pueden elegir.
  await page.getByRole("button", { name: "Elegir la fecha en el calendario" }).click();
  const calendar = page.getByRole("dialog", { name: "Calendario" });
  await expect(calendar.getByRole("button", { name: "Mes anterior" })).toBeDisabled();
  await expectNoA11yViolations(page);
  await calendar.getByRole("button", { name: "Mes siguiente" }).click();
  await calendar.getByRole("button", { name: /, 15 de / }).click();
  await expect(field).toHaveValue(/^15\/\d{2}\/\d{4}$/);
  const chosen = await field.inputValue();
  await page.getByRole("button", { name: "Publicar" }).click();

  await page.waitForURL(/\/es\/panel\/ofertas\?nueva=/);
  const created = page.locator("article[data-highlighted]");
  await expect(created.getByText(/Vence el 15 /)).toBeVisible();

  // Al editar vuelve la misma fecha, y se puede quitar.
  await created.getByRole("link", { name: "Analista con fecha" }).click();
  await page.waitForURL(/\/es\/panel\/ofertas\/[0-9a-f-]{36}$/);
  const id = page.url().split("/").at(-1)!;
  await page.goto(`/es/panel/ofertas/${id}/editar`);
  await expect(field).toHaveValue(chosen);
  await page.getByRole("button", { name: "Elegir la fecha en el calendario" }).click();
  await calendar.getByRole("button", { name: "Quitar fecha" }).click();
  await expect(field).toHaveValue("");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expectToast(page, "Oferta guardada.");

  await page.goto(`/es/panel/ofertas/${id}`);
  await expect(page.getByText("Sin fecha de cierre").filter({ visible: true })).toBeVisible();
  await page.getByRole("link", { name: "Ver oferta publicada" }).click();
  await page.waitForURL(/\/es\/empleos\//);
  await expect(page.getByRole("heading", { level: 1, name: "Analista con fecha" })).toBeVisible();
  await expect(page.getByText(/Vence el/).filter({ visible: true })).toHaveCount(0);
});

test("las tarjetas de empleo miden todas lo mismo y los requisitos que no entran se cuentan con «+N»", async ({ page, browser }) => {
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const domain = `fichas-${run}.com`;
  await signIn(page, uniqueEmail("rrhh", domain));
  await onboardAsCompany(page, `Fichas ${run}`, domain);
  // Una con de todo y muy largo; la otra, casi vacía.
  const full = await publishJobFor(`Fichas ${run}`, `Zz${run} Analista de calidad con automatización y pruebas de punta a punta`);
  await admin.from("jobs").update({ city: "San Fernando del Valle de Catamarca", work_mode: "hybrid", countries: ["AR"], salary_min: 1500000, salary_max: 2500000, salary_currency: "ARS", salary_negotiable: true }).eq("id", full.id);
  const names = ["Pruebas manuales y exploratorias de punta a punta", "Git", "Postman", "Swagger", "SoapUI", "Jira", "Scrum", "SQL", "Git", "Inglés"];
  await admin.from("job_requirements").insert(names.map((name, i) => ({ job_id: full.id, position: i + 1, name, years: i === 0 ? 2 : null })));
  const short = await publishJobFor(`Fichas ${run}`, `Zz${run} QA`);
  // La corta, con más países de los que entran en el renglón: los que caben y «+N» con el resto.
  await admin.from("jobs").update({ salary_min: null, salary_max: null, salary_currency: null, salary_period: null, salary_basis: null, countries: ["AR", "BO", "BR", "CL", "CO", "MX", "PE", "UY"] }).eq("id", short.id);

  for (const viewport of [{ width: 1366, height: 900 }, { width: 1024, height: 768 }, { width: 640, height: 800 }, { width: 390, height: 844 }, { width: 320, height: 700 }]) {
    const visitor = await (await browser.newContext({ viewport })).newPage();
    await visitor.goto(`/es?q=Zz${run}`);
    const cards = visitor.getByRole("article");
    await expect(cards).toHaveCount(2);
    // En el celular van una debajo de otra: que midan igual no sale de compartir fila.
    const heights = await cards.evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height));
    expect(heights[0]).toBe(heights[1]);
    const long = cards.filter({ hasText: "automatización" });
    const chips = long.getByRole("list", { name: "Requisitos" }).getByRole("listitem");
    await expect(chips).toHaveCount(3);
    await expect(chips.last()).toContainText("y 8 requisitos más");
    // El requisito corto no queda aplastado por el largo, y el período del sueldo siempre se ve.
    const git = chips.nth(1).getByText("Git", { exact: true }).locator("..");
    expect(await git.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    const period = long.getByText("· por mes");
    const [periodBox, cardBox] = [(await period.boundingBox())!, (await long.boundingBox())!];
    expect(periodBox.x + periodBox.width).toBeLessThanOrEqual(cardBox.x + cardBox.width);
    // Las tarjetas entran en la pantalla (a 320 px el que todavía no entra es el encabezado).
    expect(await cards.evaluateAll((items) => items.every((item) => item.getBoundingClientRect().right <= document.documentElement.clientWidth && item.scrollWidth <= item.clientWidth))).toBe(true);
    await expectNoA11yViolations(visitor);
    await visitor.screenshot({ path: `test-results/tarjetas-${viewport.width}.png`, fullPage: true });
    // Los íconos de los datos (modalidad, seniority, tipo, lugar) llevan el mismo verde en toda la plataforma.
    for (const icon of ["laptop", "signal", "briefcase", "map-pin"]) {
      expect(await long.locator(`svg.lucide-${icon}`).first().evaluate((el) => getComputedStyle(el).color)).toBe("rgb(90, 143, 28)");
    }
    // Los países con su bandera: la ciudad larga se acorta y el país se ve; en la otra, «+N» con el resto (y su lista completa).
    await expect(long.locator('img[src="/flags/ar.svg"]')).toBeVisible();
    const more = cards.filter({ hasText: `Zz${run} QA` }).getByText(/^\+\d$/);
    await expect(more).toBeVisible();
    await expect(more).toHaveAttribute("title", /Argentina, Bolivia, Brasil/);
    // Toda la tarjeta abre la oferta, no solo el título: tampoco el renglón del lugar (donde la bandera).
    await long.locator('img[src="/flags/ar.svg"]').click({ force: true });
    await expect(visitor).toHaveURL(new RegExp(full.slug));
    await visitor.close();
  }
});

test("en el detalle, con muchos países cada uno va en su propia etiqueta; con pocos, juntos en una", async ({ page }) => {
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const many = `Paises muchos ${run}`;
  const few = `Paises pocos ${run}`;
  await seedCompanyWithJobs(`Etiquetas ${run}`, [
    { title: many, work_mode: "remote", countries: ["AR", "BR", "CL", "CO", "MX", "UY", "PE", "EC", "BO", "PY", "VE", "CR"] },
    { title: few, work_mode: "remote", countries: ["AR", "UY"] },
  ]);
  const manySlug = await jobSlug(many);
  const fewSlug = await jobSlug(few);
  await signInAsReader(page, `/es/empleos/${manySlug}`);

  // Muchos: 12 etiquetas, cada una con su bandera, de un renglón y con su propio fondo (la lista en sí no tiene).
  const places = page.getByRole("list", { name: "Ubicación" });
  await expect(places.getByRole("listitem")).toHaveCount(12);
  await expect(places.locator("img[src^='/flags/']")).toHaveCount(12);
  expect(await places.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
  const chips = await places.getByRole("listitem").evaluateAll((items) =>
    items.map((item) => ({ background: getComputedStyle(item).backgroundColor, height: item.getBoundingClientRect().height }))
  );
  for (const chip of chips) {
    expect(chip.background).not.toBe("rgba(0, 0, 0, 0)");
    expect(chip.height).toBeLessThan(36);
  }
  await expectNoA11yViolations(page);

  // En el celular se acomodan en varios renglones, sin desbordar.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(places.getByRole("listitem").last()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

  // Pocos: juntos en una sola caja, como siempre.
  await page.goto(`/es/empleos/${fewSlug}`);
  const together = page.getByRole("list", { name: "Ubicación" });
  await expect(together.getByRole("listitem")).toHaveCount(2);
  expect(await together.getByRole("listitem").first().evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgba(0, 0, 0, 0)");

  // La ciudad cuenta: ciudad y 2 países ya son 3 lugares, cada uno en su etiqueta (la ciudad, la primera).
  await admin.from("jobs").update({ city: "Buenos Aires" }).eq("slug", fewSlug);
  await page.reload();
  const withCity = page.getByRole("list", { name: "Ubicación" }).getByRole("listitem");
  await expect(withCity).toHaveCount(3);
  await expect(withCity.first()).toHaveText("Buenos Aires");
  expect(await withCity.first().evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe("rgba(0, 0, 0, 0)");

  // Nombres larguísimos en la pantalla más angosta: bajan de renglón, nunca quedan cortados con «…» ni se salen.
  await admin.from("jobs").update({ countries: ["CD", "VC", "CF", "AR"] }).eq("slug", fewSlug);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.reload();
  const narrow = page.getByRole("list", { name: "Ubicación" });
  await expect(narrow.getByRole("listitem")).toHaveCount(5);
  const fits = await narrow.getByRole("listitem").evaluateAll((items) =>
    items.every((item) => {
      const name = item.querySelector("span");
      return item.getBoundingClientRect().right <= document.documentElement.clientWidth && (!name || name.scrollWidth <= name.clientWidth);
    })
  );
  expect(fits).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await expect(narrow).toContainText("República Democrática del Congo");
});
