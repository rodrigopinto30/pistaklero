import type { Browser, Locator, Page } from "@playwright/test";
import { admin, expect, expectNoA11yViolations, onboardAsCompany, publishJobFor, seedCandidate, signIn, test, uniqueEmail, userIdOf } from "./support/fixtures";

/*
 * Acciones masivas sobre postulantes (plan 2026-12-29): elegir varias personas del tablero y moverlas de etapa, descartarlas con
 * la misma devolución o escribirles a todas. Cada persona se procesa por separado; los emails de cambio de etapa están apagados
 * (bandera en la base), así que se comprueba que NO se encolan y que la persona se entera por la campana.
 */

const NAMES = ["Ana Lima", "Beto Sosa", "Carla Paz", "Dani Rey", "Eli Gil"];

type Person = { name: string; userId: string; email: string; applicationId: string };

/** Una empresa con una oferta (requisitos Python y SQL) y sus postulantes, todos «Vistas» (así ninguna tarjeta cambia de pestaña sola). */
async function openBoard(browser: Browser, label: string, names = NAMES) {
  const companyName = `Masivas ${label} ${Date.now()}`;
  const domain = `masivas-${label}-${Date.now()}${Math.random().toString(36).slice(2, 6)}.com`;
  const recruiter = await (await browser.newContext()).newPage();
  await signIn(recruiter, uniqueEmail("rrhh", domain));
  await onboardAsCompany(recruiter, companyName, domain);
  const job = await publishJobFor(companyName, `Soporte ${Date.now().toString(36)}`);
  await admin.from("job_requirements").insert([
    { job_id: job.id, position: 1, name: "Python", years: null },
    { job_id: job.id, position: 2, name: "SQL", years: null },
  ]);
  const { data: python } = await admin.from("skills").select("id").eq("slug", "python").single();
  const people: Person[] = [];
  for (const name of names) {
    const email = uniqueEmail(name.split(" ")[0].toLowerCase());
    const userId = await seedCandidate(email, name);
    const { data: application } = await admin.from("applications").insert({ job_id: job.id, candidate_id: userId, status: "viewed" }).select("id").single();
    people.push({ name, userId, email, applicationId: application!.id });
  }
  // Ana y Beto tienen Python en el perfil: sirve para filtrar por requisito.
  await admin.from("candidate_skills").insert([people[0], people[1]].map((p) => ({ candidate_id: p.userId, skill_id: python!.id })));
  const url = `/es/panel/ofertas/${job.id}/postulantes?estado=viewed`;
  await recruiter.goto(url);
  return { recruiter, job, people, url };
}

const bar = (page: Page) => page.getByRole("group", { name: "Acciones sobre varias personas" });
const choose = (page: Page, name: string) => page.getByRole("checkbox", { name: `Elegir a ${name}` });
const cards = (page: Page) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { level: 2 }) });
const count = (page: Page, text: string) => bar(page).getByText(text, { exact: true });
const prioritizedGroup = (dialog: Locator) => dialog.getByRole("group", { name: "¿Qué priorizaron para este puesto?" });
/** Aviso del tablero (hay dos regiones role=status: el conteo de filtros y este). */
const notice = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });

async function stageEmails(emails: string[]) {
  const { count: total } = await admin.from("email_outbox").select("id", { count: "exact", head: true }).in("to_email", emails).eq("template", "application_status");
  return total ?? 0;
}

async function stages(ids: string[]) {
  const { data } = await admin.from("applications").select("id, status").in("id", ids);
  return Object.fromEntries((data ?? []).map((row) => [row.id, row.status]));
}

