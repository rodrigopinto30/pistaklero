import { admin, emailOf, expect, expectNoA11yViolations, expectToast, onboardAsCompany, publishJobFor, signIn, signInAsReadyCandidate, test, uniqueEmail } from "./support/fixtures";

// Con la bandera de emails de etapa apagada no se guarda ningún email de cierre: la persona lo ve en Mis postulaciones y en la campana.
async function stageEmailCount(email: string) {
  const { count } = await admin.from("email_outbox").select("id", { count: "exact", head: true }).eq("to_email", email).eq("template", "application_status");
  return count ?? 0;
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
  await candidate.getByRole("button", { name: "Postulación rápida" }).click();
  await candidate.getByRole("dialog", { name: "Postularme" }).getByRole("button", { name: "Enviar postulación" }).click();
  await expect(candidate.getByRole("status").filter({ hasText: "Tu postulación fue enviada" })).toBeVisible();

  // Finalizar pide cómo terminó (sin elegir no avanza) y es distinto de pausar.
  await recruiter.goto(`/es/panel/ofertas/${job.id}`);
  // Las acciones de la oferta van en el menú ⋮ del encabezado.
  const options = recruiter.getByRole("button", { name: `Opciones de «${title}»` });
  const menu = recruiter.getByRole("menu", { name: `Opciones de «${title}»` });
  await options.click();
  await expect(menu.getByRole("menuitem")).toHaveText(["Pausar", "Finalizar búsqueda", "Duplicar", "Eliminar"]);
  await expectNoA11yViolations(recruiter);
  await menu.getByRole("menuitem", { name: "Finalizar búsqueda" }).click();
  const dialog = recruiter.getByRole("alertdialog", { name: `¿Finalizar la búsqueda de «${title}»?` });
  await expect(dialog).toBeVisible();
  await expectNoA11yViolations(recruiter);
  await dialog.getByRole("button", { name: "Finalizar búsqueda" }).click();
  await expect(dialog.getByRole("radio").first()).toBeFocused();
  // Cancelar la búsqueda explica que el mensaje lo ve cada persona en su postulación (sin promesa de email).
  await dialog.getByLabel("Cancelamos la búsqueda").check();
  await expect(dialog.getByText("Lo ve en su postulación cada persona que seguía en proceso.")).toBeVisible();
  await dialog.getByLabel("Cubrimos el puesto").check();
  // Había una persona en proceso: pide qué se priorizó (sin elegir no avanza) y arma un único mensaje.
  await expect(dialog.getByText("Hay 1 persona en proceso: le mandamos este mensaje.")).toBeVisible();
  const prioritized = dialog.getByRole("group", { name: "¿Qué priorizaron para este puesto?" });
  // La oferta no tiene requisitos cargados: aparecen los habituales de su área.
  await expect(prioritized.getByRole("group", { name: "Habituales en Tecnología y desarrollo" })).toBeVisible();
  await dialog.getByRole("button", { name: "Finalizar búsqueda" }).click();
  await expect(prioritized.getByRole("checkbox").first()).toBeFocused();
  await prioritized.getByLabel("JavaScript").check();
  await prioritized.getByLabel("Años de experiencia").check();
  const message = dialog.getByLabel("Mensaje para quienes seguían en proceso");
  await expect(message).toHaveValue(/Te contamos que ya cubrimos el puesto\.\n\nPara este puesto priorizamos experiencia con JavaScript\. Además, buscábamos más años de experiencia en roles similares\./);
  await expectNoA11yViolations(recruiter);
  await dialog.getByRole("button", { name: "Finalizar búsqueda" }).click();
  await expectToast(recruiter, "Finalizaste la búsqueda");
  await expect(recruiter.getByText("Búsqueda finalizada", { exact: true }).filter({ visible: true }).first()).toBeVisible();
  // Ya no se puede pausar, volver a publicar ni finalizar otra vez (sí duplicar o eliminar).
  await options.click();
  await expect(menu.getByRole("menuitem")).toHaveText(["Duplicar", "Eliminar"]);
  await recruiter.keyboard.press("Escape");

  // La persona lo ve enseguida, con la oferta y cómo terminó (sin esperar 30 días).
  await candidate.goto("/es/mis-postulaciones");
  const item = candidate.getByRole("listitem").filter({ hasText: title });
  await expect(item.getByRole("link", { name: title })).toBeVisible();
  await expect(item.getByText("Búsqueda finalizada", { exact: true }).first()).toBeVisible();
  await expect(item.getByText("La empresa cubrió el puesto.")).toBeVisible();
  await expect(item.getByRole("list", { name: "Lo que priorizaron" }).getByRole("listitem")).toHaveText(["JavaScript", "Años de experiencia"]);
  await expect(item.getByText(/Para este puesto priorizamos experiencia con JavaScript/)).toBeVisible();
  await expectNoA11yViolations(candidate);
  expect(await stageEmailCount(await emailOf(candidateId))).toBe(0);
  const { data: bell } = await admin.from("notifications").select("data").eq("user_id", candidateId).eq("kind", "application_status");
  expect((bell ?? []).map((row) => (row.data as { status?: string }).status)).toContain("job_closed");

  // La oferta lo dice a quien entre.
  await item.getByRole("link", { name: title }).click();
  await expect(candidate.getByText("La búsqueda finalizó: esta oferta ya no recibe postulaciones.")).toBeVisible();
});
