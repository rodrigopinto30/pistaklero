import { admin, emailOf, expect, expectNoA11yViolations, expectToast, MAILPIT_URL, onboardAsCompany, publishJobFor, signIn, signInAsReadyCandidate, test, uniqueEmail } from "./support/fixtures";

async function lastEmailText(email: string) {
  let text = "";
  await expect
    .poll(async () => {
      const search = await (await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
      const id = search.messages?.[0]?.ID;
      if (!id) return "";
      text = (await (await fetch(`${MAILPIT_URL}/api/v1/message/${id}`)).json()).Text ?? "";
      return text;
    }, { timeout: 15_000 })
    .toContain("finalizó la búsqueda");
  return text;
}

test("finalizar la búsqueda cierra las postulaciones y le avisa a cada persona", async ({ browser }) => {
  const companyName = `Final ${Date.now()}`;
  const domain = `final-${Date.now()}${Math.random().toString(36).slice(2, 6)}.com`;
  const recruiter = await (await browser.newContext()).newPage();
  await signIn(recruiter, uniqueEmail("rrhh", domain));
  await onboardAsCompany(recruiter, companyName, domain);
  const title = `Soporte ${Date.now().toString(36)}`;
  const job = await publishJobFor(companyName, title);

  const candidate = await (await browser.newContext()).newPage();
  const candidateId = await signInAsReadyCandidate(candidate, "Fede Final");
  await candidate.goto(`/es/empleos/${job.slug}`);
  // Antes de postularse ve cómo sigue el proceso; sin historial, la empresa no promete tiempos.
  const process = candidate.getByRole("region", { name: "Cómo sigue" });
  await expect(process.getByRole("listitem")).toHaveCount(4);
  await expect(process).toContainText("ves cuándo lo abre");
  await expect(process).toContainText("Todavía no tenemos historial de esta empresa");
  await expect(process).not.toContainText("30 días");
  // Con historial, cuánto suele tardar en responder.
  const { data: company } = await admin.from("companies").select("id").eq("name", companyName).single();
  await admin.from("company_response_stats").upsert({ company_id: company!.id, window_applications: 10, median_first_response_hours: 60, responded_within_14d_pct: 0.9, badge: "medium" });
  await candidate.reload();
  await expect(process).toContainText("Según su historial, esta empresa suele responder en ~3 días");
  await candidate.getByRole("button", { name: "Postularme rápidamente" }).click();
  await expect(candidate.getByRole("status").filter({ hasText: "Tu postulación fue enviada" })).toBeVisible();

  // Finalizar pide cómo terminó (sin elegir no avanza) y es distinto de pausar.
  await recruiter.goto(`/es/panel/ofertas/${job.id}`);
  await expect(recruiter.getByRole("button", { name: "Pausar oferta" })).toBeVisible();
  await recruiter.getByRole("button", { name: "Finalizar búsqueda" }).click();
  const dialog = recruiter.getByRole("dialog", { name: `¿Finalizar la búsqueda de «${title}»?` });
  await expect(dialog).toBeVisible();
  await expectNoA11yViolations(recruiter);
  await dialog.getByRole("button", { name: "Finalizar búsqueda" }).click();
  await expect(dialog.getByRole("radio").first()).toBeFocused();
  await dialog.getByLabel("Cubrimos el puesto").check();
  await dialog.getByRole("button", { name: "Finalizar búsqueda" }).click();
  await expectToast(recruiter, "Finalizaste la búsqueda");
  await expect(recruiter.getByText("Búsqueda finalizada", { exact: true }).filter({ visible: true }).first()).toBeVisible();
  // Ya no se puede pausar, volver a publicar ni finalizar otra vez.
  await expect(recruiter.getByRole("button", { name: /Pausar oferta|Volver a publicar|Finalizar búsqueda/ })).toHaveCount(0);

  // La persona lo ve enseguida, con la oferta y cómo terminó (sin esperar 30 días).
  await candidate.goto("/es/mis-postulaciones");
  const item = candidate.getByRole("listitem").filter({ hasText: title });
  await expect(item.getByRole("link", { name: title })).toBeVisible();
  await expect(item.getByText("Búsqueda finalizada", { exact: true }).first()).toBeVisible();
  await expect(item.getByText("La empresa cubrió el puesto.")).toBeVisible();
  await expectNoA11yViolations(candidate);
  expect(await lastEmailText(await emailOf(candidateId))).toContain("La empresa cubrió el puesto.");

  // La oferta lo dice a quien entre.
  await item.getByRole("link", { name: title }).click();
  await expect(candidate.getByText("La búsqueda finalizó: esta oferta ya no recibe postulaciones.")).toBeVisible();
});
