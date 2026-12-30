import { PDFDocument } from "pdf-lib";
import type { Page } from "@playwright/test";
import { addQuestions, admin, expect, expectToast, seedCompanyWithJobs, signInAsReadyCandidate, test, waitForHydration } from "./support/fixtures";

/*
 * Postularse no debe hacer perder lo escrito: React vacía el formulario después de CADA respuesta del servidor
 * (también si es un error), y el diálogo no devolvía ni las respuestas ni el CV elegido. Una oferta que se
 * cerró mientras se escribía, el límite diario o un corte de red obligaban a escribir todo de nuevo.
 */
async function pdf(name: string) {
  const doc = await PDFDocument.create();
  doc.addPage();
  doc.setTitle(name);
  return { name, mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) };
}

const ANSWER = "Me interesa porque quiero crecer en producto y trabajar con un equipo chico.";

/** Una oferta con dos preguntas y una candidata lista, con el diálogo abierto y todo completo (respuestas y un CV propio). */
async function fillApplication(page: Page, { file }: { file?: { name: string; mimeType: string; buffer: Buffer } } = {}) {
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const title = `Analista ${run}`;
  await seedCompanyWithJobs(`Empresa ${run}`, [{ title }]);
  const slug = await addQuestions(title);
  await signInAsReadyCandidate(page, "Carla Díaz");
  await page.goto(`/es/empleos/${slug}`);
  await waitForHydration(page);
  await page.getByRole("button", { name: "Postulación rápida" }).click();
  const dialog = page.getByRole("dialog", { name: "Postularme" });
  await dialog.getByLabel(/¿Por qué te interesa\?/).fill(ANSWER);
  await dialog.getByRole("radio", { name: "Avanzado" }).check();
  const cv = dialog.getByRole("group", { name: "CV para esta postulación" });
  await cv.getByRole("radio", { name: "Subir un CV en PDF" }).check();
  await cv.getByLabel(/Tu CV en PDF/).setInputFiles(file ?? (await pdf("CV Carla 2026.pdf")));
  const send = dialog.getByRole("button", { name: "Enviar postulación" });
  await expect(send).toBeEnabled();
  return { title, dialog, cv, send };
}

/** Todo sigue como se dejó: la respuesta, la opción, el CV elegido y el archivo adjunto, y se puede reintentar. */
async function expectKept(dialog: ReturnType<Page["getByRole"]>, cv: ReturnType<Page["getByRole"]>) {
  await expect(dialog.getByLabel(/¿Por qué te interesa\?/)).toHaveValue(ANSWER);
  await expect(dialog.getByRole("radio", { name: "Avanzado" })).toBeChecked();
  await expect(cv.getByRole("radio", { name: "Subir un CV en PDF" })).toBeChecked();
  await expect.poll(() => cv.getByLabel(/Tu CV en PDF/).evaluate((input: HTMLInputElement) => input.files?.[0]?.name ?? "")).toBe("CV Carla 2026.pdf");
  await expect(dialog.getByRole("button", { name: "Enviar postulación" })).toBeEnabled();
}

test("si el servidor rechaza la postulación, no se pierden las respuestas ni el CV elegido", async ({ page }) => {
  test.slow();
  const { title, dialog, cv, send } = await fillApplication(page);
  // La oferta se cierra mientras la persona escribía.
  await admin.from("jobs").update({ status: "closed" }).eq("title", title);
  await send.click();
  await expect(dialog.getByRole("status").filter({ hasText: "Esta oferta ya no recibe postulaciones." })).toBeVisible();
  await expectKept(dialog, cv);

  // Cerrarlo con Escape y volver a abrirlo tampoco vacía nada.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Postulación rápida" }).click();
  await expectKept(dialog, cv);

  // Al volver a abrirse la oferta, reintenta con lo mismo y se postula.
  await admin.from("jobs").update({ status: "published" }).eq("title", title);
  await send.click();
  await expect(page.getByRole("status").filter({ hasText: "Tu postulación fue enviada" })).toBeVisible();
  const { data: job } = await admin.from("jobs").select("id").eq("title", title).single();
  const { data: application } = await admin.from("applications").select("id").eq("job_id", job!.id).single();
  const { data: cvRow } = await admin.from("application_cvs").select("file_name").eq("application_id", application!.id).single();
  expect(cvRow?.file_name).toBe("CV Carla 2026.pdf");
});

test("sin red, la postulación no pierde las respuestas ni el CV y se puede reintentar", async ({ page, consoleErrors }) => {
  test.slow();
  const { dialog, cv, send } = await fillApplication(page);
  await page.route("**/*", (route) => (route.request().method() === "POST" && route.request().headers()["next-action"] ? route.abort() : route.continue()));
  await send.click();
  await expect(dialog.getByRole("status").filter({ hasText: "No pudimos enviar la postulación. Probá de nuevo." })).toBeVisible();
  await expectKept(dialog, cv);

  // El navegador anota el pedido cortado en la consola: es lo que se provocó (cualquier otro error sí hace fallar el test).
  const cut = (message: string) => message.includes("net::ERR_FAILED");
  expect(consoleErrors.some(cut)).toBe(true);
  consoleErrors.splice(0, consoleErrors.length, ...consoleErrors.filter((message) => !cut(message)));
  await page.unroute("**/*");
  await send.click();
  await expect(page.getByRole("status").filter({ hasText: "Tu postulación fue enviada" })).toBeVisible();
});

// La postulación rápida de la tarjeta (1 clic) usa la misma acción: sin red tampoco debe llevar a la pantalla de error.
test("la postulación rápida de la tarjeta sin red avisa, no rompe la página y se puede reintentar", async ({ page, consoleErrors }) => {
  test.slow();
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const title = `Soporte ${run}`;
  await seedCompanyWithJobs(`Empresa ${run}`, [{ title }]);
  await signInAsReadyCandidate(page, "Carla Díaz");
  await page.goto(`/es?q=${encodeURIComponent(title)}`);
  await waitForHydration(page);
  const apply = page.getByRole("button", { name: `Postulación rápida a ${title}` });
  await expect(apply).toBeVisible();
  await page.route("**/*", (route) => (route.request().method() === "POST" && route.request().headers()["next-action"] ? route.abort() : route.continue()));
  await apply.click();
  await expectToast(page, "No pudimos enviar la postulación. Probá de nuevo.");
  await expect(apply).toBeEnabled();

  const cut = (message: string) => message.includes("net::ERR_FAILED");
  expect(consoleErrors.some(cut)).toBe(true);
  consoleErrors.splice(0, consoleErrors.length, ...consoleErrors.filter((message) => !cut(message)));
  await page.unroute("**/*");
  await apply.click();
  await expectToast(page, `¡Listo! Te postulaste a ${title}.`);
});
