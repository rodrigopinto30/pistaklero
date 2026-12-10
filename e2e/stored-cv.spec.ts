import { PDFDocument } from "pdf-lib";
import {
  admin,
  confirmDialog,
  expect,
  expectNoA11yViolations,
  onboardAsCompany,
  publishJobFor,
  seedCandidate,
  seedOldApplication,
  signIn,
  signInAsReadyCandidate,
  test,
  uniqueEmail,
} from "./support/fixtures";

/*
 * "Mi CV" es privado: la persona lo adjunta al postularse (o sube otro, o ninguno) y la empresa descarga
 * solo la copia que le llegó con esa postulación. Nunca un CV armado con el perfil.
 */
async function pdf(name: string, pages = 1) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage();
  doc.setTitle(name);
  return { name, mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) };
}

test("la empresa descarga solo el CV adjunto a la postulación", async ({ browser }) => {
  // Tres cuentas con su alta completa: en local tarda ~35 s, en CI pasaba los 60 s del tope.
  test.slow();
  const companyName = `CV ${Date.now()}`;
  const domain = `cv-${Date.now()}${Math.random().toString(36).slice(2, 6)}.com`;
  const recruiter = await (await browser.newContext()).newPage();
  await signIn(recruiter, uniqueEmail("rrhh", domain));
  await onboardAsCompany(recruiter, companyName, domain);
  const suffix = Date.now().toString(36);
  const withSaved = await publishJobFor(companyName, `Analista ${suffix}`);
  const withUpload = await publishJobFor(companyName, `Diseñadora ${suffix}`);
  const withoutCv = await publishJobFor(companyName, `Soporte ${suffix}`);

  const candidate = await (await browser.newContext()).newPage();
  const candidateId = await signInAsReadyCandidate(candidate, "Carla Díaz");

  // Guarda "Mi CV" (privado).
  await candidate.goto("/es/perfil");
  const section = candidate.getByRole("region", { name: "Mi CV" });
  await expect(section).toContainText("Es privado");
  const save = section.getByRole("button", { name: "Guardar CV" });
  await expect(save).toBeDisabled();
  // Un archivo que no es PDF se rechaza por su contenido, aunque se llame .pdf.
  const input = section.getByLabel(/Tu CV en PDF/);
  await input.setInputFiles({ name: "cv.pdf", mimeType: "application/pdf", buffer: Buffer.from("hola") });
  await expect(input).toHaveAccessibleDescription(/El archivo tiene que ser un PDF\./);
  await expect(save).toBeDisabled();
  await input.setInputFiles(await pdf("CV Carla 2026.pdf"));
  await expect(save).toBeEnabled();
  await save.click();
  await expect(section.getByRole("link", { name: /CV Carla 2026\.pdf/ })).toBeVisible();
  await expectNoA11yViolations(candidate);

  // 1) Se postula con "Mi CV" (viene elegido).
  await candidate.goto(`/es/empleos/${withSaved.slug}`);
  await candidate.getByRole("button", { name: "Postularme rápidamente" }).click();
  const dialog = candidate.getByRole("dialog", { name: "Postularme" });
  const cv = dialog.getByRole("group", { name: "CV para esta postulación" });
  await expect(cv.getByRole("radio", { name: "Mi CV: CV Carla 2026.pdf" })).toBeChecked();
  await expect(cv).toHaveAccessibleDescription("La empresa solo puede descargar el CV que adjuntes acá.");
  await expectNoA11yViolations(candidate);
  await dialog.getByRole("button", { name: "Enviar postulación" }).click();
  await expect(candidate.getByRole("status").filter({ hasText: "Tu postulación fue enviada" })).toBeVisible();

  // 2) Sube otro CV solo para esta oferta.
  await candidate.goto(`/es/empleos/${withUpload.slug}`);
  await candidate.getByRole("button", { name: "Postularme rápidamente" }).click();
  await cv.getByRole("radio", { name: "Subir otro CV en PDF" }).check();
  const send = dialog.getByRole("button", { name: "Enviar postulación" });
  await expect(send).toBeDisabled();
  await cv.getByLabel(/Tu CV en PDF/).setInputFiles(await pdf("CV Carla diseño.pdf"));
  await expect(send).toBeEnabled();
  await send.click();
  await expect(candidate.getByRole("status").filter({ hasText: "Tu postulación fue enviada" })).toBeVisible();

  // 3) Sin CV.
  await candidate.goto(`/es/empleos/${withoutCv.slug}`);
  await candidate.getByRole("button", { name: "Postularme rápidamente" }).click();
  await cv.getByRole("radio", { name: "No adjuntar CV" }).check();
  await expect(cv).toHaveAccessibleDescription(/Sin CV, la empresa no va a poder descargarlo/);
  await dialog.getByRole("button", { name: "Enviar postulación" }).click();
  await expect(candidate.getByRole("status").filter({ hasText: "Tu postulación fue enviada" })).toBeVisible();

  // Después cambia y borra "Mi CV": lo que ya mandó no cambia.
  await candidate.goto("/es/perfil");
  await section.getByLabel(/Reemplazarlo por otro PDF/).setInputFiles(await pdf("CV Carla nuevo.pdf"));
  await section.getByRole("button", { name: "Reemplazar CV" }).click();
  await expect(section.getByRole("link", { name: /CV Carla nuevo\.pdf/ })).toBeVisible();
  await section.getByRole("button", { name: "Borrar mi CV" }).click();
  await confirmDialog(candidate, "Sí, borrar");
  await expect(section.getByRole("button", { name: "Guardar CV" })).toBeVisible();
  // Quedan solo las dos copias de las postulaciones.
  await expect.poll(async () => (await admin.storage.from("cvs").list(candidateId)).data?.length).toBe(2);

  // La empresa descarga cada copia (un enlace firmado al bucket privado).
  const applicants = (jobId: string) => `/es/panel/ofertas/${jobId}/postulantes`;
  await recruiter.goto(applicants(withSaved.id));
  const [first] = await Promise.all([recruiter.waitForEvent("download"), recruiter.getByRole("link", { name: "Descargar CV de Carla Díaz" }).click()]);
  expect(first.suggestedFilename()).toBe("CV Carla 2026.pdf");
  await expectNoA11yViolations(recruiter);
  await recruiter.goto(`${applicants(withUpload.id)}?estado=received`);
  const [second] = await Promise.all([recruiter.waitForEvent("download"), recruiter.getByRole("link", { name: "Descargar CV de Carla Díaz" }).click()]);
  expect(second.suggestedFilename()).toBe("CV Carla diseño.pdf");

  // Sin CV adjunto: el botón está desactivado y no se arma ninguno con el perfil.
  await recruiter.goto(applicants(withoutCv.id));
  await expect(recruiter.getByRole("button", { name: "No adjuntó CV" })).toBeDisabled();
  await expect(recruiter.getByRole("link", { name: /Descargar CV/ })).toHaveCount(0);
  const none = await recruiter.request.get(`/api/applications/${await applicationId(withoutCv.id, candidateId)}/cv`, { maxRedirects: 0 });
  expect(none.status()).toBe(404);
  expect(none.headers()["cache-control"]).toContain("no-store");
  await expectNoA11yViolations(recruiter);

  // Otra empresa no puede pedirlo.
  const other = await (await browser.newContext()).newPage();
  const otherDomain = `otra-${Date.now()}${Math.random().toString(36).slice(2, 6)}.com`;
  await signIn(other, uniqueEmail("rrhh", otherDomain));
  await onboardAsCompany(other, `Otra ${Date.now()}`, otherDomain);
  expect((await other.request.get(`/api/applications/${await applicationId(withSaved.id, candidateId)}/cv`, { maxRedirects: 0 })).status()).toBe(404);

  // La candidata ve en Mis postulaciones qué CV mandó.
  await candidate.goto("/es/mis-postulaciones");
  await expect(candidate.getByRole("link", { name: "CV Carla 2026.pdf" })).toBeVisible();
  await expect(candidate.getByRole("link", { name: "CV Carla diseño.pdf" })).toBeVisible();
});