test("elegir personas respeta los filtros y mover de a varias avisa por la campana, con éxito parcial", async ({ browser }) => {
  const { recruiter, people, url } = await openBoard(browser, "mover");
  const [ana, beto, carla, dani] = people;

  // Sin nadie elegido, los botones están inactivos pero la barra ya está en su lugar.
  await expect(cards(recruiter)).toHaveCount(5);
  await expect(bar(recruiter)).toBeVisible();
  for (const label of ["Mover", "Descartar", "Escribir"]) await expect(bar(recruiter).getByRole("button", { name: label, exact: true })).toBeDisabled();
  await expect(count(recruiter, "Ninguna persona elegida")).toBeVisible();

  // Elegir todas las que se ven.
  await bar(recruiter).getByRole("checkbox", { name: "Elegir todas las que se ven" }).check();
  await expect(count(recruiter, "5 personas elegidas")).toBeVisible();
  for (const label of ["Mover", "Descartar", "Escribir"]) await expect(bar(recruiter).getByRole("button", { name: label, exact: true })).toBeEnabled();
  await expectNoA11yViolations(recruiter);

  // Un filtro oculta a quienes no tienen Python: salen de la selección y no vuelven al limpiarlo (no se actúa sobre lo que no se ve).
  const filters = recruiter.getByRole("region", { name: "Filtrar postulantes" });
  await filters.getByRole("group", { name: "Requisitos de la oferta" }).getByRole("checkbox", { name: /^Python/ }).check();
  await expect(cards(recruiter)).toHaveCount(2);
  await expect(count(recruiter, "2 personas elegidas")).toBeVisible();
  await filters.getByRole("button", { name: "Limpiar filtros" }).click();
  await expect(cards(recruiter)).toHaveCount(5);
  await expect(count(recruiter, "2 personas elegidas")).toBeVisible();
  await expect(choose(recruiter, ana.name)).toBeChecked();
  await expect(choose(recruiter, beto.name)).toBeChecked();
  await expect(choose(recruiter, carla.name)).not.toBeChecked();

  // Se suma Carla y, antes de confirmar, ella retira su postulación desde otra pestaña.
  await choose(recruiter, carla.name).check();
  await expect(count(recruiter, "3 personas elegidas")).toBeVisible();
  await admin.from("applications").update({ status: "withdrawn", closed_at: new Date().toISOString() }).eq("id", carla.applicationId);

  await bar(recruiter).getByRole("button", { name: "Mover", exact: true }).click();
  const dialog = recruiter.getByRole("dialog", { name: "Mover a 3 personas" });
  await expect(dialog).toBeVisible();
  // Solo se puede pasar a Preseleccionadas o a Entrevista (contratar no existe en masa).
  await expect(dialog.getByLabel("Mover a").getByRole("option")).toHaveText(["Preseleccionadas", "Entrevista"]);
  await dialog.getByLabel("Mover a").selectOption({ label: "Entrevista" });
  await expect(dialog.getByText("Vas a mover a 3 personas a «Entrevista».")).toBeVisible();
  await dialog.getByText("Ver quiénes (3)").click();
  await expect(dialog.getByText(carla.name)).toBeVisible();
  await expectNoA11yViolations(recruiter);
  await dialog.getByRole("button", { name: "Mover a 3 personas" }).click();

  // Éxito parcial: la pantalla nombra a quien no se pudo y las otras dos pasaron.
  const result = recruiter.getByRole("dialog", { name: "Resultado" });
  await expect(result).toBeVisible();
  await expect(result.getByText("Se hizo con 2 de 3 personas.")).toBeVisible();
  await expect(result.getByText(new RegExp(`${carla.name}.*su postulación se cerró`))).toBeVisible();
  await expectNoA11yViolations(recruiter);
  // Hay dos: la X de arriba y el botón «Cerrar» al pie del resultado.
  await result.getByRole("button", { name: "Cerrar", exact: true }).last().click();
  await expect(result).toBeHidden();
  await expect(notice(recruiter, "Se hizo con 2 de 3 personas; no se pudo con 1 persona.")).toBeVisible();
  await expect(recruiter.getByRole("link", { name: "Entrevista 2" })).toBeVisible();

  expect(await stages([ana.applicationId, beto.applicationId, carla.applicationId, dani.applicationId])).toEqual({
    [ana.applicationId]: "interview",
    [beto.applicationId]: "interview",
    [carla.applicationId]: "withdrawn",
    [dani.applicationId]: "viewed",
  });
  // La persona se entera por la campana; con la bandera apagada no se encola ningún email de etapa.
  const { data: bell } = await admin.from("notifications").select("data").eq("user_id", ana.userId).eq("kind", "application_status");
  expect((bell ?? []).map((n) => (n.data as { status?: string }).status)).toContain("interview");
  expect(await stageEmails([ana.email, beto.email, carla.email])).toBe(0);

  // Quedan 3 a la vista en Vistas: la barra sigue ahí y, tras recargar, no hay nadie elegido.
  await recruiter.goto(url);
  await expect(count(recruiter, "Ninguna persona elegida")).toBeVisible();
});

