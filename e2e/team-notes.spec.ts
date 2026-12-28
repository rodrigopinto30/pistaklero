import type { Browser, Locator, Page } from "@playwright/test";
import { admin, confirmDialog, emailOf, expect, expectNoA11yViolations, seedCandidate, seedCompanyWithJobs, signIn, test, uniqueEmail } from "./support/fixtures";

/*
 * Notas y calificación del equipo sobre cada postulante. Dos reclutadores de la misma empresa, una persona postulada y los datos
 * armados directo en la base (lo que se prueba es la pantalla y sus permisos, no la publicación de ofertas). Los permisos finos
 * (cada denegación y cada borrado) los prueban los tests de la base (73_notas_del_equipo) y los de ataques (attacks.spec).
 */

type Team = Awaited<ReturnType<typeof seedTeam>>;

/** Una empresa con dos integrantes (Olga, owner, y Mara, común), una oferta con dos requisitos y una postulación de Ana. */
async function seedTeam({ requirements = ["Python", "SQL"], status = "viewed" }: { requirements?: string[]; status?: "received" | "viewed" } = {}) {
  const companyId = await seedCompanyWithJobs(`Notas ${Date.now().toString(36)}`, [{ title: "Analista de notas" }]);
  const { data: job } = await admin.from("jobs").select("id").eq("company_id", companyId).single();
  const jobId = job!.id;
  if (requirements.length) await admin.from("job_requirements").insert(requirements.map((name, index) => ({ job_id: jobId, position: index + 1, name })));

  const { data: owner } = await admin.from("company_members").select("user_id").eq("company_id", companyId).single();
  const ownerId = owner!.user_id;
  await admin.from("people").insert({ user_id: ownerId, first_name: "Olga", last_name: "Dueña" });

  const memberEmail = uniqueEmail("mara");
  const { data: member, error } = await admin.auth.admin.createUser({ email: memberEmail, email_confirm: true });
  if (error) throw error;
  const memberId = member.user.id;
  await admin.from("profiles").insert({ id: memberId, role: "recruiter" });
  await admin.from("people").insert({ user_id: memberId, first_name: "Mara", last_name: "Dos" });
  await admin.from("company_members").insert({ company_id: companyId, user_id: memberId, member_role: "member" });

  const candidateEmail = uniqueEmail("ana");
  const candidateId = await seedCandidate(candidateEmail, "Ana Pérez");
  // Por defecto «Vista», para que el tablero no la mueva de pestaña mientras la pestaña está abierta.
  const { data: application, error: applicationError } = await admin
    .from("applications")
    .insert({ job_id: jobId, candidate_id: candidateId, status })
    .select("id")
    .single();
  if (applicationError) throw applicationError;

  return { companyId, jobId, ownerId, ownerEmail: await emailOf(ownerId), memberId, memberEmail, candidateId, candidateEmail, applicationId: application!.id };
}

async function openBoard(browser: Browser, email: string, team: Team, size?: { width: number; height: number }, tab = "viewed") {
  const context = await browser.newContext(size ? { viewport: size } : {});
  const page = await context.newPage();
  await signIn(page, email);
  await page.goto(`/es/panel/ofertas/${team.jobId}/postulantes?estado=${tab}`);
  await expect(page.getByRole("heading", { name: "Ana Pérez", exact: true })).toBeVisible();
  return page;
}

const teamButton = (page: Page) => page.getByRole("button", { name: /^Calificar y notas de Ana Pérez/ });
const teamDialog = (page: Page) => page.getByRole("dialog", { name: "Calificar y notas sobre Ana Pérez" });
const summary = (page: Page) => page.getByRole("list", { name: "Calificaciones del equipo" });
/** El botón «Cerrar» del pie de la ventana (el de la «X» de arriba tiene el mismo nombre y va antes). */
const closeDialog = (dialog: Locator) => dialog.getByRole("button", { name: "Cerrar" }).last();

async function openTeam(page: Page) {
  await teamButton(page).click();
  const dialog = teamDialog(page);
  await expect(dialog).toBeVisible();
  // Cargó: ya está la calificación propia (con su título).
  await expect(dialog.getByRole("group", { name: "Tu calificación" })).toBeVisible();
  return dialog;
}

async function rate(dialog: Locator, level: string) {
  await dialog.getByRole("radio", { name: level }).check();
  await dialog.getByRole("button", { name: "Guardar calificación" }).click();
  await expect(dialog.getByRole("status").filter({ hasText: "Calificación guardada." })).toBeVisible();
}