async function applicationId(jobId: string, candidateId: string) {
  return (await admin.from("applications").select("id").eq("job_id", jobId).eq("candidate_id", candidateId).single()).data!.id;
}

// Al borrarse una postulación (con la oferta, la empresa o la cuenta), su PDF no queda guardado para siempre:
// la base lo encola y la tarea diaria lo borra de Storage.
test("la tarea diaria borra el CV de una postulación que ya no existe", async ({ request }) => {
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const company = `Limpieza ${run}`;
  const { data: user } = await admin.auth.admin.createUser({ email: uniqueEmail("rrhh", `limpieza-${run}.com`), email_confirm: true });
  await admin.from("profiles").insert({ id: user.user!.id, role: "recruiter" });
  const { data: created } = await admin
    .from("companies")
    .insert({ name: company, slug: `limpieza-${run}`, domain: `limpieza-${run}.com`, website_url: `https://limpieza-${run}.com` })
    .select("id")
    .single();
  await admin.from("company_members").insert({ company_id: created!.id, user_id: user.user!.id, member_role: "owner" });
  const job = await publishJobFor(company, `Limpieza ${run}`);
  const candidate = await seedCandidate(uniqueEmail("limpieza"));
  await seedOldApplication(job.id, candidate, 0);
  const { data: application } = await admin.from("applications").select("id").eq("job_id", job.id).eq("candidate_id", candidate).single();
  const name = `${crypto.randomUUID().replace(/-/g, "")}.pdf`;
  const path = `${candidate}/${name}`;
  await admin.storage.from("cvs").upload(path, (await pdf("Limpieza.pdf")).buffer, { contentType: "application/pdf" });
  await admin.from("application_cvs").insert({ application_id: application!.id, path, file_name: "Limpieza.pdf" });
  const files = async () => ((await admin.storage.from("cvs").list(candidate)).data ?? []).map((f) => f.name);
  expect(await files()).toContain(name);

  await admin.from("applications").delete().eq("id", application!.id);
  const response = await request.get("/api/internal/cron", { headers: { Authorization: `Bearer ${process.env.OUTBOX_SECRET}` } });
  expect(response.status()).toBe(200);
  expect(await files()).not.toContain(name);
  expect((await admin.from("storage_cleanup").select("id").eq("path", path)).data).toEqual([]);
});
