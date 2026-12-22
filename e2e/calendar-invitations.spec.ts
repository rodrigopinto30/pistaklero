import { readFileSync } from "node:fs";
import type { Browser, Page } from "@playwright/test";
import { admin, expect, expectNoA11yViolations, expectToast, onboardAsCompany, publishJobFor, seedCandidate, signIn, test, uniqueEmail, userIdOf } from "./support/fixtures";

// Reuniones con invitación (calendario, fase 2): desde Postulantes, la empresa agenda una reunión con quien se postuló;
// la persona la ve en su calendario, la acepta o la rechaza, y la empresa se entera. Si la empresa la cambia o la borra,
// o la postulación se cierra, la persona lo ve. Lo privado (notas de la empresa, enlace antes de aceptar) no se filtra.
// Como el calendario sigue oculto (CALENDAR_ENABLED en src/lib/calendar/enabled.ts), los tests de uso corren cuando se
// prenda; mientras esté oculto corre uno que comprueba que no se ve el botón.
const enabled = /CALENDAR_ENABLED = true/.test(readFileSync("src/lib/calendar/enabled.ts", "utf8"));
const whenOn = enabled ? test : test.skip;
const whenOff = enabled ? test.skip : test;

const MEET = "https://meet.example.com/abc-def";
const SECRET = "Nota interna secreta";

type Viewport = { width: number; height: number };

/** Una empresa con una oferta, una candidata (Ana Pérez) que se postuló, y una sesión abierta para cada una. */
async function setup(browser: Browser, viewport?: Viewport) {
  const run = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const companyName = `Reuniones ${run}`;
  const domain = `reuniones-${run}.com`;
  const recruiter = await (await browser.newContext({ viewport })).newPage();
  await signIn(recruiter, uniqueEmail("rrhh", domain));
  await onboardAsCompany(recruiter, companyName, domain);
  const recruiterId = await userIdOf(recruiter);
  const job = await publishJobFor(companyName, `Soporte ${run}`);

  const candidateEmail = uniqueEmail("ana");
  const candidateId = await seedCandidate(candidateEmail, "Ana Pérez");
  await admin.from("applications").insert({ job_id: job.id, candidate_id: candidateId });
  // Ya vista: así no cambia de pestaña mientras la empresa la mira.
  await admin.from("applications").update({ status: "viewed" }).eq("job_id", job.id).eq("candidate_id", candidateId);
  const { data: application } = await admin.from("applications").select("id").eq("job_id", job.id).eq("candidate_id", candidateId).single();

  const candidate = await (await browser.newContext({ viewport })).newPage();
  await signIn(candidate, candidateEmail);
  return { run, companyName, recruiter, recruiterId, candidate, candidateId, job, applicationId: application!.id, applicantsUrl: `/es/panel/ofertas/${job.id}/postulantes?estado=viewed` };
}

/** Una reunión ya agendada (como si la empresa la hubiera creado desde Postulantes), para los tests que no prueban agendar. */
async function seedMeeting(ctx: Awaited<ReturnType<typeof setup>>, title: string, { status = "pending" as "pending" | "accepted" } = {}) {
  // Mañana al mediodía (hora de esta máquina): una hora que no cruza la medianoche, para que figure en un solo día.
  const start = new Date();
  start.setDate(start.getDate() + 1);
  start.setHours(12, 0, 0, 0);
  const { data: event, error } = await admin
    .from("calendar_events")
    .insert({ owner_id: ctx.recruiterId, kind: "meeting", title, description: SECRET, meeting_url: MEET, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 3_600_000).toISOString() })
    .select("id")
    .single();
  if (error) throw error;
  const { error: inviteError } = await admin.from("meeting_invitations").insert({
    event_id: event!.id,
    organizer_id: ctx.recruiterId,
    invitee_id: ctx.candidateId,
    application_id: ctx.applicationId,
    status,
    message: "Te esperamos.",
    organizer_name: "Rita Reclutadora",
    company_name: ctx.companyName,
    invitee_name: "Ana Pérez",
  });
  if (inviteError) throw inviteError;
}

