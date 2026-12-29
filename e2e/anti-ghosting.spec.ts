import {
  admin,
  expect,
  onboardAsCompany,
  publishJobFor,
  seedCandidate,
  seedOldApplication,
  signIn,
  test,
  uniqueEmail,
  expectToast,
} from "./support/fixtures";

// Los emails automáticos de todos los días están apagados (bandera `scheduled_emails` en la base, como la deja la migración):
// la tarea no guarda ninguno, pero igual marca a quién le tocaba. Se mira la cola y no Mailpit, y no se toca la bandera
// (es global: dos tests en paralelo se pisarían). Con la bandera prendida lo cubren los tests de la base (05, 14 y 16).
async function queuedTo(email: string) {
  const { data } = await admin.from("email_outbox").select("template").eq("to_email", email);
  return (data ?? []).map((row) => row.template);
}

test("la tarea diaria no manda emails, marca a quién le tocaba, no cierra nada sola y calcula el badge", async ({ page, request }) => {
  const run = Date.now().toString(36);
  const companyName = `Lenta ${run}`;
  const domain = `lenta-${run}.com`;
  const recruiterEmail = uniqueEmail("rrhh", domain);
  await signIn(page, recruiterEmail);
  await onboardAsCompany(page, companyName, domain);
  const job = await publishJobFor(companyName, `Oferta lenta ${run}`);

  const slowEmail = uniqueEmail("espera15");
  const oldEmail = uniqueEmail("espera31");
  const slow = await seedCandidate(slowEmail, "Paula Espera");
  const old = await seedCandidate(oldEmail, "Rita Espera");
  await seedOldApplication(job.id, slow, 15);
  await seedOldApplication(job.id, old, 31);

  // Sin secreto, la ruta no hace nada
  expect((await request.get("/api/internal/cron")).status()).toBe(401);

  const response = await request.get("/api/internal/cron", { headers: { Authorization: `Bearer ${process.env.OUTBOX_SECRET}` } });
  // Otros tests también corren la tarea en paralelo: el resultado se verifica por los emails y la interfaz.
  expect(response.status()).toBe(200);

  // Sin emails: ni el aviso de los 14 días ni el recordatorio a la empresa ni ningún cierre.
  expect(await queuedTo(slowEmail)).toEqual([]);
  expect(await queuedTo(oldEmail)).toEqual([]);
  expect(await queuedTo(recruiterEmail)).toEqual([]);
  // Pero la tarea marca a quién le tocaba: al prender la bandera no sale lo atrasado.
  await expect
    .poll(async () => (await admin.from("applications").select("candidate_warned_at").eq("candidate_id", slow).single()).data?.candidate_warned_at)
    .not.toBeNull();

  // La postulación de 31 días sigue abierta ("Recibida"), no "Sin respuesta".
  const candidatePage = await page.context().browser()!.newContext().then((c) => c.newPage());
  await signIn(candidatePage, oldEmail, "/es/mis-postulaciones");
  const item = candidatePage.getByRole("listitem").filter({ hasText: `Oferta lenta ${run}` });
  await expect(item.getByText("Recibida", { exact: true }).first()).toBeVisible();
  await expect(item.getByText("Sin respuesta", { exact: true })).toHaveCount(0);

  // El badge se muestra en la búsqueda (con pocas postulaciones, "Nueva en Pistaklero")
  await page.goto(`/es?q=${encodeURIComponent(`lenta ${run}`)}`);
  await expect(page.getByRole("article").filter({ hasText: `Oferta lenta ${run}` }).getByText("Nueva en Pistaklero")).toBeVisible();
});

test("el resumen diario no manda email y las preferencias de emails se pueden apagar", async ({ page, request }) => {
  const run = Date.now().toString(36);
  const companyName = `Resumen ${run}`;
  const domain = `resumen-${run}.com`;
  const recruiterEmail = uniqueEmail("rrhh", domain);
  await signIn(page, recruiterEmail);
  await onboardAsCompany(page, companyName, domain);
  const job = await publishJobFor(companyName, `Oferta del resumen ${run}`);
  await seedOldApplication(job.id, await seedCandidate(uniqueEmail("nueva")), 0);

  const response = await request.get("/api/internal/cron", { headers: { Authorization: `Bearer ${process.env.OUTBOX_SECRET}` } });
  expect(response.status()).toBe(200);
  // Sin email de resumen (bandera apagada).
  expect(await queuedTo(recruiterEmail)).toEqual([]);

  // La preferencia de emails se puede apagar desde Ajustes (que entonces no se manda lo prueba la base, en 16_digest.test.sql)
  await page.goto("/es/ajustes");
  await page.getByLabel(/Emails opcionales/).uncheck();
  await page.getByRole("region", { name: "Preferencias" }).getByRole("button", { name: "Guardar" }).click();
  await expectToast(page, "Cambios guardados.");
  await expect(page.getByLabel(/Emails opcionales/)).not.toBeChecked();
});
