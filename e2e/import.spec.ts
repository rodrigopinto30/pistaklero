import { confirmDialog, expect, expectNoA11yViolations, expectToast, signInAsAdmin, test } from "./support/fixtures";

test("el admin importa una oferta de una empresa externa: no se crea ninguna empresa", async ({ page, request }) => {
  test.slow();
  const run = Date.now().toString(36);
  const domain = `importada-${run}.com`;
  const companyName = `Importada ${run}`;
  const title = `Data Analyst importado ${run}`;

  await signInAsAdmin(page);
  await page.goto("/es/admin");
  await page.getByRole("link", { name: "Importar oferta" }).click();
  await page.waitForURL("/es/admin/importar");
  await expect(page.getByText(/La lectura con IA está apagada|Generar oferta/).first()).toBeVisible();
  await expectNoA11yViolations(page);

  const review = page.getByRole("region", { name: "Revisar y publicar" });
  await review.getByRole("textbox", { name: /^Empresa/ }).fill(companyName);
  await review.getByLabel(/^Sitio de la empresa/).fill(domain);
  await review.getByLabel(/^Enlace a la oferta o al posteo original/).fill(`https://${domain}/empleos/42`);
  await review.getByLabel(/^Puesto/).fill(title);
  // La descripción admite los beneficios completos (antes cortaba en 600), con listas y negritas.
  const benefits = Array.from({ length: 30 }, (_, i) => `- Beneficio número ${i + 1} del equipo`);
  const about = review.getByRole("textbox", { name: /^Descripción de la oferta/ });
  await about.fill(["Analizar datos de ventas y armar tableros para el equipo comercial.", "", "**Beneficios**", "", ...benefits].join("\n"));
  await expect(review.getByText(/^\d{3,} de 8000$/)).toBeVisible();
  await review.getByRole("textbox", { name: "Requisito 1", exact: true }).fill("Power BI");
  await review.getByRole("spinbutton", { name: /^Años .*requisito 1/i }).fill("2");
  // Salario incompleto (un monto sin moneda): el formulario lo marca
  await review.getByLabel(/^Mínimo/).fill("1000");
  await review.getByRole("button", { name: "Publicar oferta importada" }).click();
  await expect(review.getByLabel(/^Moneda/)).toHaveAccessibleDescription(/Este campo es obligatorio/);
  // Los requisitos escritos siguen después del error.
  await expect(review.getByRole("textbox", { name: "Requisito 1", exact: true })).toHaveValue("Power BI");
  await review.getByLabel(/^Mínimo/).fill("");
  await review.getByRole("button", { name: "Publicar oferta importada" }).click();
  await expect(page.getByRole("heading", { name: "¡Listo! Publicaste la oferta" })).toBeFocused();

  // Aparece en la búsqueda como externa y su botón pasa por la ruta que cuenta clics
  await page.goto(`/es?q=${encodeURIComponent(run)}`);
  const card = page.getByRole("article").filter({ hasText: title });
  await expect(card.getByText("Oferta externa")).toBeVisible();
  await expect(card.getByText("Salario no informado")).toBeVisible();
  await expect(card.getByText(companyName)).toBeVisible();
  await expect(card.getByRole("list", { name: "Requisitos" })).toContainText("Power BI · 2+ años");
  await card.getByRole("link", { name: title, exact: true }).click();
  const apply = page.getByRole("link", { name: /^Postularme \(en otro sitio/ });
  // Es un resumen de otro lado y lo dice; sin sueldo no afirma que sea "a convenir".
  await expect(page.getByText("Este es un resumen de una oferta publicada en otro sitio")).toBeVisible();
  // (Acotado al detalle: la lista de la que se vino queda oculta en la página.)
  const detail = page.getByRole("article", { name: title });
  await expect(detail.getByText("Salario no informado")).toBeVisible();
  await expect(detail.getByText("Salario a convenir")).toHaveCount(0);
  // El nombre escrito, sin página de empresa y sin rastro de Pistaklero.
  await expect(detail.getByText(companyName)).toBeVisible();
  await expect(detail.getByText("Empresa externa")).toBeVisible();
  await expect(detail.getByRole("link", { name: companyName })).toHaveCount(0);
  await expect(detail.getByRole("link", { name: /^Sitio de la empresa/ })).toHaveAttribute("href", `https://${domain}`);
  await expect(detail.getByText("Pistaklero", { exact: true })).toHaveCount(0);
  await expect(detail.getByText("Beneficio número 30 del equipo")).toBeVisible();
  await expectNoA11yViolations(page);
  const href = await apply.getAttribute("href");
  expect(href).toMatch(/^\/api\/jobs\/[0-9a-f-]{36}\/apply$/);
  // Con sesión, la ruta cuenta el clic y manda al sitio original; sin sesión no manda a ningún lado (postularse es con sesión).
  const response = await page.request.get(href!, { maxRedirects: 0 });
  expect(response.status()).toBe(303);
  expect(response.headers()["location"]).toBe(`https://${domain}/empleos/42`);
  const anonymous = await request.get(href!, { maxRedirects: 0 });
  expect(anonymous.status()).toBe(303);
  expect(anonymous.headers()["location"]).not.toContain(domain);

  // No se creó ninguna empresa, y la oferta no aparece en la página de Pistaklero.
  await page.goto("/es/admin");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText(companyName)).toHaveCount(0);
  await page.goto(`/es/empresas?q=${encodeURIComponent(run)}`);
  await expect(page.getByRole("main").getByText(companyName)).toHaveCount(0);
  await page.goto("/es/empresas/pistaklero");
  await expect(page.getByRole("heading", { level: 1, name: "Pistaklero" })).toBeVisible();
  await expect(page.getByRole("main").getByText(title)).toHaveCount(0);
});