test("descartar a varias con la misma devolución y escribirle a otras, cada una en su conversación", async ({ browser }) => {
  const { recruiter, people } = await openBoard(browser, "descartar");
  const [ana, beto, carla, dani, eli] = people;

  // Descartar: sin tildar nada no se envía.
  await choose(recruiter, ana.name).check();
  await choose(recruiter, beto.name).check();
  await bar(recruiter).getByRole("button", { name: "Descartar", exact: true }).click();
  const reject = recruiter.getByRole("dialog", { name: "Descartar a 2 personas" });
  await expect(reject).toBeVisible();
  await reject.getByRole("button", { name: "Descartar a 2 personas" }).click();
  // El navegador frena el envío y lo dice en la primera casilla (igual que al descartar de a una): no se llamó al servidor.
  await expect(reject).toBeVisible();
  await expect(prioritizedGroup(reject).getByRole("checkbox", { name: "Python" })).toHaveJSProperty("validationMessage", "Elegí al menos una opción.");
  await expect(prioritizedGroup(reject).getByRole("checkbox").first()).toBeFocused();
  expect(await stages([ana.applicationId, beto.applicationId])).toEqual({ [ana.applicationId]: "viewed", [beto.applicationId]: "viewed" });

  // Con dos cosas tildadas, el mensaje se arma solo y se puede editar; las dos personas reciben exactamente lo mismo.
  const prioritized = prioritizedGroup(reject);
  await prioritized.getByRole("checkbox", { name: "Python" }).check();
  await prioritized.getByRole("checkbox", { name: "SQL" }).check();
  const message = reject.getByRole("textbox", { name: "Mensaje para todas las personas" });
  await expect(message).toHaveValue(/Python/);
  await message.fill("Gracias por postularte. Elegimos otros perfiles para esta etapa.");
  await expectNoA11yViolations(recruiter);
  await reject.getByRole("button", { name: "Descartar a 2 personas" }).click();
  await expect(notice(recruiter, "Se descartó a 2 personas. Ya tienen el aviso y la devolución en el sitio.")).toBeVisible();
  await expect(reject).toBeHidden();

  const { data: rejected } = await admin.from("applications").select("status, rejection_message, feedback_skills, feedback_criteria").in("id", [ana.applicationId, beto.applicationId]);
  expect(rejected).toHaveLength(2);
  for (const row of rejected!) {
    expect(row.status).toBe("rejected");
    expect(row.rejection_message).toBe("Gracias por postularte. Elegimos otros perfiles para esta etapa.");
    expect(row.feedback_skills).toEqual(["Python", "SQL"]);
  }
  expect(await stageEmails([ana.email, beto.email])).toBe(0);
  const { data: bell } = await admin.from("notifications").select("data").eq("user_id", beto.userId).eq("kind", "application_status");
  expect((bell ?? []).map((n) => (n.data as { status?: string }).status)).toContain("rejected");

  // Escribir: a Carla, Dani y Eli, cada una en su propia conversación.
  for (const person of [carla, dani, eli]) await choose(recruiter, person.name).check();
  await bar(recruiter).getByRole("button", { name: "Escribir", exact: true }).click();
  const write = recruiter.getByRole("dialog", { name: "Escribir a 3 personas" });
  await expect(write.getByRole("button", { name: "Enviar a 3 personas" })).toBeDisabled();
  await write.getByRole("textbox", { name: "Mensaje" }).fill("Hola, nos gustaría charlar con vos esta semana.");
  await expectNoA11yViolations(recruiter);
  await write.getByRole("button", { name: "Enviar a 3 personas" }).click();
  await expect(notice(recruiter, "Se envió el mensaje a 3 personas.")).toBeVisible();

  const me = await userIdOf(recruiter);
  const { data: sent } = await admin.from("messages").select("conversation_id").eq("sender_id", me).eq("body", "Hola, nos gustaría charlar con vos esta semana.");
  expect(sent).toHaveLength(3);
  expect(new Set(sent!.map((row) => row.conversation_id)).size).toBe(3);
  const { data: members } = await admin
    .from("conversation_members")
    .select("user_id, state")
    .in("conversation_id", sent!.map((row) => row.conversation_id))
    .neq("user_id", me);
  expect(new Set(members!.map((m) => m.user_id))).toEqual(new Set([carla.userId, dani.userId, eli.userId]));
  expect(members!.every((m) => m.state === "accepted")).toBe(true);
  // Un mensaje escrito en masa no manda email: cada persona lo ve en el sitio.
  const { count: newMessageEmails } = await admin
    .from("email_outbox")
    .select("id", { count: "exact", head: true })
    .in("to_email", [carla.email, dani.email, eli.email])
    .eq("template", "new_message");
  expect(newMessageEmails).toBe(0);
});

