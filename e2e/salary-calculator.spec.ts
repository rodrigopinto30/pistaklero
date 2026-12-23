import { readFileSync } from "node:fs";
import { admin, emailOf, expect, expectNoA11yViolations, seedCandidate, seedCompanyWithJobs, signIn, test, uniqueEmail, waitForHydration } from "./support/fixtures";

// Calculadora de salario: un ícono en el encabezado, para cualquiera (con o sin cuenta), que abre una ventana con tres
// preguntas y muestra cuánto pagan ofertas parecidas de Pistaklero (mínimo 5 ofertas de 3 empresas).
// Está lista pero oculta (SALARY_CALCULATOR_ENABLED en src/lib/salary-calculator.ts): los tests de uso corren cuando se
// prenda, y mientras esté oculta corre uno que comprueba que no se ve.
const enabled = /SALARY_CALCULATOR_ENABLED = true/.test(readFileSync("src/lib/salary-calculator.ts", "utf8"));
const whenOn = enabled ? test : test.skip;
const whenOff = enabled ? test.skip : test;

/**
 * Cinco ofertas de tres empresas en una combinación que nadie más usa (salud, nivel lead, Islandia): puntos medios
 * 2.000, 2.200, 2.400, 2.600 y 2.800, o sea rango 2.200–2.600 y mediana 2.400 (aunque se repita la corrida).
 */
async function seedHealthLeadOffers() {
  const run = Date.now().toString(36);
  const base = { area: "health", seniority: "lead" as const, countries: ["IS"], work_mode: "hybrid" as const };
  await seedCompanyWithJobs(`Clínica Uno ${run}`, [
    { title: "Jefe de enfermería", salary: [1900, 2100], ...base },
    { title: "Jefa de guardia", salary: [2100, 2300], ...base },
  ]);
  await seedCompanyWithJobs(`Clínica Dos ${run}`, [
    { title: "Jefe de laboratorio", salary: [2300, 2500], ...base },
    { title: "Jefa de kinesiología", salary: [2500, 2700], ...base },
  ]);
  await seedCompanyWithJobs(`Clínica Tres ${run}`, [{ title: "Jefe de farmacia", salary: [2700, 2900], ...base }]);
}

whenOn("cualquiera ve la calculadora a la izquierda del idioma y la abre y la cierra con teclado", async ({ page }) => {
  await page.goto("/es");
  await waitForHydration(page);
  const open = page.getByRole("button", { name: "Calculadora de salario" });
  const language = page.getByRole("link", { name: "ENG – English" });
  await expect(open).toBeVisible();
  const [icon, lang] = [await open.boundingBox(), await language.boundingBox()];
  expect(icon!.x + icon!.width, "el ícono queda a la izquierda del idioma").toBeLessThanOrEqual(lang!.x);

  await open.click();
  const dialog = page.getByRole("dialog", { name: "Calculadora de salario" });
  await expect(dialog).toBeVisible();
  // Foco en la primera pregunta, y todo con nombre: nada de campos sin etiqueta.
  await expect(dialog.getByRole("combobox", { name: "¿En qué área trabajás o querés trabajar?" })).toBeFocused();
  await expect(dialog.getByRole("group", { name: "¿Cuánta experiencia tenés?" }).getByRole("radio")).toHaveCount(5);
  await expect(dialog.getByRole("combobox", { name: /¿Dónde querés trabajar\?/ })).toBeVisible();
  await expectNoA11yViolations(page);

  // Esc la cierra y el foco vuelve al ícono.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();

  // La segunda vez empieza de cero y el foco también cae en la primera pregunta (no en el botón de cerrar).
  await open.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("combobox", { name: "¿En qué área trabajás o querés trabajar?" })).toBeFocused();
});

whenOn("en el celular el ícono entra en el encabezado sin tapar nada ni agrandar la página", async ({ page }) => {
  for (const width of [390, 375, 360]) {
    await page.setViewportSize({ width, height: 740 });
    await page.goto("/es");
    await waitForHydration(page);
    const open = page.getByRole("button", { name: "Calculadora de salario" });
    await expect(open).toBeVisible();
    const boxes = await Promise.all([page.getByRole("link", { name: "Pistaklero", exact: false }).first(), open, page.getByRole("link", { name: "ENG – English" }), page.getByRole("banner").getByRole("link", { name: "Ingresar" })].map((l) => l.boundingBox()));
    for (const [index, box] of boxes.entries()) {
      expect(box, `el elemento ${index} se ve`).not.toBeNull();
      expect(box!.x, `a ${width} px el elemento ${index} no se sale por la izquierda`).toBeGreaterThanOrEqual(0);
      // Con un poco de aire a la derecha: el último botón no pega contra el borde.
      expect(box!.x + box!.width, `a ${width} px el elemento ${index} no se sale por la derecha`).toBeLessThanOrEqual(width - 4);
      expect(box!.width, `a ${width} px el elemento ${index} se puede tocar`).toBeGreaterThanOrEqual(40);
    }
    // Ninguno se pisa con el siguiente.
    for (let i = 0; i < boxes.length - 1; i++) expect(boxes[i]!.x + boxes[i]!.width, `a ${width} px el elemento ${i} no pisa al ${i + 1}`).toBeLessThanOrEqual(boxes[i + 1]!.x + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `a ${width} px no hay scroll horizontal`).toBe(true);
    // El idioma sigue teniendo nombre aunque en pantallas angostas quede solo el ícono.
    await expect(page.getByRole("link", { name: "ENG – English" })).toHaveAttribute("lang", "en");

    await open.click();
    const dialog = page.getByRole("dialog", { name: "Calculadora de salario" });
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    // Las tres preguntas y el botón entran en la primera pantalla, sin tener que deslizar.
    await expect(dialog.getByRole("button", { name: "Calcular" })).toBeInViewport({ ratio: 1 });
    await dialog.getByRole("button", { name: "Cerrar" }).click();
    await expect(dialog).toBeHidden();
  }
});

