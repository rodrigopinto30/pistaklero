import {
  admin,
  codeFromEmail,
  expect,
  expectToast,
  fillNewPassword,
  fillPersonName,
  jobSlug,
  seedCandidate,
  seedCandidateWithPassword,
  seedCompanyWithJobs,
  signInWithPassword,
  test,
  uniqueEmail,
  chooseArea,
} from "./support/fixtures";

const token = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

test("sin sesión, el me gusta queda pendiente y se hace solo al ingresar", async ({ page }) => {
  const name = `Pendiente ${token()}`;
  await seedCompanyWithJobs(name, [{ title: `Empleo de ${name}` }]);
  const email = uniqueEmail("pendiente");
  await seedCandidateWithPassword(email, "Frase-De-La-Candidata-1", "Pía Pendiente");

  await page.goto(`/es/empresas?q=${encodeURIComponent(name)}`);
  const card = page.getByRole("article").filter({ hasText: name });
  await card.getByRole("button", { name: `Ingresá para darle me gusta a ${name}` }).click();
  await expect(page).toHaveURL(/\/es\/ingresar/);

  await signInWithPassword(page, email, "Frase-De-La-Candidata-1");
  // Vuelve a la misma búsqueda, con el me gusta hecho y avisado.
  await page.waitForURL(/\/es\/empresas\?q=Pendiente/);
  await expectToast(page, "Listo: le diste me gusta.");
  await expect(card.getByRole("button", { name: `Me gusta: ${name}` })).toHaveAttribute("aria-pressed", "true");

  // Un segundo intento pendiente del mismo me gusta no lo apaga (prender, nunca alternar).
  await page.context().clearCookies();
  await page.goto(`/es/empresas?q=${encodeURIComponent(name)}`);
  await card.getByRole("button", { name: `Ingresá para darle me gusta a ${name}` }).click();
  await signInWithPassword(page, email, "Frase-De-La-Candidata-1");
  await expectToast(page, "Listo: le diste me gusta.");
  await expect(card.getByRole("button", { name: `Me gusta: ${name}` })).toHaveAttribute("aria-pressed", "true");
});

test("sin cuenta: guardar un empleo, crear la cuenta y volver con el empleo guardado", async ({ page }) => {
  const title = `Guardable ${token()}`;
  await seedCompanyWithJobs("Pendientes SA", [{ title }]);
  const email = uniqueEmail("nueva");

  await page.goto(`/es?q=${encodeURIComponent(title)}`);
  await page.getByRole("button", { name: `Ingresá para guardar ${title}` }).click();
  await page.getByRole("link", { name: "Creá tu cuenta" }).click();
  await page.getByRole("link", { name: /Busco trabajo/ }).click();

  const created = new Date(Date.now() - 1000);
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await fillNewPassword(page, "Mi-Frase-Para-Guardar-1");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await page.getByLabel("Código de 6 dígitos").fill(await codeFromEmail(email, /confirmar el email/, created));
  await page.getByRole("button", { name: "Confirmar" }).click();

  await page.waitForURL(/\/es\/bienvenida\?role=candidate/);
  await fillPersonName(page, "Nina Nueva");
  await chooseArea(page);
  await page.getByRole("button", { name: "Continuar" }).click();

  // Termina de crear la cuenta y vuelve a la búsqueda, con el empleo ya guardado.
  await page.waitForURL(/\/es\?q=/);
  await expectToast(page, "Listo: quedó en Guardados.");
  await page.goto("/es/guardados");
  await expect(page.getByRole("article").filter({ hasText: title })).toBeVisible();
});

