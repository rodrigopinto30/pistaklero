import { admin, expect, expectNoA11yViolations, seedCandidate, seedCandidateWithPassword, seedCompanyWithJobs, signInAsReader, signInWithPassword, test, uniqueEmail, waitForHydration } from "./support/fixtures";

// Quien no inició sesión ve solo una muestra de Empleos, Empresas y Publicaciones: unas 2 filas nítidas (en el celular,
// lo que entra en la pantalla) y, debajo, tarjetas de relleno difuminadas con la invitación a ingresar. Sin el total
// de cada sección ni «Cargar más». Con sesión, todo igual que siempre.

const token = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** Datos únicos por worker (todo se busca con `?q=`, así no importa lo que ya haya en la base). */
async function seed() {
  const words = { jobs: `zj${token()}`, companies: `zc${token()}`, posts: `zp${token()}`, few: `zf${token()}` };
  const authorId = await seedCandidate(uniqueEmail("autora"));
  await Promise.all([
    seedCompanyWithJobs("Muestra SA", Array.from({ length: 10 }, (_, i) => ({ title: `${words.jobs} Oferta ${i + 1}` }))),
    ...Array.from({ length: 9 }, (_, i) => seedCompanyWithJobs(`${words.companies} Empresa ${i + 1}`, [{ title: `Puesto de ${words.companies} ${i + 1}` }])),
    admin
      .from("posts")
      .insert(Array.from({ length: 9 }, (_, i) => ({ author_id: authorId, slug: `muestra-${token()}-${i}`, title: `${words.posts} Consejo ${i + 1}`, body: "Un cuerpo con suficiente texto para publicar." })))
      .then(({ error }) => {
        if (error) throw error;
      }),
    seedCompanyWithJobs("Pocos SA", [{ title: `${words.few} Oferta A` }, { title: `${words.few} Oferta B` }]),
  ]);
  return words;
}

let seeded: ReturnType<typeof seed> | undefined;
const data = () => (seeded ??= seed());

test.setTimeout(120_000);

test("un visitante ve 6 empleos nítidos, el aviso en vez del total y una zona difuminada con la invitación a ingresar", async ({ page }) => {
  const { jobs } = await data();
  await page.goto(`/es?q=${jobs}`);
  await waitForHydration(page);

  // En compu: 2 filas de 3. Hay 10, pero solo se mandan 6.
  await expect(page.getByRole("article")).toHaveCount(6);
  await expect(page.getByText("Una muestra de los empleos. Ingresá para verlos todos.")).toBeVisible();
  // Ni el total ni «Cargar más»; y pedir otra página no trae más.
  await expect(page.getByText(/\b\d+ empleos?\b/)).toHaveCount(0);
  // Los lectores de pantalla siguen recibiendo un aviso por búsqueda, sin el número (WCAG 4.1.3).
  await expect(page.getByRole("status").filter({ hasText: `Resultados para «${jobs}».` })).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Cargar más" })).toHaveCount(0);
  await page.goto(`/es?q=${jobs}&page=2`);
  await expect(page.getByRole("article")).toHaveCount(6);

  // La zona difuminada es relleno: fuera del teclado y de los lectores de pantalla, y sin ningún dato real.
  const filler = page.locator('[inert][aria-hidden="true"]');
  await expect(filler).toHaveCount(1);
  await expect(filler).toHaveText("");
  await expect(filler.locator("a, button, input")).toHaveCount(0);

  // La invitación es contenido real y acompaña al scroll.
  const invite = page.getByRole("region", { name: "Ingresá para ver todos los empleos" });
  await invite.scrollIntoViewIfNeeded();
  await expect(invite).toBeInViewport({ ratio: 1 });
  // Al ingresar o crear la cuenta vuelve a la misma búsqueda (sin la página).
  await expect(invite.getByRole("link", { name: "Ingresar" })).toHaveAttribute("href", new RegExp(`/es/ingresar\\?next=%2Fes%3Fq%3D${jobs}$`));
  await expect(invite.getByRole("link", { name: "Crear cuenta" })).toHaveAttribute("href", new RegExp(`/es/registro\\?next=%2Fes%3Fq%3D${jobs}$`));
  await expectNoA11yViolations(page);

  // Un toque en «Ingresar» lleva al ingreso.
  await invite.getByRole("link", { name: "Ingresar" }).click();
  await expect(page).toHaveURL(/\/es\/ingresar\?next=%2Fes%3Fq%3D/);
});