test("lo escrito no se pierde al cerrar ni al recargar, la red caída deja reintentar y un doble clic envía una sola vez", async ({ browser }) => {
  const { recruiter, people, url } = await openBoard(browser, "perdidas");
  const [ana, beto] = people;
  const text = "Hola, queremos agendar una llamada corta.";

  await choose(recruiter, ana.name).check();
  await choose(recruiter, beto.name).check();
  await bar(recruiter).getByRole("button", { name: "Escribir", exact: true }).click();
  const dialog = recruiter.getByRole("dialog", { name: "Escribir a 2 personas" });
  const field = dialog.getByRole("textbox", { name: "Mensaje" });
  await field.fill(text);

  // Escape, la X y Cancelar conservan todo; un clic afuera no cierra la ventana.
  await recruiter.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(count(recruiter, "2 personas elegidas")).toBeVisible();
  await bar(recruiter).getByRole("button", { name: "Escribir", exact: true }).click();
  await expect(field).toHaveValue(text);
  await recruiter.mouse.click(4, 4);
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialog).toBeHidden();
  await bar(recruiter).getByRole("button", { name: "Escribir", exact: true }).click();
  await expect(field).toHaveValue(text);
  await recruiter.keyboard.press("Escape");

  // Recargar pierde la selección (se vuelve a elegir), pero el mensaje se recupera.
  await recruiter.reload();
  await expect(count(recruiter, "Ninguna persona elegida")).toBeVisible();
  await choose(recruiter, ana.name).check();
  await choose(recruiter, beto.name).check();
  await bar(recruiter).getByRole("button", { name: "Escribir", exact: true }).click();
  await expect(dialog.getByRole("textbox", { name: "Mensaje" })).toHaveValue(text);

  // La red falla: el error queda en la ventana, con el foco, y todo lo escrito sigue ahí para reintentar.
  await recruiter.route("**/postulantes**", (route) => (route.request().method() === "POST" ? route.abort("failed") : route.continue()));
  await dialog.getByRole("button", { name: "Enviar a 2 personas" }).click();
  const error = dialog.getByRole("alert");
  await expect(error).toContainText("No se pudo completar");
  await expect(error).toBeFocused();
  await expect(dialog.getByRole("textbox", { name: "Mensaje" })).toHaveValue(text);
  const me = await userIdOf(recruiter);
  const sentCount = async () => (await admin.from("messages").select("id", { count: "exact", head: true }).eq("sender_id", me).eq("body", text)).count;
  expect(await sentCount()).toBe(0);
  await recruiter.unroute("**/postulantes**");

  // Doble clic en el botón principal: una sola acción, un solo mensaje por persona.
  await dialog.getByRole("button", { name: "Enviar a 2 personas" }).dblclick();
  await expect(notice(recruiter, "Se envió el mensaje a 2 personas.")).toBeVisible();
  expect(await sentCount()).toBe(2);
  await recruiter.goto(url);
});

