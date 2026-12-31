import type { Page } from "@playwright/test";
import { admin, expect, onboardAsCompany, publishJobFor, seedCandidate, signIn, test, uniqueEmail } from "./support/fixtures";
import { cutNetwork, loseResponses } from "./support/network";

/*
 * «Mover a …» cambia de etapa a una persona del tablero. Con la red cortada Next mostraba su pantalla de error, y tras un fallo el
 * selector volvía a su primera opción (se perdía lo elegido). Además, al salir bien la tarjeta pasa a otra pestaña y se va con el
 * formulario: el aviso «Estado actualizado» nunca se llegaba a ver.
 * Repetir un movimiento es inofensivo: si el servidor ya lo había hecho (se perdió solo la respuesta), la base lo rechaza y la
 * acción actualiza la lista y avisa que ya cambió.
 */

const NOT_SAVED = "No sabemos si ya se guardó. Probá de nuevo: si ya estaba hecho, te lo avisamos.";
const UPDATED = "Estado actualizado: le avisamos en el sitio.";
const CHANGED = "Esta postulación ya cambió de etapa. Actualizamos la lista.";

const token = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** Una empresa con una oferta y una persona «Vista» en el tablero. */
async function openBoard(page: Page) {
  const run = token();
  const companyName = `Mover ${run}`;
  await signIn(page, uniqueEmail("rrhh", `mover-${run}.com`));
  await onboardAsCompany(page, companyName, `mover-${run}.com`);
  const job = await publishJobFor(companyName, `Soporte ${run}`);
  const userId = await seedCandidate(uniqueEmail("ana"), "Ana Lima");
  const { data: application } = await admin.from("applications").insert({ job_id: job.id, candidate_id: userId, status: "viewed" }).select("id").single();
  await page.goto(`/es/panel/ofertas/${job.id}/postulantes?estado=viewed`);
  return {
    applicationId: application!.id,
    select: page.getByLabel("Mover a Ana Lima a"),
    move: page.getByRole("button", { name: "Mover", exact: true }),
    card: page.getByRole("heading", { name: "Ana Lima", exact: true }),
    alert: page.getByRole("alert").filter({ hasText: NOT_SAVED }),
  };
}

const statusOf = async (id: string) => (await admin.from("applications").select("status").eq("id", id).single()).data?.status;

test("mover sin red conserva lo elegido, avisa y al volver la red mueve y avisa", async ({ page, consoleErrors }) => {
  test.slow();
  const { applicationId, select, move, card, alert } = await openBoard(page);
  await select.selectOption("interview");

  const restore = await cutNetwork(page, consoleErrors);
  await move.click();
  await expect(alert).toBeVisible();
  // El botón se deshabilita mientras envía y el foco se perdía: pasa al aviso.
  await expect(alert).toBeFocused();
  // Un solo aviso: el mensaje común del formulario no repite el texto.
  await expect(page.getByText(NOT_SAVED).filter({ visible: true })).toHaveCount(1);
  await expect(select).toHaveValue("interview");
  await expect(card).toBeVisible();
  expect(await statusOf(applicationId)).toBe("viewed");

  // Un segundo fallo igual se vuelve a anunciar y enfocar.
  const first = await alert.elementHandle();
  await move.click();
  await expect.poll(() => first!.evaluate((node) => node.isConnected)).toBe(false);
  await expect(alert).toBeFocused();
  await expect(select).toHaveValue("interview");

  // Vuelve la red: mueve a la etapa elegida (sin volver a elegir) y el aviso se ve aunque la tarjeta se vaya con el formulario.
  await restore();
  await move.click();
  await expect(card).toBeHidden();
  await expect(page.getByText(UPDATED).filter({ visible: true })).toBeVisible();
  await expect.poll(() => statusOf(applicationId), { timeout: 15_000 }).toBe("interview");
});

test("mover: si el servidor mueve y se pierde la respuesta, reintentar actualiza la lista y avisa", async ({ page, consoleErrors }) => {
  test.slow();
  const { applicationId, select, move, card, alert } = await openBoard(page);
  await select.selectOption("interview");

  const restore = await loseResponses(page, consoleErrors);
  await move.click();
  await expect(alert).toBeVisible();
  // El servidor sí la movió; la tarjeta sigue ahí porque la respuesta con la lista nueva se perdió.
  await expect.poll(() => statusOf(applicationId), { timeout: 15_000 }).toBe("interview");
  await expect(card).toBeVisible();
  await restore();

  // Reintentar: la base lo rechaza (ya está en esa etapa). Se actualiza la lista y se dice lo que pasó, no «no se guardó».
  const retry = page.waitForResponse((response) => response.request().method() === "POST" && Boolean(response.request().headers()["next-action"]));
  await move.click();
  const body = await (await retry).text();
  // La respuesta trae también la página actualizada: se mira el resultado de la acción, no cualquier texto.
  expect(body).toMatch(/"formError":"stage_changed"/);
  expect(body).not.toMatch(/"formError":"unknown"/);
  await expect(card).toBeHidden();
  await expect(page.locator("h2", { hasText: CHANGED })).toBeVisible();
});
