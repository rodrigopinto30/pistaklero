import type { Page } from "@playwright/test";
import { admin, expect, onboardAsCompany, publishJobFor, seedCandidate, signIn, test, uniqueEmail } from "./support/fixtures";
import { cutNetwork, loseResponses } from "./support/network";

/*
 * «Descartar a …» abre un diálogo con lo que la empresa priorizó (casillas) y un mensaje que arma y edita a mano para quien
 * no pasó. Con la red cortada al enviar, Next mostraba su pantalla de error y se perdía todo lo escrito. Ahora el diálogo
 * sigue abierto con lo tildado y el mensaje, avisa con el foco puesto en el aviso y deja reintentar.
 * Y como sin respuesta no se sabe si el servidor llegó a descartar a la persona, el aviso no afirma que falló: manda a mirar
 * en «Cerradas» antes de probar de nuevo.
 */

const NO_RESPONSE = "No tuvimos respuesta. Puede que ya se haya descartado: mirá en «Cerradas» antes de probar de nuevo.";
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

  const restore = await cutNetwork(page, consoleErrors);
  await send.click();
  await expect(aviso).toBeVisible();
  // El botón estuvo deshabilitado y el foco se perdía: ahora pasa al aviso.
  await expect(aviso).toBeFocused();
  await expect(dialog).toBeVisible();
  await expect(send).toBeEnabled();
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
  await expect.poll(async () => (await applicationOf(applicationId))?.status, { timeout: 15_000 }).toBe("rejected");
  const saved = await applicationOf(applicationId);
  expect(saved?.rejection_message).toBe(CUSTOM_MESSAGE);
  expect([...(saved?.feedback_skills ?? [])].sort()).toEqual(["Python", "SQL"]);
});

test("descartar: si el servidor descarta y se pierde la respuesta, el aviso no dice que falló", async ({ page, consoleErrors }) => {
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
  await restore();

  // Mirar en «Cerradas», como dice el aviso, encuentra a la persona.
  await page.reload();
  await expect(page.getByRole("link", { name: "Cerradas 1" })).toBeVisible();
});