whenOn("con sesión en un celular angosto el ícono tampoco desborda el encabezado", async ({ page }) => {
  const email = uniqueEmail("calculadora-celu");
  await seedCandidate(email, "Cande Celular");
  await page.setViewportSize({ width: 360, height: 740 });
  await signIn(page, email, "/es");
  await waitForHydration(page);
  const targets = [
    page.getByRole("button", { name: "Calculadora de salario" }),
    page.getByRole("link", { name: /^Mensajes/ }),
    page.getByRole("link", { name: /^Notificaciones/ }),
    page.getByRole("button", { name: /^Menú de tu cuenta/ }),
  ];
  const [calculator, ...others] = await Promise.all(targets.map((target) => target.first().boundingBox()));
  for (const [index, box] of [calculator, ...others].entries()) {
    expect(box, `el botón ${index} se ve`).not.toBeNull();
    expect(box!.x + box!.width, `el botón ${index} entra en 360 px`).toBeLessThanOrEqual(360 - 4);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "no hay scroll horizontal").toBe(true);
});

whenOn("pide lo que falta antes de calcular", async ({ page }) => {
  await page.goto("/es");
  await waitForHydration(page);
  await page.getByRole("button", { name: "Calculadora de salario" }).click();
  const dialog = page.getByRole("dialog", { name: "Calculadora de salario" });
  await dialog.getByRole("button", { name: "Calcular" }).click();
  await expect(dialog.getByText("Elegí un área.")).toBeVisible();
  await expect(dialog.getByRole("combobox", { name: "¿En qué área trabajás o querés trabajar?" })).toBeFocused();

  await dialog.getByRole("combobox", { name: "¿En qué área trabajás o querés trabajar?" }).selectOption({ label: "Salud" });
  await expect(dialog.getByText("Elegí un área.")).toBeHidden();
  await dialog.getByRole("button", { name: "Calcular" }).click();
  await expect(dialog.getByText("Elegí cuánta experiencia tenés.")).toBeVisible();
  await expectNoA11yViolations(page);
  // No se calculó nada.
  await expect(dialog.getByRole("heading", { name: "Lo que pagan ofertas parecidas" })).toHaveCount(0);
});

