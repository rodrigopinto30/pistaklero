import { readFileSync } from "node:fs";
import type { Browser, Page } from "@playwright/test";
import { admin, emailOf, expect, expectNoA11yViolations, expectToast, onboardAsCompany, publishJobFor, seedCandidate, signIn, signInWithPassword, test, uniqueEmail, userIdOf } from "./support/fixtures";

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
async function seedMeeting(
  ctx: Awaited<ReturnType<typeof setup>>,
  title: string,
  { status = "pending" as "pending" | "accepted" | "declined" | "cancelled", meetingUrl = MEET as string | null, startedAgo = false } = {}
) {
  // Mañana al mediodía (hora de esta máquina): una hora que no cruza la medianoche, para que figure en un solo día.
  // Con startedAgo, una reunión que empezó hace media hora (y dura una hora).
  const start = new Date();
  if (startedAgo) start.setTime(Date.now() - 30 * 60_000);
  else {
    start.setDate(start.getDate() + 1);
    start.setHours(12, 0, 0, 0);
  }
  const { data: event, error } = await admin
    .from("calendar_events")
    .insert({ owner_id: ctx.recruiterId, kind: "meeting", title, description: SECRET, meeting_url: meetingUrl, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 3_600_000).toISOString() })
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

  // En la agenda de la empresa, la reunión dice que fue aceptada.
  await recruiter.goto("/es/calendario?vista=agenda");
  await expect(recruiter.getByRole("button", { name: new RegExp(title) }).getByText("Aceptada", { exact: true })).toBeVisible();
  // La empresa cambia la hora: vuelve a pedirle una respuesta.
  await recruiter.getByRole("button", { name: new RegExp(title) }).click();
  const own = recruiter.getByRole("dialog", { name: title });
  await expect(own).toContainText("Ana Pérez");
  await expect(own.getByText("Aceptada", { exact: true })).toBeVisible();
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
  await expect(detail.getByText("Si hay un enlace de videollamada, lo ves cuando aceptás la invitación.")).toBeVisible();
  expect(await noHorizontalScroll(candidate)).toBe(true);
  await expectNoA11yViolations(candidate);
  // Rechazar pide confirmar: «Volver» deja todo como estaba y devuelve el foco a «Rechazar».
  await detail.getByRole("button", { name: "Rechazar" }).click();
  await expect(detail.getByText("¿Rechazar esta reunión?")).toBeVisible();
  await expect(detail.getByRole("button", { name: "Volver" })).toBeFocused();
  // Ahí se puede dejarle un mensaje a la empresa (opcional): entra en el celular y «Volver» no lo borra.
  const reply = detail.getByLabel("Mensaje para la empresa");
  await expect(reply).toBeVisible();
  await expect(reply).toHaveValue("");
  await reply.fill("No llego ese día.\n¿Podemos hacerlo el jueves?");
  const replyBox = await reply.boundingBox();
  expect(replyBox!.x + replyBox!.width).toBeLessThanOrEqual(viewport.width);
  expect(await noHorizontalScroll(candidate)).toBe(true);
  await expectNoA11yViolations(candidate);
  // Un toque afuera no cierra el detalle de una invitación: borraría el mensaje sin avisar.
  await candidate.mouse.click(2, 2);
  await expect(detail).toBeVisible();
  await expect(reply).toHaveValue("No llego ese día.\n¿Podemos hacerlo el jueves?");
  await detail.getByRole("button", { name: "Volver" }).click();
  await expect(detail.getByRole("button", { name: "Rechazar" })).toBeFocused();
  await expect(detail.getByRole("button", { name: "Aceptar" })).toBeVisible();
  await detail.getByRole("button", { name: "Rechazar" }).click();
  await expect(reply).toHaveValue("No llego ese día.\n¿Podemos hacerlo el jueves?");
  await detail.getByRole("button", { name: "Sí, rechazar" }).click();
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

  // Lo que escribió le llega a la empresa: el aviso lo dice (sin copiar el texto), y la agenda y el detalle lo muestran.
  await recruiter.goto("/es/notificaciones");
  await expect(recruiter.getByText(`Ana Pérez rechazó la reunión «${title}» y te dejó un mensaje.`)).toBeVisible();
  await recruiter.goto("/es/calendario?vista=agenda");
  const row = recruiter.getByRole("button", { name: new RegExp(`^${title}`) });
  await expect(row.getByText("Rechazada", { exact: true })).toBeVisible();
  await expect(row).toContainText("«No llego ese día.");
  expect(await noHorizontalScroll(recruiter)).toBe(true);
  await expectNoA11yViolations(recruiter);
  await row.click();
  const own = recruiter.getByRole("dialog", { name: title });
  await expect(own.getByText("Mensaje de Ana Pérez")).toBeVisible();
  await expect(own).toContainText("¿Podemos hacerlo el jueves?");
  expect(await noHorizontalScroll(recruiter)).toBe(true);
});

