import { admin, expect, expectNoA11yViolations, expectToast, onboardAsCandidate, onboardAsCompany, publishJobFor, signIn, signInAsReadyCandidate, test, uniqueEmail } from "./support/fixtures";

test("una oferta propia puede recibir las postulaciones en otro sitio y la candidata lleva el registro", async ({ page, browser }) => {
  test.slow();
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const companyName = `Portal ${run}`;
  const domain = `portal-${run}.com`;
  const title = `Analista externo ${run}`;

  // La empresa elige "En otro sitio" y carga el link de su portal.
  await signIn(page, uniqueEmail("rrhh", domain));
  await onboardAsCompany(page, companyName, domain);
  const job = await publishJobFor(companyName, title);
  await page.goto(`/es/panel/ofertas/${job.id}/editar`);
  const apply = page.getByRole("group", { name: "¿Dónde se postulan?" });
  await expect(page.getByRole("group", { name: "Preguntas filtro" })).toBeVisible();
  await apply.getByRole("radio", { name: "En otro sitio" }).check();
  // Las preguntas filtro son de la postulación en Pistaklero: desaparecen.
  await expect(page.getByRole("group", { name: "Preguntas filtro" })).toHaveCount(0);
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByLabel(/Link para postularse/)).toBeFocused();
  await page.getByLabel(/Link para postularse/).fill(`${domain}/trabaja-con-nosotros`);
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expectToast(page, "Oferta guardada.");

  // La candidata ve "Postularme" (afuera) en vez de la postulación rápida.
  let candidate = await (await browser.newContext()).newPage();
  const candidateId = await signInAsReadyCandidate(candidate, "Eli Externa");
  await candidate.goto(`/es?q=${encodeURIComponent(title)}`);
  const card = candidate.getByRole("article").filter({ hasText: title });
  await expect(card.getByRole("link", { name: `Postularme a ${title} en otro sitio (se abre en una pestaña nueva)` })).toBeVisible();
  await expect(card.getByRole("button", { name: /Postulación rápida/ })).toHaveCount(0);

  await card.getByRole("link", { name: title, exact: true }).click();
  await expect(candidate.getByRole("button", { name: "Postulación rápida" })).toHaveCount(0);
  await expect(candidate.getByRole("region", { name: "Cómo sigue" })).toContainText("Llevás el seguimiento en Mis postulaciones");
  // La escribió la empresa acá: no lleva el aviso de "es un resumen".
  await expect(candidate.getByText("Este es un resumen de una oferta publicada en otro sitio")).toHaveCount(0);
  // Abre una pestaña nueva que pasa por nuestra ruta (cuenta el clic) y sigue al portal de la empresa.
  const [portal, portalRequest] = await Promise.all([
    candidate.waitForEvent("popup"),
    candidate.context().waitForEvent("request", (request) => request.url() === `https://${domain}/trabaja-con-nosotros`),
    candidate.getByRole("link", { name: /^Postularme \(en otro sitio/ }).click(),
  ]);
  expect(portalRequest.url()).toBe(`https://${domain}/trabaja-con-nosotros`);
  // Se postula allá y vuelve por las suyas, abriendo Pistaklero de nuevo (cerró la pestaña, o el
  // celular la descartó): "¿Te postulaste?" igual aparece, sin depender de que la pestaña reciba el foco.
  await candidate.waitForTimeout(3200);
  await portal.close();
  const context = candidate.context();
  await candidate.close();
  candidate = await context.newPage();
  await candidate.goto("/es");
  const question = candidate.getByRole("dialog", { name: /¿Te postulaste\?/ });
  await expect(question).toContainText(title);
  await question.getByRole("button", { name: "Sí, me postulé" }).click();
  await expectToast(candidate, "la sumamos a Mis postulaciones");
  // La tarjeta ya lo dice.
  await candidate.goto(`/es?q=${encodeURIComponent(title)}`);
  await expect(candidate.getByRole("article").filter({ hasText: title }).getByRole("link", { name: "Te postulaste" })).toBeVisible();

  await candidate.goto("/es/mis-postulaciones");
  const elsewhere = candidate.getByRole("region", { name: "En otros sitios" });
  await expect(elsewhere.getByRole("link", { name: title })).toBeVisible();
  await expect(elsewhere).toContainText(companyName);

  // Lleva su propio seguimiento: marca la etapa y la ve en la línea de tiempo.
  const item = elsewhere.getByRole("listitem").filter({ hasText: title }).first();
  await expect(item.getByText("Me postulé", { exact: true }).first()).toBeVisible();
  await item.getByLabel(/¿Cómo va\?/).selectOption("interview");
  await item.getByRole("button", { name: "Actualizar" }).click();
  await expectToast(candidate, "Actualizamos tu postulación.");
  const steps = item.getByRole("list", { name: "Recorrido de la postulación" }).getByRole("listitem");
  await expect(steps).toHaveText([/^Me postulé/, /^Me contactaron.*salteada/i, /^Entrevista/, /^Me hicieron una oferta/, /^¡Quedé!/]);
  await expect(item.locator('[aria-current="step"]')).toContainText("Entrevista");
  await expectNoA11yViolations(candidate);

  // Pasado un mes sin novedades en "Me postulé", le sugerimos marcarla "Sin respuesta" con un clic.
  const old = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString();
  await admin.from("external_applications").update({ stage: "applied", stage_changed_at: old }).eq("candidate_id", candidateId).eq("job_id", job.id);
  await candidate.reload();
  await expect(item.getByText(/Pasó más de un mes sin novedades/)).toBeVisible();
  await item.getByRole("button", { name: /^Marcar sin respuesta\s*:/ }).click();
  await expectToast(candidate, "Actualizamos tu postulación.");
  await expect(item.getByText("Sin respuesta", { exact: true }).first()).toBeVisible();
  await expect(item.getByText(/Pasó más de un mes sin novedades/)).toHaveCount(0);

  // Si la pregunta no llega (o dijo "todavía no"), la anota a mano desde la oferta.
  const other = await publishJobFor(companyName, `Soporte externo ${run}`);
  await admin.from("jobs").update({ external_url: `https://${domain}/soporte` }).eq("id", other.id);
  await candidate.goto(`/es/empleos/${other.slug}`);
  await candidate.getByRole("button", { name: "Ya me postulé" }).click();
  await expectToast(candidate, "la sumamos a Mis postulaciones");
  // El botón se va y el foco pasa al enlace que lo reemplaza.
  await expect(candidate.getByRole("link", { name: "Ver cómo va" })).toBeFocused();
  await expect(candidate.getByRole("button", { name: "Ya me postulé" })).toHaveCount(0);
});