test("el visitante que busca, ingresa y vuelve a su búsqueda, ya con todos los resultados y el total", async ({ page }) => {
  const { jobs } = await data();
  const email = uniqueEmail("vuelve");
  await seedCandidateWithPassword(email, "Frase-De-La-Candidata-1", "Vera Vuelve");

  await page.goto(`/es?q=${jobs}&page=4`);
  await waitForHydration(page);
  await expect(page.getByRole("article")).toHaveCount(6);
  await page.getByRole("region", { name: "Ingresá para ver todos los empleos" }).getByRole("link", { name: "Ingresar" }).click();
  await signInWithPassword(page, email, "Frase-De-La-Candidata-1");

  // Vuelve a la misma búsqueda (no a la lista pelada ni a la página 4) y ahora ve todo.
  await page.waitForURL(new RegExp(`/es\\?q=${jobs}$`));
  await expect(page.getByRole("status").filter({ hasText: "10 empleos" })).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(10);
  await expect(page.getByRole("region", { name: /Ingresá para ver todos/ })).toHaveCount(0);
});

test("en el celular se ven 3 tarjetas nítidas (lo que entra en la pantalla) y la invitación", async ({ page }) => {
  const { jobs } = await data();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/es?q=${jobs}`);
  await waitForHydration(page);

  await expect(page.getByRole("article")).toHaveCount(3);
  const invite = page.getByRole("region", { name: "Ingresá para ver todos los empleos" });
  await invite.scrollIntoViewIfNeeded();
  await expect(invite).toBeInViewport({ ratio: 1 });
  // Nada se desborda hacia el costado.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expectNoA11yViolations(page);
});

test("Empresas y Publicaciones: 8 tarjetas nítidas en pantalla ancha, sin total, con la invitación", async ({ page }) => {
  const { companies, posts } = await data();

  await page.goto(`/es/empresas?q=${companies}`);
  await waitForHydration(page);
  await expect(page.getByRole("article")).toHaveCount(8);
  await expect(page.getByText("Una muestra de las empresas. Ingresá para verlas todas.")).toBeVisible();
  await expect(page.getByText(/\b\d+ empresas?\b/)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Cargar más" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Ingresá para ver todas las empresas" })).toBeVisible();
  await expectNoA11yViolations(page);

  await page.goto(`/es/publicaciones?q=${posts}`);
  await waitForHydration(page);
  await expect(page.getByRole("article")).toHaveCount(8);
  await expect(page.getByText("Una muestra de las publicaciones. Ingresá para verlas todas.")).toBeVisible();
  await expect(page.getByText(/\b\d+ publicaciones?\b/)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Cargar más" })).toHaveCount(0);
  const invite = page.getByRole("region", { name: "Ingresá para ver todas las publicaciones" });
  await expect(invite.getByRole("link", { name: "Ingresar" })).toHaveAttribute("href", new RegExp(`/es/ingresar\\?next=%2Fes%2Fpublicaciones%3Fq%3D${posts}$`));
  await expectNoA11yViolations(page);
});

test("con pocos resultados se ven todos y no hay aviso ni zona difuminada", async ({ page }) => {
  const { few } = await data();
  await page.goto(`/es?q=${few}`);
  await waitForHydration(page);
  await expect(page.getByRole("article")).toHaveCount(2);
  await expect(page.getByText(/Una muestra de/)).toHaveCount(0);
  await expect(page.getByRole("region", { name: /Ingresá para ver todos/ })).toHaveCount(0);
  await expect(page.locator('[inert][aria-hidden="true"]')).toHaveCount(0);
});

test("con sesión no cambia nada: el total, todas las tarjetas y sin invitación", async ({ page }) => {
  const { jobs, companies, posts } = await data();

  await signInAsReader(page, `/es?q=${jobs}`);
  await expect(page.getByRole("status").filter({ hasText: "10 empleos" })).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(10);
  await expect(page.getByText(/Una muestra de/)).toHaveCount(0);
  await expect(page.getByRole("region", { name: /Ingresá para ver todos/ })).toHaveCount(0);

  await page.goto(`/es/empresas?q=${companies}`);
  await expect(page.getByRole("status").filter({ hasText: "9 empresas" })).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(9);

  await page.goto(`/es/publicaciones?q=${posts}`);
  await expect(page.getByRole("status").filter({ hasText: "9 publicaciones" })).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(9);
});

test("la respuesta del servidor trae solo la muestra: ni tarjetas de más ni el total, aunque se pida otra página", async ({ request }) => {
  const { jobs, companies, posts } = await data();
  // Sin sesión y mirando el cuerpo tal cual llega (no la página ya armada): lo que está oculto con CSS también viaja.
  const check = async (path: string, word: string, expected: number) => {
    const response = await request.get(`${path}?q=${word}&page=2`);
    expect(response.status(), path).toBe(200);
    const body = await response.text();
    const titles = new Set(body.match(new RegExp(`${word} (?:Oferta|Empresa|Consejo) \\d+`, "g")));
    expect(titles.size, `${path}: tarjetas reales en la respuesta`).toBe(expected);
    expect(body, `${path}: total`).not.toContain("total_count");
  };
  await check("/es", jobs, 6);
  await check("/es/empresas", companies, 8);
  await check("/es/publicaciones", posts, 8);
});
