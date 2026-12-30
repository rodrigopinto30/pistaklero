import type { Page } from "@playwright/test";
import { admin, expect, expectNoA11yViolations, seedCandidate, seedCompanyWithJobs, signIn, signInAsAdmin, signInAsReader, test, uniqueEmail, waitForHydration } from "./support/fixtures";

// «Ver más» / «Cargar más»: quien llegó leyendo hasta el final del listado tiene que quedarse ahí, con lo que ya vio
// donde estaba y las tarjetas nuevas debajo. Antes, Talento y Mis ofertas subían al principio, y las columnas
// (Talento, Empresas, Publicaciones) se reacomodaban enteras al sumar tarjetas.

const token = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

type Seeded = { talent: string; companies: string; posts: string };

/** Datos propios (todo se busca con `?q=`): un poco más que una página de cada sección (24). */
async function seed(): Promise<Seeded> {
  const words = { talent: `Tala${token()}`, companies: `Emp${token()}`, posts: `Pub${token()}` };
  const authorId = await seedCandidate(uniqueEmail("autora"));
  await Promise.all([
    ...Array.from({ length: 30 }, async (_, i) => {
      const id = await seedCandidate(uniqueEmail(`tala${i}`), `${words.talent} Persona${i + 1}`);
      await admin.from("candidates").update({ visibility: "public" }).eq("user_id", id);
    }),
    ...Array.from({ length: 27 }, (_, i) => seedCompanyWithJobs(`${words.companies} Empresa ${i + 1}`, [{ title: `Puesto de ${words.companies} ${i + 1}` }])),
    admin
      .from("posts")
      .insert(Array.from({ length: 27 }, (_, i) => ({ author_id: authorId, slug: `carga-${token()}-${i}`, title: `${words.posts} Consejo ${i + 1}`, body: "Un cuerpo con suficiente texto para publicar." })))
      .then(({ error }) => {
        if (error) throw error;
      }),
  ]);
  return words;
}

let seeded: Promise<Seeded> | undefined;
const data = () => (seeded ??= seed());

/** Las tarjetas de la lista (las que llevan la palabra buscada), con su posición en la página. */
const cards = (page: Page, word: string) =>
  page.evaluate((needle) => {
    // Solo los elementos de la lista principal (no los de listas que hay dentro de cada tarjeta).
    return [...document.querySelectorAll("main li")]
      .filter((li) => li.textContent?.includes(needle) && !li.parentElement?.closest("li"))
      .map((li) => {
        const r = li.getBoundingClientRect();
        return { text: li.textContent ?? "", x: Math.round(r.left), y: Math.round(r.top + scrollY), bottom: Math.round(r.bottom + scrollY) };
      });
  }, word);

/** Cuántos elementos tiene en total la lista a la vista (no las de pantallas ocultas); el aviso cuenta todos, no solo los de la búsqueda. */
const visibleItems = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll("[data-results] > li")].filter((li) => li.getClientRects().length > 0).length);