whenOn("rechazar sin escribir ningún mensaje anda igual, y el aviso a la empresa no habla de uno", async ({ browser }) => {
  test.setTimeout(180_000);
  const ctx = await setup(browser);
  const title = `Sin mensaje ${ctx.run}`;
  await seedMeeting(ctx, title);
  const { candidate, recruiter } = ctx;

  // Desde la tarjeta de pendientes (no el detalle): la misma pregunta, con la caja de texto vacía y opcional.
  await candidate.goto("/es/calendario?vista=agenda");
  const pending = candidate.getByRole("region", { name: "Tenés una invitación pendiente" });
  await expect(pending).toBeVisible({ timeout: 20_000 });
  await pending.getByRole("button", { name: /^Rechazar/ }).click();
  await expect(pending.getByLabel("Mensaje para la empresa")).toBeVisible();
  await pending.getByRole("button", { name: /^Sí, rechazar/ }).click();
  await expectToast(candidate, "Rechazaste la invitación.");

  await recruiter.goto("/es/notificaciones");
  await expect(recruiter.getByText(`Ana Pérez rechazó la reunión «${title}».`)).toBeVisible();
  await recruiter.goto("/es/calendario?vista=agenda");
  const row = recruiter.getByRole("button", { name: new RegExp(`^${title}`) });
  await expect(row.getByText("Rechazada", { exact: true })).toBeVisible();
  await expect(row).not.toContainText("«");
  await row.click();
  await expect(recruiter.getByRole("dialog", { name: title }).getByText("Mensaje de Ana Pérez")).toHaveCount(0);
});

whenOn("una reunión sin enlace no promete uno una vez aceptada, y una que ya empezó no se puede responder", async ({ browser }) => {
  test.setTimeout(180_000);
  const ctx = await setup(browser);
  const { candidate } = ctx;
  const title = `Presencial ${ctx.run}`;
  await seedMeeting(ctx, title, { meetingUrl: null });

  await candidate.goto("/es/calendario?vista=agenda");
  await candidate.getByRole("button", { name: new RegExp(`^${title}`) }).click();
  const detail = candidate.getByRole("dialog", { name: title });
  await expect(detail.getByText("Si hay un enlace de videollamada, lo ves cuando aceptás la invitación.")).toBeVisible();
  await detail.getByRole("button", { name: "Aceptar" }).click();
  await expectToast(candidate, "Aceptaste la invitación.");
  // Recién cuando la página se refrescó (ya no hay pendientes) el chip trae el estado nuevo.
  await expect(candidate.getByRole("region", { name: /invitación pendiente/ })).toHaveCount(0);
  await candidate.getByRole("button", { name: new RegExp(`^${title}`) }).click();
  const accepted = candidate.getByRole("dialog", { name: title });
  await expect(accepted).toContainText("Aceptaste esta invitación");
  // Aceptada y sin enlace: no hay fila de «Enlace» ni promesa de uno.
  await expect(accepted.getByText("Enlace", { exact: true })).toHaveCount(0);
  await expect(accepted.getByText("Si hay un enlace")).toHaveCount(0);
  await candidate.keyboard.press("Escape");

  // Una reunión que ya empezó: no sube al bloque de pendientes y su detalle no ofrece botones que van a fallar.
  const started = `En curso ${ctx.run}`;
  await seedMeeting(ctx, started, { startedAgo: true });
  await candidate.goto("/es/calendario?vista=agenda");
  await expect(candidate.getByRole("heading", { level: 1, name: /Calendario/ })).toBeVisible();
  await expect(candidate.getByRole("region", { name: /invitación pendiente/ })).toHaveCount(0);
  await candidate.getByRole("button", { name: new RegExp(`^${started}`) }).click();
  const ongoing = candidate.getByRole("dialog", { name: started });
  await expect(ongoing.getByText("Esta reunión ya empezó, así que ya no se puede responder.")).toBeVisible();
  await expect(ongoing.getByRole("button", { name: "Aceptar" })).toHaveCount(0);
  await expect(ongoing.getByRole("button", { name: "Rechazar" })).toHaveCount(0);
});

whenOn("a 320 px el formulario de agendar muestra la fecha completa y rechaza lo que ya pasó", async ({ browser }) => {
  test.setTimeout(180_000);
  const ctx = await setup(browser, { width: 320, height: 640 });
  const { recruiter } = ctx;
  await recruiter.goto(ctx.applicantsUrl);
  await card(recruiter).getByRole("button", { name: "Agendar reunión con Ana Pérez" }).click();
  const dialog = recruiter.getByRole("dialog", { name: "Agendar reunión con Ana Pérez" });
  const date = dialog.getByLabel("Fecha");
  await expect(date).toBeVisible();
  // Las duraciones que se pueden elegir (la de siempre, 60 minutos, viene elegida).
  await expect(dialog.getByLabel("Duración").locator("option")).toHaveText(["10 minutos", "15 minutos", "30 minutos", "45 minutos", "60 minutos", "90 minutos", "120 minutos"]);
  await expect(dialog.getByLabel("Duración")).toHaveValue("60");
  // En una pantalla angosta la fecha y la hora se apilan: la fecha tiene lugar para escribirse entera.
  expect((await date.boundingBox())!.width).toBeGreaterThan(200);
  await expectNoA11yViolations(recruiter);

  // Hoy, con una hora que ya pasó: el error cae en la hora y lo explica.
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  await date.fill(today);
  await dialog.getByLabel("Hora de inicio").fill("00:01");
  await dialog.getByRole("button", { name: "Enviar invitación" }).click();
  await expect(dialog.getByText("Elegí un día y una hora que todavía no pasaron.")).toBeVisible();
  await expect(dialog.getByLabel("Hora de inicio")).toHaveAttribute("aria-invalid", "true");
});

