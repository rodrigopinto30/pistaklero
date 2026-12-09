import { admin, emailOf, expect, expectNoA11yViolations, MAILPIT_URL, onboardAsCompany, publishJobFor, signIn, signInAsReadyCandidate, test, uniqueEmail } from "./support/fixtures";

async function lastEmailTo(email: string) {
  let message: { Subject: string; Text: string } | undefined;
  await expect
    .poll(async () => {
      const search = await (await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
      const id = search.messages?.[0]?.ID;
      if (!id) return undefined;
      message = await (await fetch(`${MAILPIT_URL}/api/v1/message/${id}`)).json();
      return message?.Subject;
    }, { timeout: 15_000 })
    .toBeTruthy();
  return message!;
}

test("la empresa gestiona a quien se postuló y la candidata se entera de todo", async ({ browser }) => {
  const companyName = `Pipeline ${Date.now()}`;
  const domain = `pipeline-${Date.now()}${Math.random().toString(36).slice(2, 6)}.com`;
  const recruiter = await (await browser.newContext()).newPage();
  await signIn(recruiter, uniqueEmail("rrhh", domain));
  await onboardAsCompany(recruiter, companyName, domain);
  const title = `Analista ${Date.now().toString(36)}`;
  const job = await publishJobFor(companyName, title);
  // Los requisitos de la oferta son las primeras opciones de la devolución al descartar.
  await admin.from("job_requirements").insert([
    { job_id: job.id, position: 1, name: "React.js", years: 2 },
    { job_id: job.id, position: 2, name: "TypeScript", years: null },
    { job_id: job.id, position: 3, name: "SQL", years: null },
  ]);

  // La candidata se postula
  const candidate = await (await browser.newContext()).newPage();
  const candidateId = await signInAsReadyCandidate(candidate, "Carla Díaz");
  const candidateEmail = await emailOf(candidateId);
  await candidate.goto(`/es/empleos/${job.slug}`);
  await candidate.getByRole("button", { name: "Postularme rápidamente" }).click();
  await candidate.getByRole("dialog", { name: "Postularme" }).getByRole("button", { name: "Enviar postulación" }).click();
  await expect(candidate.getByRole("status").filter({ hasText: "Tu postulación fue enviada" })).toBeVisible();

  // La empresa la ve en "Nuevas"
  await recruiter.goto("/es/panel/ofertas");
  const row = recruiter.getByRole("article").filter({ has: recruiter.getByRole("heading", { name: title }) });
  await expect(row.getByText("1 postulación", { exact: true })).toBeVisible();
  await expect(row.getByText("1 sin revisar", { exact: true })).toBeVisible();
  await row.getByRole("button", { name: `Opciones de «${title}»` }).click();
  await recruiter.getByRole("menuitem", { name: "Ver postulantes" }).click();
  await recruiter.waitForURL(`/es/panel/ofertas/${job.id}/postulantes`);
  await expect(recruiter.getByRole("link", { name: "Nuevas 1" })).toHaveAttribute("aria-current", "page");
  await expect(recruiter.getByRole("heading", { name: "Carla Díaz" })).toBeVisible();
  await expectNoA11yViolations(recruiter);

  // Con su tarjeta a la vista, la postulación pasa sola a "Vista" y la candidata se entera.
  await expect
    .poll(async () => (await admin.from("applications").select("status").eq("job_id", job.id).single()).data?.status, { timeout: 15_000 })
    .toBe("viewed");
  await candidate.goto("/es/mis-postulaciones");
  const journey = candidate.getByRole("listitem").filter({ hasText: title }).getByRole("list", { name: "Recorrido de la postulación" });
  await expect(journey.locator('[aria-current="step"]')).toContainText("Vista");
  await expect(journey.getByRole("listitem").filter({ hasText: "Preseleccionada" })).toContainText("Pendiente");

  // La preselecciona: pasa a "Preseleccionadas" y la candidata recibe el email
  await recruiter.getByLabel("Mover a Carla Díaz a").selectOption("shortlisted");
  await recruiter.getByRole("button", { name: "Mover", exact: true }).click();
  await expect(recruiter.getByRole("heading", { name: "Carla Díaz" })).toBeHidden();
  await recruiter.getByRole("link", { name: "Preseleccionadas 1" }).click();
  await expect(recruiter.getByRole("heading", { name: "Carla Díaz" })).toBeVisible();
  const recruiterJourney = recruiter.getByRole("list", { name: "Recorrido de la postulación" });
  await expect(recruiterJourney.locator('[aria-current="step"]')).toContainText("Preseleccionada");
  await expectNoA11yViolations(recruiter);
  const shortlistEmail = await lastEmailTo(candidateEmail);
  expect(shortlistEmail.Subject).toBe(`Novedades de tu postulación: ${title}`);
  expect(shortlistEmail.Text).toContain("te preseleccionó");

  // La descarta: un diálogo pide qué priorizaron (obligatorio) y arma el mensaje con eso.
  await recruiter.getByRole("button", { name: "Descartar a Carla Díaz" }).click();
  const dialog = recruiter.getByRole("dialog", { name: "Descartar a Carla Díaz" });
  const prioritized = dialog.getByRole("group", { name: "¿Qué priorizaron para este puesto?" });
  // Con 3 requisitos cargados no hace falta sugerir los del área.
  await expect(prioritized.getByRole("group", { name: "Requisitos de la oferta" }).getByRole("checkbox")).toHaveCount(3);
  await expect(prioritized.getByRole("group", { name: /Habituales en/ })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Descartar y enviar" }).click();
  await expect(prioritized.getByRole("checkbox").first()).toBeFocused();
  await prioritized.getByLabel("React.js · 2 años").check();
  await prioritized.getByLabel("TypeScript").check();
  await prioritized.getByLabel("Experiencia liderando equipos").check();
  const message = dialog.getByLabel("Mensaje para la persona");
  await expect(message).toHaveValue(
    /Para este puesto priorizamos experiencia con React\.js \(al menos 2 años\) y TypeScript\. Además, buscábamos experiencia liderando equipos\./
  );
  // Si la empresa edita el mensaje, tildar no se lo pisa; "Volver a armar el mensaje" lo rehace.
  await message.fill("Gracias por postularte. Buscábamos más experiencia con React.");
  await prioritized.getByLabel("Comunicación").check();
  await expect(message).toHaveValue("Gracias por postularte. Buscábamos más experiencia con React.");
  await dialog.getByRole("button", { name: "Volver a armar el mensaje" }).click();
  await expect(message).toHaveValue(/experiencia liderando equipos y habilidades de comunicación\./);
  // Hasta 5: con 5 tildadas, las demás quedan deshabilitadas.
  await prioritized.getByLabel("Expectativas salariales").check();
  await expect(prioritized.getByLabel("SQL")).toBeDisabled();
  await expect(dialog.getByText("Llegaste al máximo de 5")).toBeVisible();
  await prioritized.getByLabel("Expectativas salariales").uncheck();
  await prioritized.getByLabel("Comunicación").uncheck();
  await expectNoA11yViolations(recruiter);
  await dialog.getByRole("button", { name: "Descartar y enviar" }).click();
  await expect(dialog).toBeHidden();
  await recruiter.getByRole("link", { name: "Cerradas 1" }).click();
  await expect(recruiter.getByText("No seleccionada", { exact: true }).filter({ visible: true }).first()).toBeVisible();

  // La candidata ve el mensaje en su lista y en el email
  await candidate.goto("/es/mis-postulaciones");
  const item = candidate.getByRole("listitem").filter({ hasText: title });
  await expect(item.getByText("No seleccionada", { exact: true }).first()).toBeVisible();
  await expect(item.getByText(/Gracias por postularte a/)).toBeVisible();
  await expect(item.getByRole("list", { name: "Lo que priorizaron" }).getByRole("listitem")).toHaveText(["React.js", "TypeScript", "Experiencia liderando equipos"]);
  // La línea de tiempo se corta en "No seleccionada", con cada etapa por la que pasó.
  const steps = item.getByRole("list", { name: "Recorrido de la postulación" }).getByRole("listitem");
  await expect(steps).toHaveText([/^Recibida/, /^Vista/, /^Preseleccionada/, /^No seleccionada/]);
  await expectNoA11yViolations(candidate);
  await expect.poll(async () => (await lastEmailTo(candidateEmail)).Text).toContain("Mensaje de");
  expect((await lastEmailTo(candidateEmail)).Text).toContain("Lo que priorizaron: React.js, TypeScript, Experiencia liderando equipos.");
});
