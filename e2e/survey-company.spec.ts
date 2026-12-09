import { readFileSync } from "node:fs";
import { admin, expect, expectNoA11yViolations, expectToast, onboardAsCompany, seedCandidate, signIn, test, uniqueEmail, userIdOf } from "./support/fixtures";

// El cuestionario de empresas está listo pero todavía no se muestra (COMPANY_SURVEY_ENABLED en
// src/lib/surveys/questions.ts). Estos tests corren cuando se prenda.
const enabled = /COMPANY_SURVEY_ENABLED = true/.test(readFileSync("src/lib/surveys/questions.ts", "utf8"));
test.skip(!enabled, "El cuestionario de empresas todavía no se muestra.");

const TITLE = "¿Cómo suman a quien está empezando?";

test("al terminar el alta de la empresa aparece su cuestionario y queda en la página de la empresa", async ({ page }) => {
  const run = Date.now().toString(36);
  await signIn(page, uniqueEmail("rrhh", `suman-${run}.com`));
  await onboardAsCompany(page, `Suman ${run}`, `suman-${run}.com`, "Rita Reclutadora", { survey: true });
  const userId = await userIdOf(page);

  const dialog = page.getByRole("dialog", { name: TITLE });
  await expect(dialog).toBeVisible();
  await expectNoA11yViolations(page);

  const trainee = dialog.getByRole("group", { name: /puesto Trainee/ });
  await trainee.getByRole("slider", { name: "Hasta" }).focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowLeft");
  const junior = dialog.getByRole("group", { name: /puesto Junior/ });
  await junior.getByRole("slider", { name: "Hasta" }).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowLeft");
  await dialog.getByRole("button", { name: "Siguiente" }).click();

  await dialog.getByRole("group", { name: /qué pesa más/ }).getByLabel("Proyectos propios").check();
  const support = dialog.getByRole("group", { name: /acompañamiento/ });
  await support.getByLabel("Revisiones del trabajo").check();
  // "Nada formal" va sola: elegirla quita las demás.
  await support.getByLabel("Nada formal por ahora").check();
  await expect(support.getByLabel("Revisiones del trabajo")).not.toBeChecked();
  await support.getByLabel("Una persona de referencia (mentor)").check();
  await expect(support.getByLabel("Nada formal por ahora")).not.toBeChecked();
  await dialog.getByRole("button", { name: "Siguiente" }).click();

  await dialog.getByRole("group", { name: /etapas/ }).getByLabel("Entrevista técnica").check();
  await dialog.getByRole("group", { name: /de la postulación a la propuesta/ }).getByLabel("De 1 a 2 semanas").check();
  await dialog.getByRole("group", { name: /qué le comunican/ }).getByLabel("Siempre le avisamos, con el motivo").check();
  await dialog.getByRole("group", { name: /Semi Senior/ }).getByLabel("De 1 a 2 años").check();
  await dialog.getByRole("button", { name: "Enviar" }).click();
  await expectToast(page, "¡Gracias! Tus respuestas ya suman.");

  const { data } = await admin.from("company_surveys").select("answered_by, support, junior_max").eq("answered_by", userId).single();
  expect(data).toMatchObject({ support: ["mentor"], junior_max: 2 });

  await page.goto("/es/panel/empresa");
  // Se responde una sola vez por empresa: la sección ya no aparece.
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("region", { name: "Cómo suman a quien está empezando" })).toHaveCount(0);
});

test("quienes buscan trabajo ven cómo contratan las empresas (solo totales)", async ({ page }) => {
  const run = Date.now().toString(36);
  for (let i = 0; i < 5; i++) {
    const { data: company } = await admin.from("companies").insert({ slug: `totales-${run}-${i}`, name: `Totales ${run} ${i}`, status: "active" }).select("id").single();
    await admin.from("company_surveys").insert({
      company_id: company!.id,
      trainee_min: 0,
      trainee_max: 1,
      junior_min: 1,
      junior_max: 2,
      valued: ["own_projects", "eagerness"],
      support: ["mentor"],
      stages: ["technical_interview"],
      time_to_offer: "w1_2",
      feedback: "always_reason",
      junior_to_ssr: "y1_2",
    });
  }
  const email = uniqueEmail("ve-totales");
  await seedCandidate(email);
  await signIn(page, email, "/es/mis-postulaciones");
  const insights = page.getByRole("region", { name: "Cómo contratan las empresas" });
  await expect(insights).toBeVisible();
  await expect(insights.getByRole("heading", { name: "Lo que más pesa al evaluar" })).toBeVisible();
  await expectNoA11yViolations(page);
});