test("descartar y mover conservan lo elegido al cerrar, y mientras la acción está en curso no se puede cerrar", async ({ browser }) => {
  const { recruiter, people } = await openBoard(browser, "conserva");
  const [ana, beto] = people;
  await choose(recruiter, ana.name).check();
  await choose(recruiter, beto.name).check();

  // Descartar: lo tildado y el mensaje editado siguen ahí después de Escape, de la X y de Cancelar.
  await bar(recruiter).getByRole("button", { name: "Descartar", exact: true }).click();
  const reject = recruiter.getByRole("dialog", { name: "Descartar a 2 personas" });
  await prioritizedGroup(reject).getByRole("checkbox", { name: "SQL" }).check();
  const message = reject.getByRole("textbox", { name: "Mensaje para todas las personas" });
  await message.fill("Mensaje editado a mano.");
  await recruiter.keyboard.press("Escape");
  await expect(reject).toBeHidden();
  await bar(recruiter).getByRole("button", { name: "Descartar", exact: true }).click();
  await expect(prioritizedGroup(reject).getByRole("checkbox", { name: "SQL" })).toBeChecked();
  await expect(message).toHaveValue("Mensaje editado a mano.");
  await reject.getByRole("button", { name: "Cerrar", exact: true }).click();
  await expect(reject).toBeHidden();

  // Mover: la etapa elegida también se conserva.
  await bar(recruiter).getByRole("button", { name: "Mover", exact: true }).click();
  const move = recruiter.getByRole("dialog", { name: "Mover a 2 personas" });
  await move.getByLabel("Mover a").selectOption({ label: "Entrevista" });
  await move.getByRole("button", { name: "Cancelar" }).click();
  await bar(recruiter).getByRole("button", { name: "Mover", exact: true }).click();
  await expect(move.getByLabel("Mover a")).toHaveValue("interview");

  // Mientras se envía, la ventana no se cierra (ni con Cancelar, la X o Escape): el pedido ya salió y se completa igual.
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await recruiter.route("**/postulantes**", async (route) => {
    if (route.request().method() === "POST") await gate;
    await route.continue();
  });
  await move.getByRole("button", { name: "Mover a 2 personas" }).click();
  await expect(move.getByRole("button", { name: "Procesando…" })).toBeDisabled();
  await expect(move.getByRole("button", { name: "Cancelar" })).toBeDisabled();
  await expect(move.getByRole("button", { name: "Cerrar", exact: true })).toBeDisabled();
  await recruiter.keyboard.press("Escape");
  await expect(move).toBeVisible();
  release();
  await expect(notice(recruiter, "Pasaron 2 personas a «Entrevista». Ya tienen el aviso en el sitio.")).toBeVisible();
  await expect(move).toBeHidden();
  await recruiter.unroute("**/postulantes**");
  expect(await stages([ana.applicationId, beto.applicationId])).toEqual({ [ana.applicationId]: "interview", [beto.applicationId]: "interview" });
});

