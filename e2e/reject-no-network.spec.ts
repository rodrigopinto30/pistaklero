import type { Page } from "@playwright/test";
import { admin, expect, onboardAsCompany, publishJobFor, seedCandidate, signIn, test, uniqueEmail } from "./support/fixtures";
import { cutNetwork, loseResponses } from "./support/network";

/*
 * «Descartar a …» abre un diálogo con lo que la empresa priorizó (casillas) y un mensaje que arma y edita a mano para quien
 * no pasó. Con la red cortada al enviar, Next mostraba su pantalla de error y se perdía todo lo escrito. Ahora el diálogo
 * sigue abierto con lo tildado y el mensaje, avisa con el foco puesto en el aviso y deja reintentar.
 * Y como sin respuesta no se sabe si el servidor llegó a descartar a la persona, el aviso no afirma que falló: manda a mirar
 * «Cerradas» en otra pestaña (el diálogo es modal: cerrarlo para ir a mirar descartaría lo escrito) antes de probar de nuevo.
 * Si el servidor sí había descartado y la persona reintenta, la base lo rechaza: la lista se actualiza y no se dice «no se guardó».
 */

const NO_RESPONSE = "No sabemos si se descartó. Antes de probar de nuevo, abrí Cerradas en otra pestaña y mirá si ya está.";
const CUSTOM_MESSAGE = "Gracias por tu tiempo. Buscábamos más experiencia con bases de datos.";

const token = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Una empresa con una oferta (requisitos Python y SQL) y una persona «Vista», con el diálogo de descartar abierto y completado. */
async function openRejectDialog(page: Page) {
  const run = token();
  const companyName = `Descartar ${run}`;
  await signIn(page, uniqueEmail("rrhh", `descartar-${run}.com`));
  await onboardAsCompany(page, companyName, `descartar-${run}.com`);
  const job = await publishJobFor(companyName, `Soporte ${run}`);
  await admin.from("job_requirements").insert([
    { job_id: job.id, position: 1, name: "Python", years: null },
    { job_id: job.id, position: 2, name: "SQL", years: null },
  ]);
  const userId = await seedCandidate(uniqueEmail("ana"), "Ana Lima");
  const { data: application } = await admin.from("applications").insert({ job_id: job.id, candidate_id: userId, status: "viewed" }).select("id").single();
  await page.goto(`/es/panel/ofertas/${job.id}/postulantes?estado=viewed`);

  await page.getByRole("button", { name: "Descartar a Ana Lima" }).click();
  const dialog = page.getByRole("dialog", { name: "Descartar a Ana Lima" });
  const prioritized = dialog.getByRole("group", { name: "¿Qué priorizaron para este puesto?" });
  await prioritized.getByLabel("Python").check();
  await prioritized.getByLabel("SQL").check();
  const message = dialog.getByLabel("Mensaje para la persona");
  await message.fill(CUSTOM_MESSAGE);
  return { dialog, prioritized, message, applicationId: application!.id, send: dialog.getByRole("button", { name: "Descartar y enviar" }) };
}

const applicationOf = async (id: string) =>
  (await admin.from("applications").select("status, rejection_message, feedback_skills").eq("id", id).single()).data;