const card = (page: Page) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { level: 2, name: "Ana Pérez" }) });
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

whenOn("la empresa agenda, la persona acepta, la empresa cambia el horario y después borra la reunión", async ({ browser }) => {
  test.setTimeout(240_000);
  const { run, companyName, recruiter, candidate, applicantsUrl } = await setup(browser);
  const title = `Reunión: Soporte ${run}`;

  // La empresa agenda desde la tarjeta de la persona.
  await recruiter.goto(applicantsUrl);
  await card(recruiter).getByRole("button", { name: "Agendar reunión con Ana Pérez" }).click();
  const dialog = recruiter.getByRole("dialog", { name: "Agendar reunión con Ana Pérez" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Título")).toHaveValue(title);
  await expectNoA11yViolations(recruiter);
  await dialog.getByLabel(/Enlace de la videollamada/).fill(MEET);
  await dialog.getByLabel("Mensaje para Ana Pérez").fill("Hola Ana, te esperamos.");
  await dialog.getByLabel("Notas privadas").fill(SECRET);
  await dialog.getByRole("button", { name: "Enviar invitación" }).click();
  await expectToast(recruiter, "Invitación enviada a Ana Pérez.");
  await expect(dialog).toBeHidden();
  await expect(card(recruiter)).toContainText("Pendiente de respuesta");

  // La persona recibe el aviso y ve la invitación pendiente, sin el enlace ni las notas de la empresa.
  await candidate.goto("/es/notificaciones");
  await expect(candidate.getByText(new RegExp(`${companyName} te invitó a una reunión`))).toBeVisible({ timeout: 20_000 });
  await candidate.goto("/es/calendario?vista=agenda");
  const pending = candidate.getByRole("region", { name: "Tenés una invitación pendiente" });
  await expect(pending).toBeVisible({ timeout: 20_000 });
  await expect(pending).toContainText(`Te invita Rita Reclutadora · ${companyName}`);
  await expect(pending).toContainText("Hola Ana, te esperamos.");
  await expect(candidate.getByText(MEET)).toHaveCount(0);
  await expect(candidate.getByText(SECRET)).toHaveCount(0);
  // En la agenda se ve distinta (punteada) y dice que está pendiente, no solo con el estilo.
  await expect(candidate.getByRole("button", { name: new RegExp(`Invitación pendiente.*${title}|${title}.*Invitación pendiente`) })).toBeVisible();
  await expectNoA11yViolations(candidate);

  // Acepta: sale de pendientes, y el detalle muestra el enlace.
  await pending.getByRole("button", { name: /^Aceptar/ }).click();
  await expectToast(candidate, "Aceptaste la invitación.");
  await expect(pending).toHaveCount(0);
  await candidate.getByRole("button", { name: new RegExp(title) }).click();
  const detail = candidate.getByRole("dialog", { name: title });
  await expect(detail).toContainText("Aceptaste esta invitación");
  await expect(detail.getByRole("link", { name: /Unirse a la reunión/ })).toHaveAttribute("href", MEET);
  await expect(detail.getByText(SECRET)).toHaveCount(0);
  await expect(detail.getByRole("button", { name: /Editar|Eliminar/ })).toHaveCount(0);
  await expectNoA11yViolations(candidate);
  await candidate.keyboard.press("Escape");

  // La empresa ve que aceptó, en la tarjeta y en sus avisos.
  await recruiter.goto(applicantsUrl);
  await expect(card(recruiter)).toContainText("Aceptó");
  await recruiter.goto("/es/notificaciones");
  await expect(recruiter.getByText("Ana Pérez aceptó la reunión")).toBeVisible();

  // La empresa cambia la hora: vuelve a pedirle una respuesta.
  await recruiter.goto("/es/calendario?vista=agenda");
  await recruiter.getByRole("button", { name: new RegExp(title) }).click();
  const own = recruiter.getByRole("dialog", { name: title });
  await expect(own).toContainText("Ana Pérez · Aceptó");
  await own.getByRole("button", { name: "Editar" }).click();
  const form = recruiter.getByRole("dialog", { name: "Editar evento" });
  await expect(form).toContainText("Si cambiás el título, la fecha, la hora, el lugar o el enlace, se le vuelve a pedir una respuesta a Ana Pérez.");
  // Una reunión con invitada siempre es una reunión con hora: sin tipo ni «todo el día».
  await expect(form.getByLabel("Tipo")).toBeHidden();
  await form.getByLabel("Hora de inicio").fill("11:30");
  await form.getByRole("button", { name: "Guardar" }).click();
  await expectToast(recruiter, "Evento guardado.");

  await candidate.goto("/es/notificaciones");
  await expect(candidate.getByText(new RegExp(`${companyName} cambió la reunión`))).toBeVisible();
  await candidate.goto("/es/calendario?vista=agenda");
  await expect(pending).toBeVisible({ timeout: 20_000 });
  await expect(candidate.getByText(MEET)).toHaveCount(0);
  await pending.getByRole("button", { name: /^Aceptar/ }).click();
  await expect(pending).toHaveCount(0);

  // La empresa borra la reunión: se le avisa a la persona y desaparece de su agenda.
  await recruiter.goto("/es/calendario?vista=agenda");
  await recruiter.getByRole("button", { name: new RegExp(title) }).click();
  await own.getByRole("button", { name: "Eliminar" }).click();
  await expect(own).toContainText("Le avisamos a Ana Pérez que se cancela");
  await own.getByRole("button", { name: "Sí, eliminar" }).click();
  await expectToast(recruiter, "Evento eliminado.");
  await candidate.goto("/es/notificaciones");
  await expect(candidate.getByText(new RegExp(`${companyName} canceló la reunión`))).toBeVisible();
  await candidate.goto("/es/calendario?vista=agenda");
  await expect(candidate.getByRole("heading", { level: 1, name: /Calendario/ })).toBeVisible();
  await expect(candidate.getByRole("button", { name: new RegExp(title) })).toHaveCount(0);
});

whenOn("en el celular la persona rechaza la invitación y la empresa ve que rechazó (sin desbordes)", async ({ browser }) => {
  test.setTimeout(180_000);
  const viewport = { width: 390, height: 844 };
  const ctx = await setup(browser, viewport);
  const title = `Entrevista ${ctx.run}`;
  await seedMeeting(ctx, title);
  const { candidate, recruiter } = ctx;

  await candidate.goto("/es/calendario?vista=agenda");
  const pending = candidate.getByRole("region", { name: "Tenés una invitación pendiente" });
  await expect(pending).toBeVisible({ timeout: 20_000 });
  expect(await noHorizontalScroll(candidate)).toBe(true);
  await expectNoA11yViolations(candidate);

  // El detalle también entra en el celular, con los botones a la vista.
  await candidate.getByRole("button", { name: new RegExp(`^${title}`) }).click();
  const detail = candidate.getByRole("dialog", { name: title });
  await expect(detail.getByRole("button", { name: "Aceptar" })).toBeVisible();
  await expect(detail.getByText("El enlace de la videollamada se muestra cuando aceptás la invitación.")).toBeVisible();
  expect(await noHorizontalScroll(candidate)).toBe(true);
  await expectNoA11yViolations(candidate);
  await detail.getByRole("button", { name: "Rechazar" }).click();
  await expectToast(candidate, "Rechazaste la invitación.");
  await expect(candidate.getByRole("button", { name: new RegExp(`^${title}`) })).toHaveCount(0);
  await expect(pending).toHaveCount(0);

  // La empresa lo ve; su diálogo de agendar también entra en el celular.
  await recruiter.goto(ctx.applicantsUrl);
  await expect(card(recruiter)).toContainText("Rechazó");
  await card(recruiter).getByRole("button", { name: "Agendar reunión con Ana Pérez" }).click();
  const dialog = recruiter.getByRole("dialog", { name: "Agendar reunión con Ana Pérez" });
  await expect(dialog.getByRole("button", { name: "Enviar invitación" })).toBeVisible();
  expect(await noHorizontalScroll(recruiter)).toBe(true);
  await expectNoA11yViolations(recruiter);
  const box = await dialog.boundingBox();
  expect(box!.width).toBeLessThanOrEqual(viewport.width);
});

whenOn("al descartar la postulación se cancelan las reuniones y ya no se puede agendar", async ({ browser }) => {
  test.setTimeout(180_000);
  const ctx = await setup(browser);
  const title = `Charla ${ctx.run}`;
  await seedMeeting(ctx, title, { status: "accepted" });

  await ctx.candidate.goto("/es/calendario?vista=agenda");
  await expect(ctx.candidate.getByRole("button", { name: new RegExp(`^${title}`) })).toBeVisible({ timeout: 20_000 });

  await admin.from("applications").update({ status: "rejected", rejection_message: "Gracias por postularte." }).eq("id", ctx.applicationId);

  await ctx.candidate.goto("/es/calendario?vista=agenda");
  await expect(ctx.candidate.getByRole("heading", { level: 1, name: /Calendario/ })).toBeVisible();
  await expect(ctx.candidate.getByRole("button", { name: new RegExp(`^${title}`) })).toHaveCount(0);
  // La cancelación es silenciosa: la persona ya recibió el aviso de su postulación.
  const { data: notices } = await admin.from("notifications").select("kind").eq("user_id", ctx.candidateId).in("kind", ["meeting_cancelled", "meeting_changed"]);
  expect(notices).toEqual([]);

  // En «Descartadas» ya no hay botón para agendar ni reunión a la vista.
  await ctx.recruiter.goto(`/es/panel/ofertas/${ctx.job.id}/postulantes?estado=closed`);
  await expect(card(ctx.recruiter)).toBeVisible();
  await expect(card(ctx.recruiter).getByRole("button", { name: /Agendar reunión/ })).toHaveCount(0);
  await expect(card(ctx.recruiter)).not.toContainText("Reunión:");
});

whenOn("si la persona bloqueó a la empresa, agendar da un error genérico y no crea nada", async ({ browser }) => {
  test.setTimeout(180_000);
  const ctx = await setup(browser);
  await admin.from("user_blocks").insert({ blocker_id: ctx.candidateId, blocked_id: ctx.recruiterId });

  await ctx.recruiter.goto(ctx.applicantsUrl);
  await card(ctx.recruiter).getByRole("button", { name: "Agendar reunión con Ana Pérez" }).click();
  const dialog = ctx.recruiter.getByRole("dialog", { name: "Agendar reunión con Ana Pérez" });
  await dialog.getByRole("button", { name: "Enviar invitación" }).click();
  // No dice quién bloqueó a quién.
  await expect(dialog.getByRole("alert")).toHaveText("No pudimos agendar la reunión con esta persona.");
  await expect(dialog).toBeVisible();
  const { count } = await admin.from("meeting_invitations").select("id", { count: "exact", head: true }).eq("invitee_id", ctx.candidateId);
  expect(count).toBe(0);
});

whenOff("con el calendario oculto no hay botón para agendar reuniones", async ({ browser }) => {
  test.setTimeout(120_000);
  const ctx = await setup(browser);
  await ctx.recruiter.goto(ctx.applicantsUrl);
  await expect(card(ctx.recruiter)).toBeVisible();
  await expect(card(ctx.recruiter).getByRole("button", { name: /Agendar reunión/ })).toHaveCount(0);
});