test("el equipo califica y deja notas: una calificación por persona, a la vista de los demás, sin mover la tarjeta", async ({ browser }) => {
  const team = await seedTeam();
  const olga = await openBoard(browser, team.ownerEmail, team);
  const mara = await openBoard(browser, team.memberEmail, team);

  // La tarjeta tiene el botón (sin cantidad todavía) y ningún resumen.
  await expect(teamButton(olga)).toBeVisible();
  await expect(summary(olga)).toHaveCount(0);
  // Posición en la página (no en la pantalla): un clic puede desplazar la pantalla, pero la tarjeta no tiene que cambiar de lugar.
  const headingY = () => olga.getByRole("heading", { name: "Ana Pérez", exact: true }).evaluate((element) => element.getBoundingClientRect().top + window.scrollY);
  const y0 = await headingY();

  // CA-15: cinco niveles con número y nombre, ninguno marcado; guardar sin elegir avisa y deja el foco en la escala.
  const dialog = await openTeam(olga);
  await expectNoA11yViolations(olga);
  for (const level of ["1 No, sin dudas", "2 No", "3 Con dudas", "4 Sí", "5 Sí, sin dudas"]) {
    await expect(dialog.getByRole("radio", { name: level })).not.toBeChecked();
  }
  await dialog.getByRole("button", { name: "Guardar calificación" }).click();
  await expect(dialog.getByRole("alert").filter({ hasText: "Elegí un nivel para guardar tu calificación." })).toBeVisible();
  await expect(dialog.getByRole("radio", { name: "1 No, sin dudas" })).toBeFocused();
  await expect(summary(olga)).toHaveCount(0);

  // Con un nivel y un puntaje por requisito (el otro queda «Sin puntuar»). La ventana sigue abierta y la tarjeta no se mueve.
  await dialog.getByRole("radio", { name: "3 Con dudas" }).check();
  await dialog.getByText("Calificar por requisito (opcional)").click();
  await dialog.getByLabel("Python").selectOption({ label: "5 Sí, sin dudas" });
  await expect(dialog.getByLabel("SQL")).toHaveValue("");
  await dialog.getByRole("button", { name: "Guardar calificación" }).click();
  await expect(dialog.getByRole("status").filter({ hasText: "Calificación guardada." })).toBeVisible();
  await expect(dialog).toBeVisible();
  expect(await headingY()).toBeCloseTo(y0, 0);
  await expect(dialog.getByRole("region", { name: "Calificaciones del equipo", exact: true })).toContainText("Vos · 3 Con dudas");
  await expect(dialog.getByRole("region", { name: "Calificaciones del equipo", exact: true })).toContainText("Python: 5 Sí, sin dudas");

  // Una nota: aparece con quien la escribió; el campo se vacía.
  await dialog.getByLabel("Nueva nota").fill("Buena base en Python.\nFalta ver SQL.");
  await dialog.getByRole("button", { name: "Agregar nota" }).click();
  await expect(dialog.getByRole("status").filter({ hasText: "Nota agregada." })).toBeVisible();
  await expect(dialog.getByRole("region", { name: "Notas", exact: true })).toContainText("Buena base en Python.");
  // Con la fecha y la hora de cuando se escribió.
  await expect(dialog.getByRole("region", { name: "Notas", exact: true })).toContainText(/Vos · \d{1,2} \w{3} \d{4}, \d{1,2}:\d{2}/);
  await expect(dialog.getByLabel("Nueva nota")).toHaveValue("");

  // CA-10: lo escrito sin enviar se conserva al cerrar; el foco vuelve al botón.
  await dialog.getByLabel("Nueva nota").fill("Borrador sin enviar");
  await closeDialog(dialog).click();
  await expect(dialog).toBeHidden();
  await expect(teamButton(olga)).toBeFocused();
  // CA-1 y CA-16: el botón cuenta las notas y la tarjeta resume las calificaciones.
  await expect(teamButton(olga)).toContainText("1");
  await expect(teamButton(olga)).toHaveAccessibleName(/1 nota/);
  await expect(summary(olga).getByRole("listitem")).toHaveText(["Con dudas (3): 1 persona"]);
  expect(await headingY()).toBeCloseTo(y0, 0);
  await teamButton(olga).click();
  await expect(teamDialog(olga).getByLabel("Nueva nota")).toHaveValue("Borrador sin enviar");
  await closeDialog(teamDialog(olga)).click();

  // CA-13: Mara ve lo de Olga antes de calificar, con su nombre; califica y reemplaza su calificación (una por persona).
  const maraDialog = await openTeam(mara);
  await expect(maraDialog.getByRole("radio", { name: "5 Sí, sin dudas" })).not.toBeChecked();
  await expect(maraDialog.getByRole("region", { name: "Calificaciones del equipo", exact: true })).toContainText("Olga Dueña · 3 Con dudas");
  await expect(maraDialog.getByRole("region", { name: "Calificaciones del equipo", exact: true })).toContainText("Python: 5 Sí, sin dudas");
  // Y su tarjeta ya resume lo del equipo, antes de que ella califique (se actualiza al abrir).
  await expect(summary(mara).getByRole("listitem")).toHaveText(["Con dudas (3): 1 persona"]);
  await expect(maraDialog.getByRole("region", { name: "Notas", exact: true })).toContainText("Olga Dueña");
  await expect(maraDialog.getByRole("region", { name: "Notas", exact: true })).toContainText("Falta ver SQL.");
  await rate(maraDialog, "5 Sí, sin dudas");
  await rate(maraDialog, "4 Sí");
  await expect(maraDialog.getByRole("region", { name: "Calificaciones del equipo", exact: true }).getByRole("listitem")).toHaveCount(2);
  expect((await admin.from("applicant_evaluations").select("id").eq("application_id", team.applicationId).eq("author_id", team.memberId)).data).toHaveLength(1);
  await closeDialog(maraDialog).click();

  // El resumen de la tarjeta de Olga, del nivel más alto al más bajo, se actualiza al volver a abrir.
  await teamButton(olga).click();
  await expect(teamDialog(olga).getByRole("region", { name: "Calificaciones del equipo", exact: true }).getByRole("listitem")).toHaveCount(2);
  await closeDialog(teamDialog(olga)).click();
  await expect(summary(olga).getByRole("listitem")).toHaveText(["Sí (4): 1 persona", "Con dudas (3): 1 persona"]);

  // CA-4: la persona postulada no ve nada de esto en su lado (ni el botón ni lo escrito).
  const ana = await (await browser.newContext()).newPage();
  await signIn(ana, team.candidateEmail);
  await ana.goto("/es/mis-postulaciones");
  await expect(ana.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(ana.getByText("Analista de notas").first()).toBeVisible();
  await expect(ana.getByRole("main")).not.toContainText("Buena base en Python");
  await expect(ana.getByRole("main")).not.toContainText("Calificar y notas");
});

test("lo elegido en la calificación sin guardar se conserva al cerrar la ventana, y se avisa que falta guardar", async ({ browser }) => {
  const team = await seedTeam();
  const olga = await openBoard(browser, team.ownerEmail, team);
  let dialog = await openTeam(olga);
  const unsaved = (d: Locator) => d.getByText("Tenés cambios sin guardar.");
  await expect(unsaved(dialog)).toHaveCount(0);

  // Elige un nivel y un puntaje, y cierra sin guardar.
  await dialog.getByRole("radio", { name: "4 Sí" }).check();
  await dialog.getByText("Calificar por requisito (opcional)").click();
  await dialog.getByLabel("Python").selectOption("5");
  await expect(unsaved(dialog)).toBeVisible();
  await closeDialog(dialog).click();
  await expect(dialog).toBeHidden();
  expect((await admin.from("applicant_evaluations").select("id").eq("application_id", team.applicationId)).data).toHaveLength(0);

  // Al volver a abrir sigue todo, con el aviso, y recién al guardar se escribe en la base.
  dialog = await openTeam(olga);
  await expect(dialog.getByRole("radio", { name: "4 Sí" })).toBeChecked();
  await expect(dialog.getByLabel("Python")).toHaveValue("5");
  await expect(unsaved(dialog)).toBeVisible();
  await dialog.getByRole("button", { name: "Guardar calificación" }).click();
  await expect(dialog.getByRole("status").filter({ hasText: "Calificación guardada." })).toBeVisible();
  await expect(unsaved(dialog)).toHaveCount(0);
  await closeDialog(dialog).click();
  dialog = await openTeam(olga);
  await expect(dialog.getByRole("radio", { name: "4 Sí" })).toBeChecked();
  await expect(dialog.getByLabel("Python")).toHaveValue("5");

  // Cambiar y volver a lo guardado no cuenta como cambio pendiente.
  await dialog.getByRole("radio", { name: "2 No" }).check();
  await expect(unsaved(dialog)).toBeVisible();
  await dialog.getByRole("radio", { name: "4 Sí" }).check();
  await expect(unsaved(dialog)).toHaveCount(0);
});

test("la ventana muestra primero lo que escribió el equipo y al final lo propio", async ({ browser }) => {
  const team = await seedTeam();
  await admin.from("applicant_notes").insert({ application_id: team.applicationId, author_id: team.memberId, body: "Nota de Mara" });
  const olga = await openBoard(browser, team.ownerEmail, team);
  const dialog = await openTeam(olga);
  const top = async (locator: Locator) => (await locator.boundingBox())!.y;
  const teamRatings = await top(dialog.getByRole("heading", { name: "Calificaciones del equipo", exact: true }));
  const notes = await top(dialog.getByRole("heading", { name: "Notas", exact: true }));
  const myRating = await top(dialog.getByRole("group", { name: "Tu calificación" }));
  const newNote = await top(dialog.getByLabel("Nueva nota"));
  expect(teamRatings).toBeLessThan(notes);
  expect(notes).toBeLessThan(myRating);
  expect(myRating).toBeLessThan(newNote);
});

test("mientras carga el detalle se ve un esqueleto y el título no se mueve al llegar el contenido", async ({ browser }) => {
  const team = await seedTeam();
  const olga = await openBoard(browser, team.ownerEmail, team);
  // La respuesta tarda: se ve el esqueleto (con el aviso para el lector de pantalla), no un texto suelto.
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await olga.route("**/api/applications/*/team", async (route) => {
    await gate;
    await route.continue();
  });
  await teamButton(olga).click();
  const dialog = teamDialog(olga);
  const loading = dialog.getByRole("status").filter({ hasText: "Cargando…" });
  await expect(loading).toBeVisible();
  await expect(loading).toHaveAttribute("aria-busy", "true");
  const title = dialog.getByRole("heading", { level: 2 });
  // Se mide cuando terminó la animación de apertura de la ventana (si no, se mediría ese movimiento).
  let before = (await title.boundingBox())!;
  await expect
    .poll(async () => {
      const box = (await title.boundingBox())!;
      const settled = Math.abs(box.y - before.y) < 0.01;
      before = box;
      return settled;
    })
    .toBe(true);
  release();
  await expect(dialog.getByRole("group", { name: "Tu calificación" })).toBeVisible();
  await expect(loading).toHaveCount(0);
  const after = (await title.boundingBox())!;
  expect(Math.abs(after.y - before.y), "el título no se mueve al cargar").toBeLessThan(1);
});

test("una tarjeta de «Nuevas» que pasa sola a «Vista» mientras se la califica queda en su lugar al guardar", async ({ browser }) => {
  const team = await seedTeam({ status: "received" });
  const olga = await openBoard(browser, team.ownerEmail, team, undefined, "received");
  const heading = olga.getByRole("heading", { name: "Ana Pérez", exact: true });
  const dialog = await openTeam(olga);
  // La tarjeta estuvo a la vista: la base la marca como «Vista». Guardar no recarga el tablero, así que no se mueve de pestaña.
  await expect
    .poll(async () => (await admin.from("applications").select("status").eq("id", team.applicationId).single()).data?.status, { timeout: 15_000 })
    .toBe("viewed");
  await rate(dialog, "4 Sí");
  await closeDialog(dialog).click();
  await expect(heading).toBeVisible();
  await expect(olga.getByRole("link", { name: /^Nuevas/ })).toHaveAttribute("aria-current", "page");
  await expect(summary(olga).getByRole("listitem")).toHaveText(["Sí (4): 1 persona"]);
});

test("si el detalle no carga se ofrece reintentar, y todo se puede hacer con el teclado", async ({ browser }) => {
  const team = await seedTeam();
  await admin.from("applicant_notes").insert({ application_id: team.applicationId, author_id: team.ownerId, body: "Nota para borrar con teclado" });
  const olga = await openBoard(browser, team.ownerEmail, team);

  // Sin conexión con el servidor: el aviso lo dice, y «Reintentar» vuelve a pedir.
  await olga.route("**/api/applications/*/team", (route) => route.abort());
  await teamButton(olga).click();
  const dialog = teamDialog(olga);
  await expect(dialog.getByRole("alert")).toContainText("No pudimos cargar las notas del equipo.");
  await olga.unroute("**/api/applications/*/team");
  await dialog.getByRole("button", { name: "Reintentar" }).click();
  await expect(dialog.getByRole("group", { name: "Tu calificación" })).toBeVisible();
  await expect(dialog.getByRole("region", { name: "Notas", exact: true })).toContainText("Nota para borrar con teclado");

  // Con el teclado: elegir un nivel, guardar, escribir una nota, y Esc en la confirmación cierra solo la confirmación.
  await dialog.getByRole("radio", { name: "4 Sí" }).focus();
  await olga.keyboard.press("Space");
  await expect(dialog.getByRole("radio", { name: "4 Sí" })).toBeChecked();
  await dialog.getByRole("button", { name: "Guardar calificación" }).focus();
  await olga.keyboard.press("Enter");
  await expect(dialog.getByRole("status").filter({ hasText: "Calificación guardada." })).toBeVisible();
  // Una nota vacía: el error se lee como descripción del campo y el foco vuelve a él.
  await dialog.getByLabel("Nueva nota").fill("   ");
  await dialog.getByRole("button", { name: "Agregar nota" }).focus();
  await olga.keyboard.press("Enter");
  await expect(dialog.getByLabel("Nueva nota")).toBeFocused();
  await expect(dialog.getByLabel("Nueva nota")).toHaveAccessibleDescription(/Escribí algo|vacía|obligatori/i);
  await olga.keyboard.type("Escrita con el teclado");
  await dialog.getByRole("button", { name: "Agregar nota" }).focus();
  await olga.keyboard.press("Enter");
  await expect(dialog.getByRole("region", { name: "Notas", exact: true })).toContainText("Escrita con el teclado");
  // Hay dos notas propias (la sembrada y la recién escrita): se borra la última.
  await dialog.getByRole("button", { name: "Borrar tu nota" }).last().focus();
  await olga.keyboard.press("Enter");
  await expect(olga.getByRole("alertdialog", { name: "¿Borrar esta nota?" })).toBeVisible();
  await expect(olga.getByRole("button", { name: "Cancelar" })).toBeFocused();
  await olga.keyboard.press("Escape");
  await expect(olga.getByRole("alertdialog")).toBeHidden();
  await expect(dialog).toBeVisible();

  // Esc cierra la ventana y el foco vuelve al botón que la abrió.
  await olga.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(teamButton(olga)).toBeFocused();
});

test("quién puede borrar una nota: la propia, o cualquiera si es owner; y ConfirmButton funciona dentro de la ventana", async ({ browser }) => {
  const team = await seedTeam();
  await admin.from("applicant_notes").insert([
    { application_id: team.applicationId, author_id: team.ownerId, body: "Nota de Olga" },
    { application_id: team.applicationId, author_id: team.memberId, body: "Nota de Mara" },
  ]);
  const mara = await openBoard(browser, team.memberEmail, team);
  const olga = await openBoard(browser, team.ownerEmail, team);

  // Mara borra la suya, pero no puede con la de Olga (no hay botón).
  const maraDialog = await openTeam(mara);
  await expect(maraDialog.getByRole("button", { name: "Borrar la nota de Olga Dueña" })).toHaveCount(0);
  await maraDialog.getByRole("button", { name: "Borrar tu nota" }).click();
  await expect(mara.getByRole("alertdialog", { name: "¿Borrar esta nota?" })).toBeVisible();
  await mara.getByRole("alertdialog").getByRole("button", { name: "Cancelar" }).click();
  await expect(maraDialog.getByRole("region", { name: "Notas", exact: true })).toContainText("Nota de Mara");
  await maraDialog.getByRole("button", { name: "Borrar tu nota" }).click();
  await confirmDialog(mara, "Sí, borrar");
  await expect(maraDialog.getByRole("status").filter({ hasText: "Nota borrada." })).toBeVisible();
  await expect(maraDialog.getByRole("region", { name: "Notas", exact: true })).not.toContainText("Nota de Mara");
  // El foco pasa al título de la lista (el botón ya no existe).
  await expect(maraDialog.getByRole("heading", { name: "Notas", exact: true })).toBeFocused();
  expect((await admin.from("audit_log").select("id").eq("action", "applicant_note.delete_by_owner").eq("actor_id", team.memberId)).data).toHaveLength(0);

  // Olga (owner) borra una ajena, y queda en el registro de auditoría.
  await admin.from("applicant_notes").insert({ application_id: team.applicationId, author_id: team.memberId, body: "Otra de Mara" });
  const olgaDialog = await openTeam(olga);
  await olgaDialog.getByRole("button", { name: "Borrar la nota de Mara Dos" }).click();
  await confirmDialog(olga, "Sí, borrar");
  await expect(olgaDialog.getByRole("status").filter({ hasText: "Nota borrada." })).toBeVisible();
  await expect(olgaDialog.getByRole("region", { name: "Notas", exact: true })).not.toContainText("Otra de Mara");
  await expect(olgaDialog.getByRole("region", { name: "Notas", exact: true })).toContainText("Nota de Olga");
  expect((await admin.from("audit_log").select("id").eq("action", "applicant_note.delete_by_owner").eq("actor_id", team.ownerId)).data).toHaveLength(1);
});

test("si la persona retira la postulación o bloquea a la empresa, el equipo deja de verlo; si desbloquea, vuelve", async ({ browser }) => {
  const team = await seedTeam();
  await admin.from("applicant_notes").insert({ application_id: team.applicationId, author_id: team.ownerId, body: "Nota que no se pierde" });
  const olga = await openBoard(browser, team.ownerEmail, team);
  await expect(teamButton(olga)).toContainText("1");

  // Con la ventana abierta, la persona bloquea a la empresa: guardar ya no es posible y no se dice por qué.
  const dialog = await openTeam(olga);
  await admin.from("candidate_blocked_companies").insert({ candidate_id: team.candidateId, company_id: team.companyId });
  await dialog.getByLabel("Nueva nota").fill("Escrita después del bloqueo");
  await dialog.getByRole("button", { name: "Agregar nota" }).click();
  await expect(dialog.getByText("Esta postulación ya no está disponible.")).toBeVisible();
  expect((await admin.from("applicant_notes").select("id").eq("application_id", team.applicationId)).data).toHaveLength(1);
  await closeDialog(dialog).click();

  // Recargado el tablero no hay botón (y la empresa ya no ve a quien la bloqueó), ni el aviso de por qué; la nota sigue guardada.
  await olga.reload();
  await expect(olga.getByRole("heading", { level: 1, name: "Analista de notas" })).toBeVisible();
  await expect(teamButton(olga)).toHaveCount(0);
  expect((await olga.request.get(`/api/applications/${team.applicationId}/team`)).status()).toBe(404);

  // Desbloquea: todo vuelve como estaba. Después retira la postulación: se oculta para siempre.
  await admin.from("candidate_blocked_companies").delete().eq("candidate_id", team.candidateId);
  await olga.reload();
  await expect(teamButton(olga)).toContainText("1");
  const back = await openTeam(olga);
  await expect(back.getByRole("region", { name: "Notas", exact: true })).toContainText("Nota que no se pierde");
  await closeDialog(back).click();
  await admin.from("applications").update({ status: "withdrawn" }).eq("id", team.applicationId);
  // Ocultas no es borradas: lo escrito sigue en la base.
  expect((await admin.from("applicant_notes").select("id").eq("application_id", team.applicationId)).data).toHaveLength(1);
  await olga.goto(`/es/panel/ofertas/${team.jobId}/postulantes?estado=closed`);
  await expect(olga.getByRole("heading", { name: "Ana Pérez", exact: true })).toBeVisible();
  await expect(teamButton(olga)).toHaveCount(0);
  expect((await olga.request.get(`/api/applications/${team.applicationId}/team`)).status()).toBe(404);
});

test("el tope de notas avisa con claridad y no se pierde lo escrito", async ({ browser }) => {
  const team = await seedTeam();
  // 100 notas ya cargadas en la postulación (el máximo).
  const { error } = await admin
    .from("applicant_notes")
    .insert(Array.from({ length: 100 }, (_, index) => ({ application_id: team.applicationId, author_id: team.ownerId, body: `Nota ${index + 1}` })));
  if (error) throw error;
  const mara = await openBoard(browser, team.memberEmail, team);
  const dialog = await openTeam(mara);
  await dialog.getByLabel("Nueva nota").fill("La nota número 101");
  await dialog.getByRole("button", { name: "Agregar nota" }).click();
  await expect(dialog.getByRole("alert").filter({ hasText: "Llegaste al límite de notas" })).toBeVisible();
  await expect(dialog.getByLabel("Nueva nota")).toHaveValue("La nota número 101");
  // El campo no deja escribir más de 1000 caracteres.
  expect(await dialog.getByLabel("Nueva nota").evaluate((element: HTMLTextAreaElement) => element.maxLength)).toBe(1000);
});

test("una oferta sin requisitos no ofrece calificar por requisito, y una calificación puede quitarse", async ({ browser }) => {
  const team = await seedTeam({ requirements: [] });
  const olga = await openBoard(browser, team.ownerEmail, team);
  const dialog = await openTeam(olga);
  await expect(dialog.getByText("Calificar por requisito (opcional)")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Quitar mi calificación" })).toHaveCount(0);
  await rate(dialog, "2 No");
  await closeDialog(dialog).click();
  await expect(summary(olga).getByRole("listitem")).toHaveText(["No (2): 1 persona"]);

  await teamButton(olga).click();
  await teamDialog(olga).getByRole("button", { name: "Quitar mi calificación" }).click();
  await confirmDialog(olga, "Sí, quitar");
  await expect(teamDialog(olga).getByRole("status").filter({ hasText: "Calificación quitada." })).toBeVisible();
  await expect(teamDialog(olga).getByRole("radio", { name: "2 No" })).not.toBeChecked();
  await closeDialog(teamDialog(olga)).click();
  await expect(summary(olga)).toHaveCount(0);
});

for (const width of [320, 360, 390, 1366]) {
  test(`la ventana y el resumen entran en ${width} px, sin desborde y con controles de 40 px`, async ({ browser }) => {
    const team = await seedTeam();
    // Seis calificaciones de cinco niveles (dos en el 5): el resumen más largo posible.
    const extra: { id: string; email: string }[] = [];
    for (const [index, level] of [1, 2, 3, 4, 5, 5].entries()) {
      const email = uniqueEmail(`nivel${index}`);
      const { data: user } = await admin.auth.admin.createUser({ email, email_confirm: true });
      await admin.from("profiles").insert({ id: user.user!.id, role: "recruiter" });
      await admin.from("company_members").insert({ company_id: team.companyId, user_id: user.user!.id, member_role: "member" });
      await admin.from("applicant_evaluations").insert({ application_id: team.applicationId, author_id: user.user!.id, rating: level });
      extra.push({ id: user.user!.id, email });
    }
    await admin.from("applicant_notes").insert({
      application_id: team.applicationId,
      author_id: extra[0].id,
      body: "Una nota larga ".repeat(40) + "https://ejemplo.com/una/direccion/muy/larga/sin/espacios/que/podria/desbordar/la/ventana/del/equipo",
    });
    const olga = await openBoard(browser, team.ownerEmail, team, { width, height: width > 1000 ? 900 : 700 });
    const noOverflow = () => olga.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

    // El resumen con los cinco niveles, del 5 al 1, y pasa de renglón si no entra.
    await expect(summary(olga).getByRole("listitem")).toHaveText([
      "Sí, sin dudas (5): 2 personas",
      "Sí (4): 1 persona",
      "Con dudas (3): 1 persona",
      "No (2): 1 persona",
      "No, sin dudas (1): 1 persona",
    ]);
    expect(await noOverflow(), "tarjeta sin desborde horizontal").toBe(true);

    const dialog = await openTeam(olga);
    // Con los requisitos desplegados también (el selector de cada uno).
    await dialog.getByText("Calificar por requisito (opcional)").click();
    await expect(dialog.getByLabel("Python")).toBeVisible();
    await expectNoA11yViolations(olga);
    expect(await noOverflow(), "ventana sin desborde horizontal").toBe(true);
    const box = (await dialog.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    // Controles táctiles de al menos 40 px de alto.
    for (const control of [
      ...(await dialog.getByRole("radio").locator("xpath=..").all()),
      dialog.getByRole("button", { name: "Guardar calificación" }),
      dialog.getByRole("button", { name: "Agregar nota" }),
      dialog.getByRole("button", { name: "Cerrar" }).last(),
      dialog.getByLabel("Python"),
      ...(await dialog.getByRole("button", { name: /^Borrar/ }).all()),
    ]) {
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(39.5);
    }
  });
}
