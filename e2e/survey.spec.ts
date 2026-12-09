import type { Locator, Page } from "@playwright/test";
import {
  admin,
  expect,
  expectNoA11yViolations,
  expectToast,
  onboardAsCandidate,
  onboardAsCompany,
  seedCandidate,
  signIn,
  test,
  uniqueEmail,
  userIdOf,
} from "./support/fixtures";

const TITLE = "¿Qué esperás de una empresa?";

/** Mueve una manija con el teclado (como lo haría alguien sin mouse). */
async function move(handle: Locator, key: "ArrowLeft" | "ArrowRight", times: number) {
  await handle.focus();
  for (let i = 0; i < times; i++) await handle.press(key);
}

async function answerAll(page: Page) {
  const dialog = page.getByRole("dialog", { name: TITLE });
  // Experiencia: Trainee 0 a 1 año; Junior 1 a 3 años.
  const trainee = dialog.getByRole("group", { name: /puesto Trainee/ });
  await move(trainee.getByRole("slider", { name: "Hasta" }), "ArrowLeft", 4);
  await expect(trainee.getByText("Entre 0 y 1 año")).toBeVisible();
  const junior = dialog.getByRole("group", { name: /puesto Junior/ });
  await move(junior.getByRole("slider", { name: "Desde" }), "ArrowRight", 1);
  await move(junior.getByRole("slider", { name: "Hasta" }), "ArrowLeft", 2);
  await expect(junior.getByText("Entre 1 y 3 años")).toBeVisible();
  await dialog.getByRole("button", { name: "Siguiente" }).click();

  // Las ofertas: hasta 3 en lo que más pesa (la cuarta queda deshabilitada).
  const priorities = dialog.getByRole("group", { name: /qué es lo que más pesa/ });
  await priorities.getByLabel("El salario").check();
  await priorities.getByLabel("Las tecnologías").check();
  await priorities.getByLabel("Las tareas del día a día").check();
  await expect(priorities.getByLabel("El horario")).toBeDisabled();
  await dialog.getByRole("group", { name: /transparente/ }).getByLabel("El rango salarial publicado").check();
  await dialog.getByRole("group", { name: /dudar o descartar/ }).getByLabel("No dice el salario").check();
  await dialog.getByRole("button", { name: "Siguiente" }).click();

  // El proceso.
  await dialog.getByRole("group", { name: /acompañamiento/ }).getByLabel("Una persona de referencia (mentor)").check();
  await dialog.getByRole("group", { name: /prueba técnica/ }).getByLabel("Hasta 2 horas").check();
  await dialog.getByRole("group", { name: /esperás una respuesta/ }).getByLabel("De 1 a 2 semanas").check();
}

test("al terminar el alta aparece el cuestionario; se responde por secciones y queda en el perfil", async ({ page }) => {
  await signIn(page, uniqueEmail("encuesta"));
  await onboardAsCandidate(page, "Eva Encuesta", { survey: true });
  const userId = await userIdOf(page);

  const dialog = page.getByRole("dialog", { name: TITLE });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/Las respuestas son anónimas/)).toBeVisible();
  await expectNoA11yViolations(page);

  // Sin responder no avanza: marca lo que falta.
  await dialog.getByRole("button", { name: "Siguiente" }).click();
  await expect(dialog.getByText("Marcá un rango moviendo las manijas.")).toHaveCount(2);

  await answerAll(page);
  await expectNoA11yViolations(page);
  await dialog.getByRole("button", { name: "Enviar" }).click();
  await expectToast(page, "¡Gracias! Tus respuestas ya suman.");
  await expect(dialog).toBeHidden();

  const { data } = await admin.from("candidate_surveys").select("*").eq("user_id", userId).single();
  expect(data).toMatchObject({ trainee_min: 0, trainee_max: 1, junior_min: 1, junior_max: 3, priorities: ["salary", "tech_stack", "daily_tasks"], response_time: "w1_2" });

  // En el perfil se puede cambiar (y ya no aparece solo).
  await page.reload();
  const section = page.getByRole("region", { name: "Qué esperás de una empresa" });
  await expect(section.getByText("Ya respondiste.", { exact: false })).toBeVisible();
  await expect(dialog).toBeHidden();
  await section.getByRole("button", { name: "Editar respuestas" }).click();
  await expect(dialog.getByRole("group", { name: /puesto Junior/ }).getByText("Entre 1 y 3 años")).toBeVisible();
  // Respondido, no hay "Más tarde".
  await expect(dialog.getByRole("button", { name: "Completar más tarde" })).toHaveCount(0);
});

