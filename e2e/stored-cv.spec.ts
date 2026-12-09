import { PDFDocument } from "pdf-lib";
import {
  admin,
  confirmDialog,
  expect,
  expectNoA11yViolations,
  onboardAsCompany,
  publishJobFor,
  seedOldApplication,
  signIn,
  signInAsReadyCandidate,
  test,
  uniqueEmail,
} from "./support/fixtures";

/*
 * "Mi CV": la persona guarda su CV en PDF (lo reemplaza o lo borra cuando quiere) y la empresa donde se
 * postuló lo descarga, siempre el actual. Sin CV guardado, descarga el armado con el perfil.
 */
async function pdf(name: string, pages = 1) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage();
  doc.setTitle(name);
  return { name, mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) };
}

test("guarda, reemplaza y borra su CV; la empresa donde se postuló descarga el actual", async ({ browser }) => {
  const companyName = `CV ${Date.now()}`;
  const domain = `cv-${Date.now()}${Math.random().toString(36).slice(2, 6)}.com`;
  const recruiter = await (await browser.newContext()).newPage();
  await signIn(recruiter, uniqueEmail("rrhh", domain));
  await onboardAsCompany(recruiter, companyName, domain);
  const job = await publishJobFor(companyName, `Analista ${Date.now().toString(36)}`);

  const candidate = await (await browser.newContext()).newPage();
  const candidateId = await signInAsReadyCandidate(candidate, "Carla Díaz");
  await seedOldApplication(job.id, candidateId, 0);

  // Sin CV guardado, la empresa descarga el armado con el perfil.
  const applicants = `/es/panel/ofertas/${job.id}/postulantes`;
  await recruiter.goto(applicants);
  const download = recruiter.getByRole("link", { name: "Descargar CV de Carla Díaz, armado con su perfil" });
  await expect(download).toBeVisible();
  await expect(recruiter.getByText("No guardó un CV: se descarga el armado con su perfil.")).toBeVisible();
  const harvard = await recruiter.request.get(`/api/applications/${(await applicationId(job.id, candidateId))}/cv`);
  expect(harvard.status()).toBe(200);
  expect(harvard.headers()["content-type"]).toBe("application/pdf");
  expect(harvard.headers()["cache-control"]).toContain("no-store");
  // El CV Harvard que ve la empresa no lleva el email de la persona.
  const email = (await admin.auth.admin.getUserById(candidateId)).data.user!.email!;
  expect((await harvard.body()).toString("latin1")).not.toContain(email);
  await expectNoA11yViolations(recruiter);

  // La candidata guarda su CV.
  await candidate.goto("/es/perfil");
  const section = candidate.getByRole("region", { name: "Mi CV" });
  await expect(section).toContainText("Si no guardás ninguno");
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
  const first = (await admin.from("candidate_cvs").select("path").eq("candidate_id", candidateId).single()).data!.path;

  // La empresa ahora descarga ese archivo (un enlace firmado al bucket privado).
  await recruiter.goto(`${applicants}?estado=viewed`);
  await expect(recruiter.getByRole("link", { name: "Descargar CV de Carla Díaz" })).toBeVisible();
  await expect(recruiter.getByText("No guardó un CV")).toHaveCount(0);
  const [file] = await Promise.all([recruiter.waitForEvent("download"), recruiter.getByRole("link", { name: "Descargar CV de Carla Díaz" }).click()]);
  expect(file.suggestedFilename()).toBe("CV Carla 2026.pdf");

  // Lo reemplaza: la empresa recibe el nuevo y el anterior se borra.
  await section.getByLabel(/Reemplazarlo por otro PDF/).setInputFiles(await pdf("CV Carla nuevo.pdf"));
  await section.getByRole("button", { name: "Reemplazar CV" }).click();
  await expect(section.getByRole("link", { name: /CV Carla nuevo\.pdf/ })).toBeVisible();
  const [replaced] = await Promise.all([recruiter.waitForEvent("download"), recruiter.getByRole("link", { name: "Descargar CV de Carla Díaz" }).click()]);
  expect(replaced.suggestedFilename()).toBe("CV Carla nuevo.pdf");
  const { data: old } = await admin.storage.from("cvs").list(candidateId);
  expect(old?.map((o) => `${candidateId}/${o.name}`)).not.toContain(first);
  expect(old).toHaveLength(1);

  // Otra empresa no puede pedirlo.
  const other = await (await browser.newContext()).newPage();
  const otherDomain = `otra-${Date.now()}${Math.random().toString(36).slice(2, 6)}.com`;
  await signIn(other, uniqueEmail("rrhh", otherDomain));
  await onboardAsCompany(other, `Otra ${Date.now()}`, otherDomain);
  expect((await other.request.get(`/api/applications/${await applicationId(job.id, candidateId)}/cv`, { maxRedirects: 0 })).status()).toBe(404);

  // Lo borra: vuelve el armado con el perfil y no queda el archivo.
  await section.getByRole("button", { name: "Borrar mi CV" }).click();
  await confirmDialog(candidate, "Sí, borrar");
  await expect(section.getByRole("button", { name: "Guardar CV" })).toBeVisible();
  await expect.poll(async () => (await admin.storage.from("cvs").list(candidateId)).data?.length).toBe(0);
  await recruiter.goto(`${applicants}?estado=viewed`);
  await expect(recruiter.getByRole("link", { name: "Descargar CV de Carla Díaz, armado con su perfil" })).toBeVisible();
});

async function applicationId(jobId: string, candidateId: string) {
  return (await admin.from("applications").select("id").eq("job_id", jobId).eq("candidate_id", candidateId).single()).data!.id;
}
