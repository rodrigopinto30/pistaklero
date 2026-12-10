import { expect, onboardAsCompany, openAccountMenu, publishJobFor, signIn, signInAsReadyCandidate, test, uniqueEmail, waitForHydration } from "./support/fixtures";

// Cambiar de vista o abrir el menú no tiene que mover la página.

test("el encabezado mide lo mismo en todas las secciones", async ({ page }) => {
  const heights: number[] = [];
  for (const path of ["/es", "/es/empresas", "/es/publicaciones", "/es/accesibilidad"]) {
    await page.goto(path);
    heights.push((await page.locator("header").first().boundingBox())!.height);
  }
  expect(new Set(heights).size, `altos: ${heights.join(", ")}`).toBe(1);
});

test("la barra de scroll tiene su lugar reservado y abrir el menú de la cuenta no corre nada", async ({ page }) => {
  await signInAsReadyCandidate(page, "Estable Pérez");
  await page.goto("/es");
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollbarGutter)).toBe("stable");
  const positions = () =>
    page.evaluate(() => [document.querySelector("[data-home-link]")!, document.querySelector("main")!].map((el) => el.getBoundingClientRect().x));
  const before = await positions();
  await openAccountMenu(page);
  expect(await positions()).toEqual(before);
});

test("mientras carga una página, el pie queda fuera de la vista", async ({ page }) => {
  await page.goto("/es/accesibilidad");
  const main = (await page.locator("main").boundingBox())!;
  expect(main.height).toBeGreaterThanOrEqual(page.viewportSize()!.height);
});

test("ingresar entra en la pantalla: sin espacio de sobra, con el pie a la vista y 'Volver' lejos del formulario", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  for (const path of ["/es/ingresar", "/es/registro", "/es/recuperar-contrasena"]) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1), `${path} sin scroll`).toBe(true);
    await expect(page.getByRole("contentinfo")).toBeInViewport();
    const back = (await page.getByRole("link", { name: "Volver", exact: true }).boundingBox())!;
    const title = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
    expect(title.y - (back.y + back.height), `${path}: distancia entre Volver y el título`).toBeGreaterThan(40);
  }
  // Al ir a otra página, el main vuelve a medir al menos una pantalla.
  await page.getByRole("contentinfo").getByRole("link", { name: "Accesibilidad" }).click();
  await page.waitForURL(/accesibilidad/);
  expect((await page.locator("main").boundingBox())!.height).toBeGreaterThanOrEqual(900);
});

test("las pestañas de una oferta (Resumen · Postulantes · Editar) no mueven ni achican el encabezado", async ({ page }) => {
  const companyName = `Pestañas ${Date.now()}`;
  const domain = `pestanas-${Date.now()}${Math.random().toString(36).slice(2, 6)}.com`;
  await signIn(page, uniqueEmail("rrhh", domain));
  await onboardAsCompany(page, companyName, domain);
  const title = `SDR (Sales Development Representative) ${Date.now().toString(36)}`;
  const job = await publishJobFor(companyName, title);

  for (const viewport of [
    { width: 1366, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto(`/es/panel/ofertas/${job.id}`);
    const heading = page.getByRole("heading", { level: 1, name: title });
    const tabs = page.getByRole("navigation", { name: "Secciones de la oferta" });
    const options = page.getByRole("button", { name: `Opciones de «${title}»` });
    const boxes = async () => Promise.all([heading, tabs, options].map(async (el) => (await el.boundingBox())!));
    // Marca en el título: si al cambiar de pestaña se vuelve a dibujar, la marca se pierde.
    await heading.evaluate((el) => el.setAttribute("data-same", "1"));
    const before = await boxes();
    for (const [name, url] of [
      ["Postulantes", /\/postulantes$/],
      ["Editar", /\/editar$/],
      ["Resumen", new RegExp(`${job.id}$`)],
    ] as const) {
      await tabs.getByRole("link", { name }).click();
      await page.waitForURL(url);
      await expect(tabs.getByRole("link", { name })).toHaveAttribute("aria-current", "page");
      await expect(heading).toHaveAttribute("data-same", "1");
      expect(await boxes(), `${name} en ${viewport.width}px`).toEqual(before);
    }
  }
});

test("al cambiar de pestaña de una oferta, la elegida se marca enseguida y abajo se ve un esqueleto", async ({ page }) => {
  const domain = `esqueleto-${Date.now()}${Math.random().toString(36).slice(2, 6)}.com`;
  const companyName = `Esqueleto ${Date.now()}`;
  await signIn(page, uniqueEmail("rrhh", domain));
  await onboardAsCompany(page, companyName, domain);
  const title = `Oferta lenta ${Date.now().toString(36)}`;
  const job = await publishJobFor(companyName, title);
  await page.goto(`/es/panel/ofertas/${job.id}`);
  await waitForHydration(page);

  // Los botones contorneados tienen borde (no transparente), también los que son enlaces.
  const viewPublic = page.getByRole("link", { name: "Ver oferta publicada" });
  expect(await viewPublic.evaluate((el) => getComputedStyle(el).borderTopColor)).not.toBe("rgba(0, 0, 0, 0)");

  // La página de Postulantes tarda: mientras tanto, el encabezado queda y el contenido pasa a un esqueleto.
  await page.route(/\/postulantes/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  const tabs = page.getByRole("navigation", { name: "Secciones de la oferta" });
  await tabs.getByRole("link", { name: "Postulantes" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Cargando" })).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Números" })).toBeHidden();
  await page.waitForURL(/\/postulantes$/);
  await expect(tabs.getByRole("link", { name: "Postulantes" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("status").filter({ hasText: "Cargando" })).toHaveCount(0);
});