async function expectStaysPut(page: Page, word: string, button: RegExp) {
  await waitForHydration(page);
  const more = page.getByRole("link", { name: button });
  await more.evaluate((el) => el.scrollIntoView({ block: "end" }));
  await page.waitForTimeout(300);
  const scrollBefore = await page.evaluate(() => Math.round(scrollY));
  const before = await cards(page, word);
  expect(before.length).toBeGreaterThan(0);
  const itemsBefore = await visibleItems(page);

  await more.click();
  await expect.poll(async () => (await cards(page, word)).length, { timeout: 15_000 }).toBeGreaterThan(before.length);
  // Que haya terminado de pintar la página nueva antes de medir.
  await page.waitForTimeout(600);
  const after = await cards(page, word);

  // La pantalla no se movió (ni subió al principio)…
  expect(Math.abs((await page.evaluate(() => Math.round(scrollY))) - scrollBefore)).toBeLessThanOrEqual(2);
  // …lo que ya se había visto sigue exactamente donde estaba…
  for (const old of before) {
    const same = after.find((card) => card.text === old.text);
    expect(same, `«${old.text.slice(0, 50)}» sigue en la lista`).toBeTruthy();
    expect(Math.abs(same!.x - old.x), `«${old.text.slice(0, 50)}» no cambió de columna`).toBeLessThanOrEqual(2);
    expect(Math.abs(same!.y - old.y), `«${old.text.slice(0, 50)}» no cambió de altura`).toBeLessThanOrEqual(2);
  }
  // …y con las listas nuevas, la página sigue sin problemas de accesibilidad.
  await expectNoA11yViolations(page);
  // …y las nuevas están todas debajo de lo anterior.
  const known = new Set(before.map((card) => card.text));
  const added = after.filter((card) => !known.has(card.text));
  expect(added.length).toBeGreaterThan(0);
  const oldBottom = Math.max(...before.map((card) => card.bottom));
  for (const card of added) expect(card.y, `«${card.text.slice(0, 50)}» aparece debajo de lo anterior`).toBeGreaterThanOrEqual(oldBottom - 2);

  // Quien navega con teclado o lector de pantalla sigue desde lo nuevo: el foco pasó a la primera tarjeta nueva (sin
  // mover la pantalla; ya se comprobó arriba) y se avisó cuántas se agregaron.
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.closest("[data-results] > li")?.textContent ?? ""))
    .toBe(added[0]!.text);
  const count = (await visibleItems(page)) - itemsBefore;
  await expect(page.locator("p[aria-live=polite]").filter({ hasText: /agreg/ })).toHaveText(count === 1 ? "Se agregó 1 resultado." : `Se agregaron ${count} resultados.`);
}