// La respuesta de Claude es fija (JOB_IMPORT_FAKE): import-single.json (un posteo sin empresa) o, si el
// texto dice "varias", import-multiple.json (dos posiciones de Nimbo Labs).
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);

test("el admin importa posteos: varias posiciones en el modal y una empresa confidencial", async ({ page, browser }) => {
  test.slow();
  const run = Date.now().toString(36);
  const post = `https://www.linkedin.com/posts/nimbo_busqueda-activity-${run}`;

  await signInAsAdmin(page);
  const read = page.getByRole("region", { name: "Leer la oferta con IA" });
  const review = page.getByRole("region", { name: "Revisar y publicar" });

  // Lo escrito no queda para la próxima visita (Next guarda la página oculta al salir).
  const importLink = page.getByRole("main").getByRole("link", { name: "Importar oferta" });
  await page.goto("/es/admin");
  await importLink.click();
  await read.getByLabel("Texto de la oferta").fill("Un borrador que no tiene que quedar");
  await page.getByRole("link", { name: "Volver" }).click();
  await importLink.click();
  await expect(read.getByLabel("Texto de la oferta")).toHaveValue("");

  // Un texto con varias posiciones: el mismo asistente que el de las empresas, en un modal.
  await read.getByLabel("Texto de la oferta").fill(`Nimbo Labs busca varias personas para su equipo de producto ${run}.`);
  await read.getByRole("button", { name: "Generar oferta" }).last().click();
  const wizard = page.getByRole("dialog", { name: /Revisá las 2 posiciones/ });
  await expect(wizard.getByRole("heading", { name: /^Posición 1 de 2/ })).toBeFocused();
  await expect(wizard.getByRole("textbox", { name: /^Empresa/ })).toHaveValue("Nimbo Labs");
  await expectNoA11yViolations(page);
  // Remota desde Argentina, Uruguay o México: los tres países.
  await expect(wizard.getByRole("radio", { name: "Elegir regiones o países" })).toBeChecked();
  await expect(wizard.getByRole("list", { name: "Países elegidos" }).getByRole("listitem")).toHaveCount(3);
  await expect(wizard.getByLabel(/^Mínimo/)).toHaveValue("");
  await expect(wizard.getByLabel(/^Máximo/)).toHaveValue("7000");

  // Las habilidades que leyó ya están cargadas (y se pueden cambiar).
  await expect(wizard.getByRole("textbox", { name: "Requisito 1", exact: true })).toHaveValue("React");
  await expect(wizard.getByRole("spinbutton", { name: /^Años .*requisito 1/i })).toHaveValue("3");
  await expect(wizard.getByRole("textbox", { name: "Requisito 2", exact: true })).toHaveValue("TypeScript");

  // Los selectores del editor se abren dentro del modal (afuera quedarían detrás, sin responder), y
  // Escape cierra el selector sin preguntar si se sale del asistente.
  const color = wizard.getByRole("button", { name: "Color de letra" });
  await color.click();
  await wizard.getByRole("button", { name: "Rojo" }).click();
  await color.click();
  await expect(wizard.getByRole("button", { name: "Rojo" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(wizard.getByRole("button", { name: "Rojo" })).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: /¿Salir/ })).toHaveCount(0);
  await wizard.getByRole("button", { name: "Agregar un emoji" }).click();
  await wizard.getByRole("searchbox", { name: "Buscar emoji" }).fill("cohete");
  await wizard.getByRole("gridcell").first().click();
  await expect(wizard.getByRole("textbox", { name: /^Descripción de la oferta/ })).toContainText("🚀");

  // Se valida antes de pasar a la siguiente.
  await wizard.getByLabel(/^Enlace a la oferta o al posteo original/).fill(post);
  await wizard.getByRole("textbox", { name: /^Puesto/ }).fill("");
  await wizard.getByRole("button", { name: "Siguiente" }).click();
  await expect(wizard.getByText("Revisá los campos marcados antes de seguir.")).toBeVisible();
  await expect(wizard.getByRole("textbox", { name: /^Puesto/ })).toBeFocused();
  await wizard.getByRole("textbox", { name: /^Puesto/ }).fill(`Desarrolladora Frontend ${run}`);
  await wizard.getByRole("button", { name: "Siguiente" }).click();

  // El enlace pasa a la segunda (no tenía uno propio). Se descarta y se confirma.
  await expect(wizard.getByRole("heading", { name: /^Posición 2 de 2/ })).toBeFocused();
  await expect(wizard.getByLabel(/^Enlace a la oferta o al posteo original/)).toHaveValue(post);
  await wizard.getByRole("button", { name: "Descartar esta posición" }).click();
  // El último paso pregunta, bien a la vista; el botón está abajo, donde estaba "Siguiente".
  await expect(wizard.getByRole("heading", { name: "¿Publicar la oferta?" })).toBeFocused();
  await expect(wizard.getByText(`Desarrolladora Frontend ${run}`, { exact: true })).toBeVisible();
  await expectNoA11yViolations(page);
  await wizard.getByRole("button", { name: "Publicar la oferta" }).click();
  await expect(wizard).toHaveCount(0);
  // Al terminar, lo publicado reemplaza la importación, con su enlace.
  await expect(page.getByRole("heading", { name: "¡Listo! Publicaste la oferta" })).toBeFocused();
  await expect(page.getByText("Ya se ve en Empleos. Descartaste 1 posición.")).toBeVisible();
  await expectNoA11yViolations(page);
  await page.getByRole("link", { name: `Ver oferta: Desarrolladora Frontend ${run}` }).click();
  // En el detalle, los tres países, en orden alfabético y con su bandera.
  await expect(page.getByRole("heading", { level: 1, name: `Desarrolladora Frontend ${run}` })).toBeVisible();
  await expect(page.getByRole("article").getByText(/^(Argentina|México|Uruguay)$/)).toHaveText(["Argentina", "México", "Uruguay"]);

  // En Empleos (para quien visita): la tarjeta con todos sus datos.
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(`/es?q=${encodeURIComponent(`Frontend ${run}`)}`);
  const card = visitor.getByRole("article").filter({ hasText: `Desarrolladora Frontend ${run}` });
  await expect(card.getByText("Nimbo Labs")).toBeVisible();
  // Los países, con bandera y en orden alfabético (todos entran; si no, irían con "+N"); el tipo, corto.
  await expect(card.getByText("Argentina, México y Uruguay")).toHaveCount(1);
  await expect(card.getByText(/^(Argentina|México|Uruguay)$/)).toHaveText(["Argentina", "México", "Uruguay"]);
  await expect(card.getByText("Full-time")).toBeVisible();
  await expect(card.getByRole("list", { name: "Requisitos" })).toContainText("React · 3+ años");
  // El posteo decía "Hasta USD 7K": solo el máximo.
  await expect(card.getByText(/^Hasta\s7\.?000\sUS\$/)).toBeVisible();
  // Quien visita no ve postularse (ni acá ni en la rápida): primero tiene que ingresar.
  await expect(card.getByRole("link", { name: /^Postularme a Desarrolladora Frontend .* en otro sitio/ })).toHaveCount(0);

  // Una captura de un posteo sin empresa: queda como "Empresa confidencial".
  await page.goto("/es/admin/importar");
  await read.getByLabel("Imagen o PDF de la oferta").setInputFiles({ name: "posteo.png", mimeType: "image/png", buffer: PNG });
  await read.getByRole("button", { name: "Generar oferta" }).first().click();
  await expect(read.getByText("¡Listo! Completamos el formulario.")).toBeVisible();
  const confidentialBox = review.getByRole("checkbox", { name: "Empresa confidencial" });
  await expect(confidentialBox).toBeChecked();
  await expect(review.getByRole("textbox", { name: /^Empresa/ })).toBeHidden();
  // Al desmarcar y volver a marcar, lo escrito en Empresa no se pierde.
  await confidentialBox.uncheck();
  await review.getByRole("textbox", { name: /^Empresa/ }).fill("Borrador");
  await confidentialBox.check();
  await confidentialBox.uncheck();
  await expect(review.getByRole("textbox", { name: /^Empresa/ })).toHaveValue("Borrador");
  await confidentialBox.check();
  await review.getByLabel(/^Enlace a la oferta o al posteo original/).fill(`https://www.linkedin.com/posts/reclutadora_analista-activity-${run}`);
  await review.getByLabel(/^Puesto/).fill(`Analista de Datos ${run}`);
  await expect(review.getByRole("textbox", { name: "Requisito 1", exact: true })).toHaveValue("SQL");
  await expect(review.getByRole("textbox", { name: "Requisito 2", exact: true })).toHaveValue("Excel avanzado");
  await review.getByRole("button", { name: "Publicar oferta importada" }).click();
  await expect(page.getByRole("heading", { name: "¡Listo! Publicaste la oferta" })).toBeFocused();
  await expect(page.getByRole("link", { name: `Ver oferta: Analista de Datos ${run}` })).toBeVisible();

  // "Importar otra" limpia también lo de arriba.
  await page.getByRole("button", { name: "Importar otra oferta" }).click();
  await expect(read.getByRole("heading", { name: "Leer la oferta con IA" })).toBeFocused();
  await expect(read.getByLabel("Imagen o PDF de la oferta")).toHaveValue("");

  await page.goto(`/es?q=${encodeURIComponent(`Analista de Datos ${run}`)}`);
  const confidential = page.getByRole("article").filter({ hasText: `Analista de Datos ${run}` });
  await expect(confidential.getByText("Empresa confidencial")).toBeVisible();
  await expect(confidential.getByRole("list", { name: "Requisitos" })).toContainText("SQL · 2+ años");
  await confidential.getByRole("link", { name: `Analista de Datos ${run}`, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: `Analista de Datos ${run}` })).toBeVisible();
  await expect(page.getByText("Empresa confidencial").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Empresa confidencial" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^Postularme \(se abre en una pestaña nueva, ahí dice/ })).toBeVisible();
  await expect(page.getByText("En la publicación original te dicen cómo postularte.")).toBeVisible();
  // La negrita y las listas que propone la IA llegan como formato, no como símbolos.
  const about = page.getByRole("region", { name: "Sobre la oferta" });
  await expect(about.locator("strong", { hasText: "Beneficios" })).toBeVisible();
  await expect(about.getByRole("listitem").filter({ hasText: "Obra social" })).toBeVisible();
  await expect(about.getByText("**")).toHaveCount(0);
  await expect(page.getByText("Este es un resumen de una oferta publicada en otro sitio")).toBeVisible();
  await expectNoA11yViolations(page);

  // No tiene página de empresa.
  const response = await page.goto("/es/empresas/empresa-confidencial");
  expect(response?.status()).toBe(404);
});