async function seedPostTitled(title: string) {
  const authorId = await seedCandidate(uniqueEmail("autora"));
  const { data, error } = await admin
    .from("posts")
    .insert({ author_id: authorId, slug: `post-${token()}`, title, body: "Un cuerpo con suficiente texto para publicar." })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

const likesOf = async (postId: string) => (await admin.from("post_likes").select("post_id", { count: "exact", head: true }).eq("post_id", postId)).count;

test("el me gusta que quedó pendiente y no se completó no se hace después, al ingresar por otro lado", async ({ page }) => {
  const postTitle = `Consejo pendiente ${token()}`;
  const postId = await seedPostTitled(postTitle);
  const jobTitle = `Oferta de la segunda vuelta ${token()}`;
  await seedCompanyWithJobs("Ingreso SA", [{ title: jobTitle }]);
  const email = uniqueEmail("distraida");
  await seedCandidateWithPassword(email, "Frase-De-La-Candidata-1", "Dina Distraída");

  // Toca "me gusta" sin sesión: va a ingresar... y no ingresa: se va al inicio.
  await page.goto("/es/publicaciones");
  await page.getByRole("article").filter({ hasText: postTitle }).getByRole("button", { name: `Ingresá para darle me gusta a ${postTitle}` }).click();
  await expect(page).toHaveURL(/\/es\/ingresar/);
  await page.goto(`/es?q=${encodeURIComponent(jobTitle)}`);

  // Toca una oferta: ingresar de nuevo, esta vez sí.
  await page.getByRole("article").filter({ hasText: jobTitle }).getByRole("link", { name: new RegExp(jobTitle) }).first().click();
  await expect(page).toHaveURL(/\/es\/ingresar\?next=.*motivo=job/);
  await signInWithPassword(page, email, "Frase-De-La-Candidata-1");

  // Entra a la oferta, sin el me gusta viejo (ni su aviso).
  await page.waitForURL(new RegExp(`/es/empleos/${await jobSlug(jobTitle)}`));
  await expect(page.getByRole("heading", { level: 1, name: jobTitle })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Listo: le diste me gusta." })).toHaveCount(0);
  expect(await likesOf(postId)).toBe(0);

  // Y la acción vieja ya no queda guardada: la cookie se borró al ingresar (no solo "no se hizo").
  expect((await page.context().cookies()).some((cookie) => cookie.name === "pending_action")).toBe(false);
});

test("lo que quedó pendiente en el inicio sin filtros tampoco se hace al ingresar por el botón del encabezado", async ({ page }) => {
  const title = `Guardable en el inicio ${token()}`;
  await seedCompanyWithJobs("Inicio SA", [{ title }]);
  const { data: job } = await admin.from("jobs").select("id").eq("slug", await jobSlug(title)).single();
  const email = uniqueEmail("encabezado");
  await seedCandidateWithPassword(email, "Frase-De-La-Candidata-1", "Eli Encabezado");
  const savedCount = async () => (await admin.from("saved_jobs").select("job_id", { count: "exact", head: true }).eq("job_id", job!.id)).count;

  // En el inicio, sin búsqueda ni filtros (donde "volver" es solo /es: el mismo destino que el ingreso del encabezado).
  await page.goto("/es");
  await page.getByRole("button", { name: `Ingresá para guardar ${title}` }).click();
  await expect(page).toHaveURL(/\/es\/ingresar/);

  // No ingresa. Más tarde entra por el botón «Ingresar» del encabezado, sin ningún destino.
  await page.goto("/es");
  await page.getByRole("banner").getByRole("link", { name: "Ingresar", exact: true }).click();
  await expect(page).toHaveURL(/\/es\/ingresar$/);
  await signInWithPassword(page, email, "Frase-De-La-Candidata-1");
  await page.waitForURL("/es");
  expect(await savedCount()).toBe(0);
});

test("lo pendiente de otra página tampoco se hace al crear una cuenta nueva desde otro lado", async ({ page }) => {
  const title = `Guardable viejo ${token()}`;
  await seedCompanyWithJobs("Cuentas SA", [{ title }]);
  const email = uniqueEmail("nueva-aparte");

  // Toca "guardar" sin sesión, no ingresa y, más tarde, crea la cuenta desde el botón del encabezado.
  await page.goto(`/es?q=${encodeURIComponent(title)}`);
  await page.getByRole("button", { name: `Ingresá para guardar ${title}` }).click();
  await expect(page).toHaveURL(/\/es\/ingresar/);
  await page.goto(`/es?q=${encodeURIComponent(title)}`);
  await page.getByRole("link", { name: "Crear cuenta" }).first().click();
  await page.getByRole("link", { name: /Busco trabajo/ }).click();

  const created = new Date(Date.now() - 1000);
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await fillNewPassword(page, "Mi-Frase-Para-Guardar-1");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await page.getByLabel("Código de 6 dígitos").fill(await codeFromEmail(email, /confirmar el email/, created));
  await page.getByRole("button", { name: "Confirmar" }).click();
  await page.waitForURL(/\/es\/bienvenida\?role=candidate/);
  await fillPersonName(page, "Nina Nueva");
  await chooseArea(page);
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.waitForURL(/\/es\/perfil/);

  // No quedó nada guardado de aquel intento.
  await page.goto("/es/guardados");
  await expect(page.getByRole("article").filter({ hasText: title })).toHaveCount(0);
});