test("'Completar más tarde' lo pospone 2 días y cerrarlo lo apaga", async ({ page }) => {
  await signIn(page, uniqueEmail("encuesta-despues"));
  await onboardAsCandidate(page, "Leo Después", { survey: true });
  const userId = await userIdOf(page);
  const dialog = page.getByRole("dialog", { name: TITLE });

  await dialog.getByRole("button", { name: "Completar más tarde" }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await admin.from("survey_prompts").select("snoozes").eq("user_id", userId).single()).data?.snoozes).toBe(1);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Mi perfil" })).toBeVisible();
  await expect(dialog).toBeHidden();

  // Pasaron los 2 días: vuelve. Con Escape se cierra y no aparece más.
  await admin.from("survey_prompts").update({ show_after: new Date(Date.now() - 60_000).toISOString() }).eq("user_id", userId);
  await page.goto("/es");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await admin.from("survey_prompts").select("dismissed_at").eq("user_id", userId).single()).data?.dismissed_at).not.toBeNull();
  await page.reload();
  await expect(page.getByRole("main")).toBeVisible();
  await expect(dialog).toBeHidden();

  // Sigue disponible en el perfil.
  await page.goto("/es/perfil");
  await page.getByRole("region", { name: "Qué esperás de una empresa" }).getByRole("button", { name: "Completar cuestionario" }).click();
  await expect(dialog).toBeVisible();
});

test("a quien ya tenía cuenta le llega una notificación que lo abre", async ({ page }) => {
  const email = uniqueEmail("encuesta-vieja");
  const userId = await seedCandidate(email, "Vera Antigua");
  // Lo mismo que hace la migración con quienes ya estaban.
  await admin.from("notifications").insert({ user_id: userId, kind: "survey_pending", data: { audience: "candidate" }, group_key: "survey_pending" });
  await signIn(page, email, "/es/notificaciones");
  // Al verla queda leída (esperamos a que termine antes de seguir).
  await expect.poll(async () => (await admin.from("notifications").select("read_at").eq("user_id", userId).eq("kind", "survey_pending").single()).data?.read_at).not.toBeNull();

  await page.getByRole("link", { name: /Contanos qué esperás de una empresa/ }).click();
  await page.waitForURL(/\/es\/perfil/);
  const dialog = page.getByRole("dialog", { name: TITLE });
  await expect(dialog).toBeVisible();
  // Una sola vez (no se abre también el automático) y sin el parámetro en la dirección (recargar no lo reabre).
  await expect(dialog).toHaveCount(1);
  await expect.poll(() => page.url()).not.toContain("cuestionario");
  await answerAll(page);
  await dialog.getByRole("button", { name: "Enviar" }).click();
  await expectToast(page, "¡Gracias! Tus respuestas ya suman.");
  await expect.poll(async () => (await admin.from("candidate_surveys").select("user_id").eq("user_id", userId)).data?.length).toBe(1);
});

test("al armar una oferta, la empresa ve qué esperan quienes buscan trabajo (solo totales)", async ({ page }) => {
  const run = Date.now().toString(36);
  // 20 respuestas como mínimo para que haya totales.
  for (let i = 0; i < 20; i++) {
    const id = await seedCandidate(uniqueEmail(`masa${i}`));
    await admin.from("candidate_surveys").insert({
      user_id: id,
      trainee_min: 0,
      trainee_max: 1,
      junior_min: 1,
      junior_max: 2,
      priorities: ["salary", "daily_tasks"],
      transparency: ["salary_range", "daily_tasks"],
      red_flags: ["experience_mismatch"],
      support: "mentor",
      take_home: "up_to_2h",
      response_time: "w1_2",
    });
  }
  await signIn(page, uniqueEmail("rrhh", `totales-${run}.com`));
  await onboardAsCompany(page, `Totales ${run}`, `totales-${run}.com`);
  await page.goto("/es/panel/ofertas/nueva");

  // Al costado del formulario, a la vista mientras se completa la oferta.
  const insights = page.getByRole("complementary", { name: "Qué esperan quienes buscan trabajo" });
  await expect(insights).toBeVisible();
  await expect(insights.getByText(/considera que un puesto Junior pide/)).toBeVisible();
  await expect(insights.getByRole("heading", { name: "Lo que más pesa en una oferta" })).toBeVisible();
  await expect(insights.getByText(/Según \d+ respuestas anónimas/)).toBeVisible();
  await expectNoA11yViolations(page);
  // Si es más alta que la pantalla, se desplaza con una barra fina, distinta de la de la página.
  expect(await insights.evaluate((el) => getComputedStyle(el).scrollbarWidth)).toBe("thin");
  // Bajando hasta el salario, sigue a la vista.
  await page.getByRole("main").getByLabel(/^Mínimo/).scrollIntoViewIfNeeded();
  await expect(insights).toBeInViewport();
  // En celulares, plegado arriba del formulario.
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(insights).toBeHidden();
  const folded = page.locator("details").filter({ hasText: "Qué esperan quienes buscan trabajo" });
  await folded.getByText("Qué esperan quienes buscan trabajo").click();
  await expect(folded.getByRole("heading", { name: "Lo que más pesa en una oferta" })).toBeVisible();
  await expectNoA11yViolations(page);
});