test("descartar sin red no pierde lo tildado ni el mensaje, avisa y se puede reintentar", async ({ page, consoleErrors }) => {
  test.slow();
  const { dialog, prioritized, message, applicationId, send } = await openRejectDialog(page);
  const aviso = dialog.getByRole("alert").filter({ hasText: NO_RESPONSE });

  // El corte tarda en llegar: mientras el pedido está en vuelo el botón lo dice y no se puede cerrar (cerrar no frena el pedido,
  // que podría llegar igual y descartar a la persona sin que se vea).
  const restore = await cutNetwork(page, consoleErrors, 800);
  await send.click();
  await expect(dialog.getByRole("button", { name: "Procesando…" })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Cancelar" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await expect(aviso).toBeVisible();
  // El botón estuvo deshabilitado y el foco se perdía: ahora pasa al aviso.
  await expect(aviso).toBeFocused();
  await expect(dialog).toBeVisible();
  await expect(send).toBeEnabled();
  // El aviso y el botón para reintentar se ven juntos: no hace falta desplazarse dentro del diálogo.
  await expect(send).toBeInViewport({ ratio: 1 });
  // El enlace abre «Cerradas» en otra pestaña (el diálogo es modal: ir a mirar en esta lo cerraría y se perdería lo escrito).
  await expect(aviso.getByRole("link", { name: "Cerradas en otra pestaña" })).toHaveAttribute("href", "?estado=closed");
  await expect(aviso.getByRole("link", { name: "Cerradas en otra pestaña" })).toHaveAttribute("target", "_blank");
  await expect(prioritized.getByLabel("Python")).toBeChecked();
  await expect(prioritized.getByLabel("SQL")).toBeChecked();
  await expect(message).toHaveValue(CUSTOM_MESSAGE);
  expect((await applicationOf(applicationId))?.status).toBe("viewed");

  // Un segundo fallo igual se anuncia y se enfoca de nuevo (el aviso viejo se reemplaza por uno nuevo).
  const first = await aviso.elementHandle();
  await send.click();
  await expect.poll(() => first!.evaluate((node) => node.isConnected)).toBe(false);
  await expect(aviso).toBeFocused();
  await expect(message).toHaveValue(CUSTOM_MESSAGE);

  // Vuelve la red: el mismo diálogo, sin volver a escribir nada, descarta con lo que había.
  await restore();
  await send.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Estado actualizado: le avisamos en el sitio.")).toBeVisible();
  await expect.poll(async () => (await applicationOf(applicationId))?.status, { timeout: 15_000 }).toBe("rejected");
  const saved = await applicationOf(applicationId);
  expect(saved?.rejection_message).toBe(CUSTOM_MESSAGE);
  expect([...(saved?.feedback_skills ?? [])].sort()).toEqual(["Python", "SQL"]);
});

test("descartar: si el servidor descarta y se pierde la respuesta, no dice que falló y reintentar actualiza la lista", async ({ page, consoleErrors }) => {
  test.slow();
  const { dialog, message, applicationId, send } = await openRejectDialog(page);
  const aviso = dialog.getByRole("alert").filter({ hasText: NO_RESPONSE });

  const restore = await loseResponses(page, consoleErrors);
  await send.click();
  await expect(aviso).toBeVisible();
  // El servidor sí la descartó: el aviso no puede afirmar que no se guardó ni mostrar el error genérico de guardado.
  await expect(dialog.getByText("No pudimos guardar los cambios")).toHaveCount(0);
  expect((await applicationOf(applicationId))?.status).toBe("rejected");
  await expect(message).toHaveValue(CUSTOM_MESSAGE);

  // Mirar en «Cerradas», como dice el aviso, encuentra a la persona; y el diálogo de acá sigue abierto con lo escrito.
  const [popup] = await Promise.all([page.waitForEvent("popup"), aviso.getByRole("link", { name: "Cerradas en otra pestaña" }).click()]);
  await expect(popup.getByRole("heading", { name: "Ana Lima", exact: true })).toBeVisible();
  await popup.close();
  await expect(dialog).toBeVisible();
  await expect(message).toHaveValue(CUSTOM_MESSAGE);
  await restore();

  // Si reintenta igual: la base lo rechaza (ya no está abierta). Se dice lo que pasó y la lista se actualiza
  // (si no, la tarjeta queda en «Vistas» con su botón «Descartar», porque la actualización de la primera respuesta se perdió).
  const retry = page.waitForResponse((response) => response.request().method() === "POST" && Boolean(response.request().headers()["next-action"]));
  await send.click();
  const body = await (await retry).text();
  // La respuesta trae también la página actualizada: se mira el resultado de la acción, no cualquier texto.
  expect(body).toMatch(/"formError":"not_open"/);
  expect(body).not.toMatch(/"formError":"unknown"/);
  await expect(page.getByRole("heading", { name: "Ana Lima", exact: true })).toBeHidden();
  // El diálogo se va con la tarjeta: el aviso tiene que verse igual (como toast), no quedar escrito en un diálogo que ya no está.
  // (El texto está dos veces en el DOM: el toast, que es un h2, y una copia de 1 px para lectores de pantalla.)
  await expect(page.locator("h2", { hasText: "Esta postulación ya no está abierta. Actualizamos la lista." })).toBeVisible();
  await expect(page.getByRole("link", { name: "Cerradas 1" })).toBeVisible();
});