for (const [device, viewport] of [["compu", { width: 1366, height: 900 }], ["celu", { width: 390, height: 844 }], ["celu chico", { width: 320, height: 640 }]] as const) {
  test.describe(device, () => {
    test.use({ viewport });
    test.setTimeout(150_000);

    test("Talento: «Ver más» no sube y deja lo ya visto en su lugar con la gente nueva debajo", async ({ page }) => {
      const { talent } = await data();
      await signInAsReader(page, `/es/talento?q=${talent}`);
      await expectStaysPut(page, talent, /^Ver más$/);
    });

    test("Empresas: «Cargar más» no sube y deja lo ya visto en su lugar con las nuevas debajo", async ({ page }) => {
      const { companies } = await data();
      await signInAsReader(page, `/es/empresas?q=${companies}`);
      await expectStaysPut(page, companies, /^Cargar más$/);
    });

    test("Publicaciones: «Cargar más» no sube y deja lo ya visto en su lugar con las nuevas debajo", async ({ page }) => {
      const { posts } = await data();
      await signInAsReader(page, `/es/publicaciones?q=${posts}`);
      await expectStaysPut(page, posts, /^Cargar más$/);
    });

    test("Mis ofertas: «Ver más» no sube y deja lo ya visto en su lugar con las ofertas nuevas debajo", async ({ page }) => {
      const word = `Muchas${token()}`;
      const companyId = await seedCompanyWithJobs(`Empresa ${word}`, Array.from({ length: 24 }, (_, i) => ({ title: `${word} puesto ${i + 1}` })));
      const { data: company } = await admin.from("companies").select("domain").eq("id", companyId).single();
      await signIn(page, `rrhh@${company!.domain}`, "/es/panel/ofertas");
      await expectStaysPut(page, word, /^Ver más$/);
    });

    test("después de pasar por otra sección, «Ver más» lleva el foco a la primera tarjeta nueva y cuenta las que se agregaron", async ({ page }) => {
      // Next deja las pantallas ya visitadas ocultas en el documento: no tienen que contar ni recibir el foco.
      const { talent, companies } = await data();
      await signInAsReader(page, `/es/empresas?q=${companies}`);
      await waitForHydration(page);
      await expect(page.getByRole("link", { name: /^Cargar más$/ })).toBeVisible();
      await page.evaluate((url) => (window as unknown as { next: { router: { push: (url: string) => void } } }).next.router.push(url), `/es/talento?q=${talent}`);
      await expect(page).toHaveURL(new RegExp(`talento\\?q=${talent}`));
      await waitForHydration(page);
      const more = page.getByRole("link", { name: /^Ver más$/ });
      await expect(more).toBeVisible();
      const before = await cards(page, talent);
      await more.click();
      await expect.poll(async () => (await cards(page, talent)).length).toBeGreaterThan(before.length);
      const after = await cards(page, talent);
      const known = new Set(before.map((card) => card.text));
      const firstNew = after.find((card) => !known.has(card.text))!;
      await expect.poll(() => page.evaluate(() => document.activeElement?.closest("[data-results] > li")?.textContent ?? "")).toBe(firstNew.text);
      const notice = page.locator("p[aria-live=polite]").filter({ hasText: /agreg/ });
      await expect(notice).toHaveText(`Se agregaron ${after.length - before.length} resultados.`);
      // El aviso se borra solo: no queda un texto suelto en la página.
      await expect(notice).toHaveCount(0, { timeout: 12_000 });
    });

    test("si mientras llega lo nuevo la persona ya está escribiendo en otro lado, el foco no se le mueve", async ({ page }) => {
      const { talent } = await data();
      await signInAsReader(page, `/es/talento?q=${talent}`);
      await waitForHydration(page);
      await page.route(/page=2/, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        await route.continue();
      });
      const before = (await cards(page, talent)).length;
      const more = page.getByRole("link", { name: /^Ver más$/ });
      await more.evaluate((el) => el.scrollIntoView({ block: "end" }));
      await more.click();
      const search = page.getByPlaceholder(/Buscá por nombre/);
      await search.focus();
      await expect.poll(async () => (await cards(page, talent)).length).toBeGreaterThan(before);
      await expect(page.locator("p[aria-live=polite]").filter({ hasText: /agreg/ })).toHaveText(/Se agreg(ó|aron) \d+ resultados?\./);
      // Sigue en el buscador: lo nuevo se avisa, pero no se le saca el foco a quien escribe.
      await expect(search).toBeFocused();
    });

    test("el botón dice «Cargando…» mientras llega lo nuevo, con conexión lenta", async ({ page }) => {
      const { talent } = await data();
      await signInAsReader(page, `/es/talento?q=${talent}`);
      await waitForHydration(page);
      await page.route(/page=2/, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        await route.continue();
      });
      const more = page.getByRole("link", { name: /^Ver más$/ });
      await more.evaluate((el) => el.scrollIntoView({ block: "end" }));
      const width = (await more.boundingBox())!.width;
      await more.click();
      const loading = page.getByRole("link", { name: "Cargando…" });
      await expect(loading).toBeVisible();
      // El botón no cambia de ancho al mostrar el texto de espera (nada salta).
      expect(Math.abs((await loading.boundingBox())!.width - width)).toBeLessThanOrEqual(1);
      await expect(page.getByRole("link", { name: "Cargando…" })).toHaveCount(0);
    });

    test("Historial del admin: «Ver más» agrega entradas al final, no sube y deja lo ya visto en su lugar", async ({ page }) => {
      // 60 entradas propias, las más nuevas del registro (la primera página trae 50).
      const word = `Historial${token()}`;
      await signInAsAdmin(page);
      const { error } = await admin
        .from("audit_log")
        .insert(Array.from({ length: 60 }, (_, i) => ({ action: "job.hidden", target_type: "job", target_id: `sin-oferta-${i}`, metadata: { title: `${word} oferta ${i + 1}` } })));
      if (error) throw error;
      await page.goto("/es/admin/historial");
      await expectStaysPut(page, word, /^Ver más$/);
      // El pedido se hizo a la misma lista (una sola, que crece), no a otra página.
      await expect(page).toHaveURL(/paginas=2/);
    });

    test("Historial del admin: dos «Ver más» seguidos, sin esperar, también llevan el foco y cuentan lo nuevo", async ({ page }) => {
      // Quien recorre rápido toca el botón de nuevo apenas llega lo anterior (el aviso anterior todavía está).
      const word = `Doble${token()}`;
      await signInAsAdmin(page);
      const { error } = await admin
        .from("audit_log")
        .insert(Array.from({ length: 160 }, (_, i) => ({ action: "job.hidden", target_type: "job", target_id: `sin-oferta-${i}`, metadata: { title: `${word} oferta ${i + 1}` } })));
      if (error) throw error;
      await page.goto("/es/admin/historial");
      await waitForHydration(page);
      const notice = page.locator("p[aria-live=polite]").filter({ hasText: /agreg/ });
      const focusedIndex = () =>
        page.evaluate(() => {
          const li = document.activeElement?.closest("[data-results] > li");
          return li ? [...document.querySelectorAll("[data-results] > li")].indexOf(li) : -1;
        });
      await page.getByRole("link", { name: "Ver más" }).click();
      await expect(notice).toHaveText("Se agregaron 50 resultados.");
      expect(await focusedIndex()).toBe(50);
      // Segundo toque con el aviso del primero todavía visible.
      await page.getByRole("link", { name: "Ver más" }).click();
      await expect.poll(focusedIndex).toBe(100);
      await expect(notice).toHaveText("Se agregaron 50 resultados.");
    });

    test("Historial del admin: al llegar al tope de páginas juntas sigue desde la última entrada, sin perder las anteriores", async ({ page }) => {
      // 260 entradas propias: con 5 páginas juntas se ven las 250 más nuevas y falta una más.
      const word = `Tope${token()}`;
      // Primero se ingresa (nombrar admin también queda en el historial) y después se siembra: así son las más nuevas.
      await signInAsAdmin(page);
      const { error } = await admin
        .from("audit_log")
        .insert(Array.from({ length: 260 }, (_, i) => ({ action: "job.hidden", target_type: "job", target_id: `sin-oferta-${i}`, metadata: { title: `${word} oferta ${i + 1}` } })));
      if (error) throw error;
      await page.goto("/es/admin/historial?paginas=5");
      await waitForHydration(page);
      const list = page.getByRole("list", { name: "Acciones de moderación" });
      await expect(list.getByRole("listitem").filter({ hasText: word })).toHaveCount(250);
      await page.getByRole("link", { name: "Ver más" }).click();
      await expect(page).toHaveURL(/antes=\d+/);
      // La lista nueva sigue donde quedó: la primera es la que viene después de las 250 vistas.
      await expect(list.getByRole("listitem").filter({ hasText: word }).first()).toContainText(`${word} oferta 10`);
      await expect(list.getByRole("listitem").filter({ hasText: `${word} oferta 11` })).toHaveCount(0);
      // Se nota que es una continuación y hay salida para volver a lo más nuevo.
      await expect(page.getByText("Estas son las acciones anteriores a las que ya viste.")).toBeVisible();
      await expectNoA11yViolations(page);
      await page.getByRole("link", { name: "Volver a lo más nuevo" }).click();
      await expect(page).not.toHaveURL(/antes=/);
      await expect(page.getByText("Estas son las acciones anteriores a las que ya viste.")).toHaveCount(0);
      // Si desde ahí ya no queda nada (el total justo en el tope), lo dice en vez de «todavía no hay acciones».
      await page.goto("/es/admin/historial?antes=1");
      await expect(page.getByText("No hay más acciones anteriores.")).toBeVisible();
      await expect(page.getByText("Todavía no hay acciones de moderación.")).toHaveCount(0);
    });
  });
}