test("el admin ve en «Mis ofertas» las que importó, también ocultas, y las gestiona desde ahí", async ({ page }) => {
  test.slow();
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const title = `Soporte importado ${run}`;

  await signInAsAdmin(page);
  await page.goto("/es/admin/importar");
  const review = page.getByRole("region", { name: "Revisar y publicar" });
  await review.getByRole("textbox", { name: /^Empresa/ }).fill(`Oculta ${run}`);
  await review.getByLabel(/^Enlace a la oferta o al posteo original/).fill(`https://oculta-${run}.com/1`);
  await review.getByLabel(/^Puesto/).fill(title);
  await review.getByRole("textbox", { name: /^Descripción de la oferta/ }).fill("Responder consultas de clientes por chat y por correo.");
  await review.getByRole("button", { name: "Publicar oferta importada" }).click();

  // Se oculta desde su página, como moderación.
  await page.getByRole("link", { name: `Ver oferta: ${title}` }).click();
  await page.getByRole("region", { name: "Moderación" }).getByRole("button", { name: "Ocultar" }).click();
  await confirmDialog(page, "Sí, ocultar");
  await expectToast(page, /oculta/i);

  // Sigue en "Mis ofertas", marcada como oculta e importada, con su empresa.
  await page.goto(`/es/panel/ofertas?q=${run}`);
  const row = page.getByRole("main").getByRole("article", { name: title });
  await expect(row.getByText("Oculta por moderación")).toBeVisible();
  await expect(row.getByText("Importada", { exact: true })).toBeVisible();
  await expect(row.getByText(new RegExp(`Oculta ${run} ·`))).toBeVisible();
  await expectNoA11yViolations(page);
  await page.screenshot({ path: "test-results/mis-ofertas-importada.png", fullPage: true });

  // Desde el menú ⋮: volver a publicar, ocultar y borrar, sin salir de la lista.
  const menu = row.getByRole("button", { name: `Opciones de «${title}»` });
  // En el celular el menú se abre entero dentro de la pantalla.
  await page.setViewportSize({ width: 390, height: 844 });
  await menu.click();
  const box = (await page.getByRole("menu").boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  // Las importadas también se editan desde acá (las que no son suyas no tienen postulantes ni pausa).
  await expect(page.getByRole("menuitem", { name: "Editar" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Ver postulantes" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Volver a publicar" }).click();
  await expect(row.getByText("Publicada", { exact: true })).toBeVisible();
  await menu.click();
  await page.getByRole("menuitem", { name: "Ocultar" }).click();
  await confirmDialog(page, "Sí, ocultar");
  await expect(row.getByText("Oculta por moderación")).toBeVisible();
  await menu.click();
  await page.getByRole("menuitem", { name: "Borrar" }).click();
  await confirmDialog(page, "Sí, borrar");
  await expect(row).toHaveCount(0);
  // Sin la tarjeta, el foco no queda en la nada: va al total de ofertas.
  await expect(page.locator("#my-jobs-count")).toBeFocused();
  await expect(page).toHaveURL(new RegExp(`/es/panel/ofertas\\?q=${run}`));
});