whenOn("sin sesión calcula el rango con ofertas parecidas, en el país y ampliado a todos", async ({ page }) => {
  await seedHealthLeadOffers();
  await page.goto("/es");
  await waitForHydration(page);
  await page.getByRole("button", { name: "Calculadora de salario" }).click();
  const dialog = page.getByRole("dialog", { name: "Calculadora de salario" });
  const calculate = dialog.getByRole("button", { name: "Calcular" });
  await dialog.getByRole("combobox", { name: "¿En qué área trabajás o querés trabajar?" }).selectOption({ label: "Salud" });
  await dialog.getByRole("radio", { name: /Lead/ }).check();

  // Con país: las de Islandia.
  const country = dialog.getByRole("combobox", { name: /¿Dónde querés trabajar\?/ });
  await country.fill("islandia");
  await country.press("Enter");
  await calculate.click();
  const result = dialog.locator("section");
  await expect(result).toContainText(/Entre 2200\s*US\$ y 2600\s*US\$/);
  // El resultado reemplaza al formulario: nada se mueve, y el foco va a su título.
  await expect(calculate).toBeHidden();
  await expect(dialog.getByRole("heading", { name: "Lo que pagan ofertas parecidas" })).toBeFocused();
  await expect(result).toContainText("Salud · Lead · Islandia");
  await expect(result).toContainText("por mes · bruto (antes de impuestos)");
  await expect(result).toContainText(/Si dudás, pedí alrededor de 2400\s*US\$/);
  await expect(result).toContainText(/Calculado con \d+ ofertas publicadas en Pistaklero en los últimos 12 meses\./);
  await expect(result).toContainText("no una promesa de pago");
  await expect(result).not.toContainText("todavía hay pocas ofertas");
  await expect(result.getByRole("link", { name: "Ver empleos de nivel Lead" })).toHaveAttribute("href", /seniority=lead.*country=IS|country=IS.*seniority=lead/);
  await expectNoA11yViolations(page);

  // "Cambiar respuestas" vuelve al formulario con lo que se había elegido.
  await dialog.getByRole("button", { name: "Cambiar respuestas" }).click();
  await expect(dialog.getByRole("combobox", { name: "¿En qué área trabajás o querés trabajar?" })).toHaveValue("health");
  await expect(dialog.getByRole("radio", { name: /Lead/ })).toBeChecked();
  await expect(result).toBeHidden();

  // Con un país sin ofertas suficientes: se amplía a todos y lo dice.
  await country.fill("nueva zel");
  await country.press("Enter");
  await calculate.click();
  await expect(result).toContainText("En Nueva Zelanda todavía hay pocas ofertas con salario, así que usamos las de todos los países.");
  await expect(result).toContainText(/Entre 2200\s*US\$ y 2600\s*US\$/);
  await dialog.getByRole("button", { name: "Cambiar respuestas" }).click();

  // Sin país: de todos, y no hace falta aclararlo.
  await country.click();
  await dialog.getByRole("option", { name: "Todos los países" }).click();
  await calculate.click();
  await expect(result).toContainText(/Entre 2200\s*US\$ y 2600\s*US\$/);
  await expect(result).toContainText("Salud · Lead · Todos los países");
  await expect(result).not.toContainText("todavía hay pocas ofertas");

  // Otra experiencia, otro resultado (o la falta de datos), nunca el anterior.
  await dialog.getByRole("button", { name: "Cambiar respuestas" }).click();
  await dialog.getByRole("radio", { name: /Senior/ }).check();
  await calculate.click();
  await expect(result).toContainText("Salud · Senior · Todos los países");
});

whenOn("con pocas ofertas lo dice con honestidad y ofrece ver empleos", async ({ page }) => {
  // Telecomunicaciones + trainee: ninguna oferta de los tests usa esa combinación.
  await page.goto("/es");
  await waitForHydration(page);
  await page.getByRole("button", { name: "Calculadora de salario" }).click();
  const dialog = page.getByRole("dialog", { name: "Calculadora de salario" });
  await dialog.getByRole("combobox", { name: "¿En qué área trabajás o querés trabajar?" }).selectOption({ label: "Telecomunicaciones" });
  await dialog.getByRole("radio", { name: /Trainee/ }).check();
  await dialog.getByRole("button", { name: "Calcular" }).click();
  const empty = dialog.locator("section");
  await expect(dialog.getByRole("heading", { name: "Todavía no hay suficientes datos" })).toBeFocused();
  await expect(empty).toContainText("Telecomunicaciones · Trainee · Todos los países");
  await expect(empty).toContainText("a medida que se publican más ofertas");
  await expectNoA11yViolations(page);
  const link = empty.getByRole("link", { name: "Ver empleos de nivel Trainee" });
  await link.click();
  await expect(page).toHaveURL(/seniority=trainee/);
  await expect(dialog).toBeHidden();
});

whenOn("quien busca trabajo la ve con su cuenta y las empresas no", async ({ page }) => {
  const email = uniqueEmail("calculadora");
  await seedCandidate(email, "Cande Calculadora");
  await signIn(page, email, "/es");
  await expect(page.getByRole("button", { name: "Calculadora de salario" })).toBeVisible();
  // Va antes de los mensajes y de las notificaciones, y el idioma sigue estando en su menú.
  const [icon, messages] = [await page.getByRole("button", { name: "Calculadora de salario" }).boundingBox(), await page.getByRole("link", { name: /^Mensajes/ }).boundingBox()];
  expect(icon!.x + icon!.width).toBeLessThanOrEqual(messages!.x);

  // Una empresa no la ve: no es para ella.
  const companyId = await seedCompanyWithJobs(`Empresa ${Date.now().toString(36)}`, [{ title: "Puesto para la calculadora" }]);
  const { data: member } = await admin.from("company_members").select("user_id").eq("company_id", companyId).single();
  await page.context().clearCookies();
  await signIn(page, await emailOf(member!.user_id), "/es");
  await expect(page.getByRole("button", { name: /^(Menú de tu cuenta|Your account menu)/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Calculadora de salario" })).toHaveCount(0);
});

whenOff("mientras está oculta, nadie ve la calculadora y el encabezado queda como antes", async ({ page }) => {
  await page.goto("/es");
  await waitForHydration(page);
  await expect(page.getByRole("link", { name: "ENG – English" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Calculadora de salario" })).toHaveCount(0);
  // Sin la calculadora el idioma conserva su texto en pantallas angostas.
  await page.setViewportSize({ width: 360, height: 740 });
  const box = await page.getByRole("link", { name: "ENG – English" }).boundingBox();
  expect(box?.width ?? 0).toBeGreaterThan(56);
});