test("al llegar al tope de mensajes por hora quedan elegidas quienes faltan y el borrador se conserva", async ({ browser }) => {
  const { recruiter, people } = await openBoard(browser, "tope");
  const me = await userIdOf(recruiter);
  // La empresa ya mandó 58 mensajes en la última hora: salen 2 y los otros 3 quedan para después (el tope es 60).
  const { data: conversation } = await admin.from("conversations").insert({ pair_key: `relleno-tope:${me}`, started_by: me }).select("id").single();
  await admin.from("conversation_members").insert({ conversation_id: conversation!.id, user_id: me, state: "accepted" });
  await admin.from("messages").insert(Array.from({ length: 58 }, (_, index) => ({ conversation_id: conversation!.id, sender_id: me, body: `relleno ${index}` })));

  await bar(recruiter).getByRole("checkbox", { name: "Elegir todas las que se ven" }).check();
  await bar(recruiter).getByRole("button", { name: "Escribir", exact: true }).click();
  const dialog = recruiter.getByRole("dialog", { name: "Escribir a 5 personas" });
  await dialog.getByRole("textbox", { name: "Mensaje" }).fill("Hola, un saludo del equipo.");
  await dialog.getByRole("button", { name: "Enviar a 5 personas" }).click();

  const result = recruiter.getByRole("dialog", { name: "Resultado" });
  await expect(result.getByText("Se hizo con 2 de 5 personas.")).toBeVisible();
  await expect(result.getByText("Llegaste al límite de mensajes por hora. Siguen elegidas 3 personas")).toBeVisible();
  await result.getByRole("button", { name: "Cerrar", exact: true }).last().click();
  await expect(result).toBeHidden();
  // Quienes no recibieron el mensaje siguen elegidas, con el mismo texto listo para reintentar.
  await expect(count(recruiter, "3 personas elegidas")).toBeVisible();
  await bar(recruiter).getByRole("button", { name: "Escribir", exact: true }).click();
  await expect(recruiter.getByRole("dialog", { name: "Escribir a 3 personas" }).getByRole("textbox", { name: "Mensaje" })).toHaveValue("Hola, un saludo del equipo.");
  const { count: delivered } = await admin.from("messages").select("id", { count: "exact", head: true }).eq("sender_id", me).eq("body", "Hola, un saludo del equipo.");
  expect(delivered).toBe(2);
  void people;
});

test("con una sola persona a la vista, y en Cerradas, no hay barra ni casillas", async ({ browser }) => {
  const { recruiter, job, people, url } = await openBoard(browser, "pocas", ["Ana Lima", "Beto Sosa", "Carla Paz"]);
  const [, beto, carla] = people;
  await expect(bar(recruiter)).toBeVisible();

  // Dos de las tres se cierran: queda una sola persona a la vista y no hay nada que hacer en masa.
  await admin.from("applications").update({ status: "rejected" }).in("id", [beto.applicationId, carla.applicationId]);
  await recruiter.goto(url);
  await expect(cards(recruiter)).toHaveCount(1);
  await expect(bar(recruiter)).toBeHidden();
  await expect(recruiter.getByRole("checkbox", { name: /^Elegir a / })).toHaveCount(0);

  // Cerradas: dos personas y ni así (no se mueve ni se descarta a quien ya terminó).
  await recruiter.goto(`/es/panel/ofertas/${job.id}/postulantes?estado=closed`);
  await expect(cards(recruiter)).toHaveCount(2);
  await expect(bar(recruiter)).toBeHidden();
  await expect(recruiter.getByRole("checkbox", { name: /^Elegir a / })).toHaveCount(0);
});

for (const width of [320, 360, 390]) {
  test(`en ${width} px la barra y las tres ventanas entran sin desbordar y las tarjetas no se mueven al elegir`, async ({ browser }) => {
    const { recruiter, people } = await openBoard(browser, `ancho${width}`);
    await recruiter.setViewportSize({ width, height: 800 });
    const [ana, beto] = people;
    const heading = recruiter.getByRole("heading", { name: ana.name });
    const noOverflow = async (what: string) =>
      expect(await recruiter.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${what}: sin desplazamiento horizontal`).toBe(true);

    await noOverflow("tablero");
    const top = () => heading.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    const before = await top();
    await choose(recruiter, ana.name).check();
    await choose(recruiter, beto.name).check();
    await expect(count(recruiter, "2 personas elegidas")).toBeVisible();
    // La barra ya ocupaba su lugar antes de elegir: la tarjeta no baja ni sube.
    expect(Math.abs((await top()) - before), "la tarjeta no se mueve al elegir").toBeLessThanOrEqual(1);
    await noOverflow("con selección");
    await expectNoA11yViolations(recruiter);

    for (const [button, title] of [
      ["Mover", "Mover a 2 personas"],
      ["Descartar", "Descartar a 2 personas"],
      ["Escribir", "Escribir a 2 personas"],
    ] as const) {
      await bar(recruiter).getByRole("button", { name: button, exact: true }).click();
      const dialog = recruiter.getByRole("dialog", { name: title });
      await expect(dialog).toBeVisible();
      await noOverflow(title);
      await expectNoA11yViolations(recruiter);
      await recruiter.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    }
  });
}