whenOn("sin sesión, la dirección de la invitación lleva al ingreso y vuelve a la misma vista del calendario", async ({ browser }) => {
  test.setTimeout(180_000);
  const ctx = await setup(browser);
  const title = `Entrevista ${ctx.run}`;
  await seedMeeting(ctx, title);
  const password = "Frase-de-prueba-2026";
  await admin.auth.admin.updateUserById(ctx.candidateId, { password });

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto("/es/calendario?vista=agenda");
  await expect(visitor).toHaveURL(/\/es\/ingresar\?next=%2Fes%2Fcalendario%3Fvista%3Dagenda/);
  await signInWithPassword(visitor, await emailOf(ctx.candidateId), password);
  // Cae en la agenda (la vista de la dirección), no en el mes de siempre, y con la invitación a la vista.
  await expect(visitor).toHaveURL(/\/es\/calendario\?vista=agenda$/);
  await expect(visitor.getByRole("region", { name: "Tenés una invitación pendiente" })).toBeVisible({ timeout: 20_000 });
  await expect(visitor.getByRole("button", { name: new RegExp(`^${title}`) })).toBeVisible();
});

whenOn("la agenda de la empresa distingue cada reunión: pendiente, aceptada, rechazada o cancelada", async ({ browser }) => {
  test.setTimeout(180_000);
  const viewport = { width: 390, height: 844 };
  const ctx = await setup(browser, viewport);
  const { recruiter } = ctx;
  // Cada estado con su texto y su tono (los de las etapas de una postulación: ámbar espera, verde logrado, rojo rechazado, gris cerrado).
  const states = [
    { status: "pending", label: "Pendiente", tone: /text-warn/ },
    { status: "accepted", label: "Aceptada", tone: /text-primary/ },
    { status: "declined", label: "Rechazada", tone: /text-destructive/ },
    { status: "cancelled", label: "Cancelada", tone: /text-muted-foreground/ },
  ] as const;
  for (const { status } of states) await seedMeeting(ctx, `${status} ${ctx.run}`, { status });

  await recruiter.goto("/es/calendario?vista=agenda");
  for (const { status, label, tone } of states) {
    const title = `${status} ${ctx.run}`;
    const row = recruiter.getByRole("button", { name: new RegExp(`^${title}`) });
    const pill = row.getByText(label, { exact: true });
    await expect(pill, status).toBeVisible();
    await expect(pill, status).toHaveClass(tone);
    await expect(row.getByText("Ana Pérez"), status).toBeVisible();
    // Lo que no va a pasar (rechazada o cancelada) además lleva el título tachado.
    const struck = status === "declined" || status === "cancelled";
    await expect(row.getByText(title, { exact: true }), status).toHaveClass(struck ? /line-through/ : /^((?!line-through).)*$/);
  }
  expect(await noHorizontalScroll(recruiter)).toBe(true);
  await expectNoA11yViolations(recruiter);

  // Una reunión cancelada no tiene a nadie esperándola: editarla o borrarla no habla de «avisarle» a la persona.
  await recruiter.getByRole("button", { name: new RegExp(`^cancelled ${ctx.run}`) }).click();
  const detail = recruiter.getByRole("dialog", { name: `cancelled ${ctx.run}` });
  await detail.getByRole("button", { name: "Eliminar" }).click();
  await expect(detail.getByText("¿Eliminar este evento? No se puede deshacer.")).toBeVisible();
});

whenOn("entrar al calendario desde un aviso, enseguida, nunca deja la pantalla en «Cargando…»", async ({ browser }) => {
  test.setTimeout(240_000);
  const ctx = await setup(browser);
  await seedMeeting(ctx, `Entrevista ${ctx.run}`);
  const { candidate } = ctx;
  // Antes, la página del calendario llegaba justo cuando vencía el temporizador del esqueleto de secciones y a veces el
  // esqueleto quedaba colgado hasta recargar. Se repite el recorrido: aviso → calendario, con el clic apenas carga.
  for (let round = 0; round < 8; round++) {
    await admin.from("notifications").insert({ user_id: ctx.candidateId, kind: "meeting_invited", data: { company: ctx.companyName, job_title: `Soporte ${ctx.run} ${round}` } });
    await candidate.goto("/es/notificaciones");
    await candidate.getByRole("link", { name: /te invitó a una reunión/ }).first().click();
    await expect(candidate.getByRole("heading", { level: 1, name: /Calendario/ }), `vuelta ${round}`).toBeVisible({ timeout: 8_000 });
    await expect(candidate.getByRole("status").filter({ hasText: "Cargando…" }), `vuelta ${round}`).toHaveCount(0);
  }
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
