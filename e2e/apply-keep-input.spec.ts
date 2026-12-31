import { PDFDocument } from "pdf-lib";
import type { Page } from "@playwright/test";
import { addQuestions, admin, expect, expectToast, seedCompanyWithJobs, seedOldApplication, signInAsReadyCandidate, test, userIdOf, waitForHydration } from "./support/fixtures";
import { cutNetwork } from "./support/network";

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

const NO_NETWORK = "No pudimos enviar la postulación. Probá de nuevo.";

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
  const restore = await cutNetwork(page, consoleErrors);
  await send.click();
  await expect(dialog.getByRole("status").filter({ hasText: NO_NETWORK })).toBeVisible();
  await expectKept(dialog, cv);

  await restore();
  await send.click();
  await expect(page.getByRole("status").filter({ hasText: "Tu postulación fue enviada" })).toBeVisible();
});

// Una pestaña abierta de antes de una publicación nueva no reconoce la acción: el servidor lo marca con un encabezado y Next lanza
// UnrecognizedActionError. Reintentar nunca va a funcionar, así que el aviso pide recargar (y no se pierde lo escrito).
test("con la página desactualizada tras una publicación, avisa que hay que recargar y no pierde nada", async ({ page }) => {
  test.slow();
  const { dialog, cv, send } = await fillApplication(page);
  await page.route("**/*", (route) =>
    route.request().method() === "POST" && route.request().headers()["next-action"]
      ? route.fulfill({ status: 200, headers: { "x-nextjs-action-not-found": "1" }, body: "" })
      : route.continue(),
  );
  await send.click();
  await expect(dialog.getByRole("status").filter({ hasText: "Pistaklero se actualizó mientras tenías esta página abierta" })).toBeVisible();
  await expect(dialog.getByText("No pudimos enviar la postulación")).toHaveCount(0);
  await expectKept(dialog, cv);
  await page.unroute("**/*");
});

// Quien reintenta sin red varias veces recibe el mismo error: el lector de pantalla tiene que enterarse de cada intento
// (el aviso pasa por «Enviando…») y el error del intento anterior no queda a la vista mientras se envía.
test("un segundo error idéntico se vuelve a anunciar: el aviso pasa por «Enviando…»", async ({ page, consoleErrors }) => {
  test.slow();
  const { dialog, send } = await fillApplication(page);
  const restore = await cutNetwork(page, consoleErrors, 1200);
  const status = dialog.getByRole("status");
  const visible = dialog.locator("p[aria-hidden=true]").filter({ hasText: NO_NETWORK });
  await send.click();
  await expect(status).toHaveText("Enviando…");
  await expect(status).toHaveText(NO_NETWORK);
  await expect(visible).toBeVisible();
  const height = (await dialog.boundingBox())!.height;
  await send.click();
  await expect(status).toHaveText("Enviando…");
  // Mientras envía, el texto del error anterior no se muestra (ni cambia el alto del diálogo).
  await expect(visible).toBeHidden();
  expect(Math.abs((await dialog.boundingBox())!.height - height)).toBeLessThanOrEqual(1);
  await expect(status).toHaveText(NO_NETWORK);
  await restore();
});

// La respuesta se perdió pero el servidor ya había procesado la postulación: al reintentar dice «Ya te postulaste», y eso
// no es un error de la persona.
test("si ya estaba postulada (la respuesta anterior se perdió), se muestra como hecho y no como error", async ({ page }) => {
  test.slow();
  const { title, dialog, send } = await fillApplication(page);
  const { data: job } = await admin.from("jobs").select("id").eq("title", title).single();
  await seedOldApplication(job!.id, await userIdOf(page), 0);
  await send.click();
  await expect(page.getByRole("status").filter({ hasText: "Ya te postulaste a esta oferta." })).toBeVisible();
  await expect(dialog).toBeHidden();
  await expectToast(page, "Ya te postulaste a esta oferta.");
});

// Cerrar el diálogo mientras se envía: el error no puede quedar donde nadie lo ve.
test("si cierra el diálogo mientras se envía y falla, se avisa igual", async ({ page, consoleErrors }) => {
  test.slow();
  const { dialog, send } = await fillApplication(page);
  const restore = await cutNetwork(page, consoleErrors, 1200);
  await send.click();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expectToast(page, NO_NETWORK);
  await restore();
});

// El aviso de un error con el diálogo cerrado es solo para el error que llega con el diálogo cerrado: no tiene que volver a
// salir cuando la página se refresca por otra cosa (por ejemplo, guardar la oferta).
test("un error ya visto no vuelve a avisarse cuando la página se refresca por otra acción", async ({ page, consoleErrors }) => {
  test.slow();
  const { dialog, send } = await fillApplication(page);
  const restore = await cutNetwork(page, consoleErrors);
  await send.click();
  await expect(dialog.getByRole("status")).toHaveText(NO_NETWORK);
  await restore();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialog).toBeHidden();
  // La página se refresca por otra acción (guardar la oferta, un aviso nuevo…): el formulario sigue montado y vuelve a
  // renderizarse con datos nuevos del servidor.
  const refreshed = page.waitForResponse((response) => response.request().headers()["rsc"] === "1");
  await page.evaluate(() => (window as unknown as { next: { router: { refresh: () => void } } }).next.router.refresh());
  await refreshed;
  // El formulario vuelve a renderizarse un poco después de llegar la respuesta y un aviso dura poco: se vigila de corrido,
  // no con una sola mirada al final.
  const toast = page.getByRole("region", { name: /^(Avisos|Notifications)$/ }).getByText(NO_NETWORK);
  for (let i = 0; i < 30; i++) {
    expect(await toast.count(), "no vuelve a salir el aviso del error ya visto").toBe(0);
    await page.waitForTimeout(100);
  }
});

// El campo de archivo se desmonta al cambiar de opción: al volver, está vacío y no se puede enviar sin elegir uno.
test("al cambiar de opción de CV y volver, el archivo no queda como elegido", async ({ page }) => {
  test.slow();
  const { dialog, cv, send } = await fillApplication(page);
  await cv.getByRole("radio", { name: "No adjuntar CV" }).check();
  await expect(send).toBeEnabled();
  await cv.getByRole("radio", { name: "Subir un CV en PDF" }).check();
  await expect.poll(() => cv.getByLabel(/Tu CV en PDF/).evaluate((input: HTMLInputElement) => input.files?.length ?? -1)).toBe(0);
  await expect(send).toBeDisabled();
  await expect(dialog.getByRole("status")).toHaveText("");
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
  const restore = await cutNetwork(page, consoleErrors);
  await apply.click();
  await expectToast(page, NO_NETWORK);
  await expect(apply).toBeEnabled();

  await restore();
  await apply.click();
  await expectToast(page, `¡Listo! Te postulaste a ${title}.`);
});