test("sin sesión: al volver pregunta, y al crear la cuenta la postulación queda anotada", async ({ page, browser }) => {
  test.slow();
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const companyName = `Invitada ${run}`;
  const domain = `invitada-${run}.com`;
  const title = `Tester externo ${run}`;
  await signIn(page, uniqueEmail("rrhh", domain));
  await onboardAsCompany(page, companyName, domain);
  const job = await publishJobFor(companyName, title);
  await admin.from("jobs").update({ external_url: `https://${domain}/empleos` }).eq("id", job.id);

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(`/es/empleos/${job.slug}`);
  const [portal] = await Promise.all([visitor.context().waitForEvent("page"), visitor.getByRole("link", { name: /^Postularme \(en otro sitio/ }).click()]);
  await visitor.waitForTimeout(3200);
  await portal.close();
  await visitor.reload();
  const question = visitor.getByRole("dialog", { name: /¿Te postulaste\?/ });
  await expect(question).toContainText("creá tu cuenta");
  await expectNoA11yViolations(visitor);
  await question.getByRole("button", { name: "Sí, me postulé" }).click();
  await visitor.waitForURL(/\/es\/ingresar\?/);

  // Crea la cuenta y completa la bienvenida: sin volver a preguntarle, queda en Mis postulaciones.
  await signIn(visitor, uniqueEmail("nueva"));
  // Sin el último paso del ayudante (recarga la página), que se llevaría el aviso.
  await onboardAsCandidate(visitor, "Ana Pérez", { finishSetup: false });
  await expectToast(visitor, `sumamos «${title}» a Mis postulaciones`);
  await visitor.goto(`/es/empleos/${job.slug}`);
  await expect(visitor.getByRole("link", { name: "Ver cómo va" })).toBeVisible();
});
