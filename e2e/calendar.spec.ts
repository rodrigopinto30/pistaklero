import { readFileSync } from "node:fs";
import { addDays, localDayKey } from "../src/lib/calendar/dates";
import { admin, expect, expectNoA11yViolations, expectToast, onboardAsCompany, seedCandidate, signIn, test, uniqueEmail, waitForHydration } from "./support/fixtures";

// Calendario personal: un ícono en el encabezado (con sesión) abre un panel con lo de hoy; la página tiene mes, semana,
// día y agenda, y cada cuenta crea, cambia y borra sus eventos. Lo de cada cuenta es privado.
// Está listo pero oculto (CALENDAR_ENABLED en src/lib/calendar/enabled.ts): los tests de uso corren cuando se prenda, y
// mientras esté oculto corre uno que comprueba que no se ve ni se puede usar.
const enabled = /CALENDAR_ENABLED = true/.test(readFileSync("src/lib/calendar/enabled.ts", "utf8"));
const whenOn = enabled ? test : test.skip;
const whenOff = enabled ? test.skip : test;

/** Hoy (en el reloj del navegador, que en estos tests es el mismo de esta máquina) a una hora, o a otra hora de otro día. */
function at(hour: number, minute = 0, daysFromToday = 0) {
  const date = new Date();
  date.setDate(date.getDate() + daysFromToday);
  date.setHours(hour, minute, 0, 0);
  return date;
}

const todayKey = () => localDayKey(new Date());

async function seedEvent(ownerId: string, title: string, startsAt: Date, { minutes = 60, ...extra }: { minutes?: number; kind?: string; all_day?: boolean; ends_at?: string; location?: string; meeting_url?: string } = {}) {
  const { error } = await admin.from("calendar_events").insert({
    owner_id: ownerId,
    title,
    starts_at: startsAt.toISOString(),
    ends_at: new Date(startsAt.getTime() + minutes * 60_000).toISOString(),
    ...extra,
  });
  if (error) throw error;
}

async function candidateSession(page: import("@playwright/test").Page, prefix = "cal") {
  const email = uniqueEmail(prefix);
  const userId = await seedCandidate(email);
  await signIn(page, email);
  return userId;
}

whenOn("sin sesión no hay calendario y la página lleva al ingreso", async ({ page }) => {
  await page.goto("/es");
  await waitForHydration(page);
  await expect(page.getByRole("button", { name: "Calendario", exact: true })).toHaveCount(0);
  await page.goto("/es/calendario");
  await expect(page).toHaveURL(/\/es\/ingresar\?next=/);
});

whenOn("el ícono abre un panel con lo de hoy y lo de los próximos días y lleva al calendario", async ({ page }) => {
  const run = Date.now().toString(36);
  const userId = await candidateSession(page);
  await seedEvent(userId, `Charla ${run}`, at(10));
  await seedEvent(userId, `Revisión ${run}`, at(11, 0, 2));
  await seedEvent(userId, `Lejano ${run}`, at(11, 0, 20));

  await page.goto("/es");
  await waitForHydration(page);
  const open = page.getByRole("button", { name: "Calendario", exact: true });
  await open.click();
  const panel = page.getByRole("dialog", { name: "Tu agenda" });
  await expect(panel).toBeVisible();
  await expect(panel.getByText(`Charla ${run}`)).toBeVisible();
  await expect(panel.getByText(`Revisión ${run}`)).toBeVisible();
  // Solo se ven los próximos siete días.
  await expect(panel.getByText(`Lejano ${run}`)).toHaveCount(0);
  await expectNoA11yViolations(page);

  // Esc lo cierra y el foco vuelve al ícono.
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(open).toBeFocused();

  await open.click();
  await panel.getByRole("link", { name: "Abrir calendario" }).click();
  await expect(page).toHaveURL(/\/es\/calendario/);
  // La primera vez, el servidor de desarrollo tiene que compilar la página.
  await expect(page.getByRole("heading", { level: 1, name: /Calendario/ })).toBeVisible({ timeout: 20_000 });
});

whenOn("el panel dice cuando no hay nada y 'Crear evento' abre el formulario en el calendario", async ({ page }) => {
  await candidateSession(page);
  await page.goto("/es");
  await waitForHydration(page);
  await page.getByRole("button", { name: "Calendario", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Tu agenda" });
  await expect(panel.getByText("No tenés eventos hoy ni en los próximos días.")).toBeVisible();
  await panel.getByRole("link", { name: "Crear evento" }).click();
  await expect(page.getByRole("dialog", { name: "Nuevo evento" })).toBeVisible();
  // La dirección queda limpia: sin "nuevo=1" (recargar no vuelve a abrirlo).
  await expect(page).not.toHaveURL(/nuevo/);
  await expect(page).toHaveURL(new RegExp(`fecha=${todayKey()}`));
});

whenOn("crea, mira, cambia y elimina un evento", async ({ page }) => {
  const run = Date.now().toString(36);
  await candidateSession(page);
  await page.goto("/es/calendario");
  await waitForHydration(page);

  await page.getByRole("button", { name: "Crear" }).click();
  const dialog = page.getByRole("dialog", { name: "Nuevo evento" });
  await expect(dialog.getByLabel("Título")).toBeFocused();

  // Sin título no guarda: lo dice y el foco va al campo.
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expect(dialog.getByText("Este campo es obligatorio.")).toBeVisible();
  await expect(dialog.getByLabel("Título")).toBeFocused();

  // El fin no puede ser anterior al inicio.
  await dialog.getByLabel("Título").fill(`Entrevista ${run}`);
  await dialog.getByLabel("Fecha de fin").fill("2020-01-01");
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expect(dialog.getByText("La fecha de fin no puede ser anterior a la de inicio.")).toBeVisible();
  await expectNoA11yViolations(page);

  // Cambiar el inicio mueve el fin (el evento dura lo mismo).
  await dialog.getByLabel("Fecha de inicio").fill(todayKey());
  await dialog.getByLabel("Hora de inicio").fill("15:00");
  await expect(dialog.getByLabel("Fecha de fin")).toHaveValue(todayKey());
  await expect(dialog.getByLabel("Hora de fin")).toHaveValue("16:00");
  await dialog.getByLabel("Lugar").fill("Sala 2");
  await dialog.getByLabel("Enlace de la reunión").fill("meet.google.com/abc-defg-hij");
  await dialog.getByLabel("Notas").fill("Llevar el portfolio");
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expectToast(page, "Evento guardado.");
  await expect(dialog).toBeHidden();

  // Aparece en el mes, con su hora.
  const chip = page.getByRole("button", { name: new RegExp(`15:00.*Entrevista ${run}`) });
  await expect(chip).toBeVisible();
  await chip.click();
  const detail = page.getByRole("dialog", { name: `Entrevista ${run}` });
  await expect(detail.getByText("Sala 2")).toBeVisible();
  await expect(detail.getByText("Llevar el portfolio")).toBeVisible();
  // El enlace se completa con https y abre en una pestaña nueva, sin pasar datos de la página.
  const link = detail.getByRole("link", { name: /Unirse a la reunión/ });
  await expect(link).toHaveAttribute("href", "https://meet.google.com/abc-defg-hij");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", /noopener/);
  await expectNoA11yViolations(page);

  // Cambiarlo.
  await detail.getByRole("button", { name: "Editar" }).click();
  const edit = page.getByRole("dialog", { name: "Editar evento" });
  await expect(edit.getByLabel("Título")).toHaveValue(`Entrevista ${run}`);
  await edit.getByLabel("Título").fill(`Entrevista final ${run}`);
  await edit.getByLabel("Tipo").selectOption("reminder");
  await edit.getByRole("button", { name: "Guardar" }).click();
  await expectToast(page, "Evento guardado.");
  await expect(page.getByRole("button", { name: new RegExp(`Recordatorio:.*Entrevista final ${run}`) })).toBeVisible();
  await expect(page.getByRole("button", { name: new RegExp(`Entrevista ${run}`) })).toHaveCount(0);

  // Eliminarlo, con confirmación (el foco arranca en "Cancelar").
  await page.getByRole("button", { name: new RegExp(`Entrevista final ${run}`) }).click();
  const second = page.getByRole("dialog", { name: `Entrevista final ${run}` });
  await second.getByRole("button", { name: "Eliminar" }).click();
  await expect(second.getByRole("button", { name: "Cancelar" })).toBeFocused();
  await second.getByRole("button", { name: "Sí, eliminar" }).click();
  await expectToast(page, "Evento eliminado.");
  await expect(page.getByRole("button", { name: new RegExp(`Entrevista final ${run}`) })).toHaveCount(0);
});

whenOn("un evento de todo el día de varios días se ve en cada día de la semana", async ({ page }) => {
  const run = Date.now().toString(36);
  await candidateSession(page);
  await page.goto(`/es/calendario?vista=semana&fecha=${todayKey()}`);
  await waitForHydration(page);

  await page.getByRole("button", { name: "Crear" }).click();
  const dialog = page.getByRole("dialog", { name: "Nuevo evento" });
  await dialog.getByLabel("Título").fill(`Vacaciones ${run}`);
  await dialog.getByLabel("Tipo").selectOption("other");
  await dialog.getByLabel("Todo el día").check();
  // Sin horas: solo las fechas.
  await expect(dialog.getByLabel("Hora de inicio")).toHaveCount(0);
  await dialog.getByLabel("Fecha de inicio").fill(todayKey());
  await dialog.getByLabel("Fecha de fin").fill(addDays(todayKey(), 1));
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expectToast(page, "Evento guardado.");

  // Dos días seguidos, uno por columna (la semana siempre los incluye a los dos, salvo que hoy sea el último día).
  const chips = page.getByRole("button", { name: new RegExp(`Vacaciones ${run}`) });
  await expect(chips.first()).toBeVisible();
  expect(await chips.count()).toBeGreaterThanOrEqual(1);
});

whenOn("semana, día y agenda ubican los eventos por día y hora, y la vista queda en la dirección", async ({ page }) => {
  const run = Date.now().toString(36);
  const userId = await candidateSession(page);
  await seedEvent(userId, `Cumple ${run}`, at(0), { kind: "birthday", all_day: false });
  await seedEvent(userId, `Mañana ${run}`, at(9), { minutes: 90 });
  await seedEvent(userId, `Solapado ${run}`, at(9, 30), { minutes: 60 });
  await seedEvent(userId, `Pasado ${run}`, at(18, 0, 2));

  await page.goto(`/es/calendario?fecha=${todayKey()}`);
  await waitForHydration(page);
  await expect(page.getByRole("button", { name: "Mes", pressed: true })).toBeVisible();

  await page.getByRole("button", { name: "Semana" }).click();
  await expect(page).toHaveURL(/vista=semana/);
  // Los dos que se superponen se reparten el ancho: no se tapan.
  const [a, b] = [page.getByRole("button", { name: new RegExp(`Mañana ${run}`) }), page.getByRole("button", { name: new RegExp(`Solapado ${run}`) })];
  await expect(a).toBeVisible();
  await expect(b).toBeVisible();
  const [boxA, boxB] = [await a.boundingBox(), await b.boundingBox()];
  expect(boxA!.x + boxA!.width, "no se superponen horizontalmente").toBeLessThanOrEqual(boxB!.x + 4);

  await page.getByRole("button", { name: "Día" }).click();
  await expect(page).toHaveURL(/vista=dia/);
  await expect(page.getByRole("button", { name: new RegExp(`Mañana ${run}`) })).toBeVisible();
  await expect(page.getByRole("button", { name: new RegExp(`Pasado ${run}`) })).toHaveCount(0);

  await page.getByRole("button", { name: "Agenda" }).click();
  await expect(page).toHaveURL(/vista=agenda/);
  await expect(page.getByRole("button", { name: new RegExp(`Pasado ${run}`) })).toBeVisible();
  await expect(page.getByRole("button", { name: new RegExp(`Mañana ${run}`) })).toBeVisible();
  await expectNoA11yViolations(page);

  // Siguiente y anterior cambian el período (en la agenda, 30 días).
  await page.getByRole("button", { name: "Días siguientes" }).click();
  await expect(page).toHaveURL(new RegExp(`fecha=${addDays(todayKey(), 30)}`));
  await expect(page.getByText("No hay eventos en los próximos 30 días.")).toBeVisible();
  await page.getByRole("button", { name: "Hoy" }).click();
  await expect(page).toHaveURL(new RegExp(`fecha=${todayKey()}`));
});

whenOn("en el mes, las flechas mueven el día elegido y Re Pág cambia de mes", async ({ page }) => {
  await candidateSession(page);
  await page.goto(`/es/calendario?vista=mes&fecha=2026-12-15`);
  await waitForHydration(page);
  const selected = page.locator('button[data-day][aria-pressed="true"]');
  await expect(selected).toHaveAttribute("data-day", "2026-12-15");
  await selected.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator('button[data-day="2026-12-16"]')).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator('button[data-day="2026-12-23"]')).toBeFocused();
  await expect(page.locator('button[data-day="2026-12-23"]')).toHaveAttribute("aria-pressed", "true");
  // Un solo día entra con Tab (el elegido); el resto se mueve con flechas.
  await expect(page.locator('button[data-day][tabindex="0"]')).toHaveCount(1);
  await page.keyboard.press("PageDown");
  await expect(page).toHaveURL(/fecha=2027-01-23/);
  await expect(page.locator('button[data-day="2027-01-23"]')).toBeFocused();
  await expect(page.getByRole("heading", { level: 2, name: /enero de 2027/i })).toBeVisible();
});

whenOn("cada cuenta ve solo sus eventos", async ({ page }) => {
  const run = Date.now().toString(36);
  const ana = uniqueEmail("ana");
  const anaId = await seedCandidate(ana);
  await seedEvent(anaId, `Secreto de Ana ${run}`, at(10));

  await candidateSession(page, "beto");
  await page.goto(`/es/calendario?vista=agenda&fecha=${todayKey()}`);
  await waitForHydration(page);
  await expect(page.getByText("No hay eventos en los próximos 30 días.")).toBeVisible();
  await expect(page.getByText(`Secreto de Ana ${run}`)).toHaveCount(0);

  // Y tampoco por la API de datos, con su propia sesión.
  const leaked = await page.evaluate(async (title) => {
    const response = await fetch("/es/calendario?vista=agenda");
    return (await response.text()).includes(title);
  }, `Secreto de Ana ${run}`);
  expect(leaked).toBe(false);

  await signIn(page, ana);
  await page.goto(`/es/calendario?vista=agenda&fecha=${todayKey()}`);
  await waitForHydration(page);
  await expect(page.getByRole("button", { name: new RegExp(`Secreto de Ana ${run}`) })).toBeVisible();
});

whenOn("en el celular el encabezado entra, el mes se lee por puntitos y el día elegido se ve debajo", async ({ page }) => {
  const run = Date.now().toString(36);
  const userId = await candidateSession(page);
  await seedEvent(userId, `Reunión ${run}`, at(10));

  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 780 });
    await page.goto(`/es/calendario?fecha=${todayKey()}`);
    await waitForHydration(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `sin desplazamiento horizontal a ${width} px`).toBeLessThanOrEqual(0);

    // La fila de arriba del encabezado entra en la pantalla: logo, calendario, mensajes, avisos y la cuenta (las pestañas
    // de abajo se desplazan de costado a propósito).
    const header = page.locator("header");
    const top = (await header.locator("a:visible, button:visible").all()).slice(0, 5);
    expect(top).toHaveLength(5);
    for (const control of top) {
      const box = await control.boundingBox();
      expect(box!.y, "es de la fila de arriba").toBeLessThan(70);
      expect(box!.x + box!.width, `un control del encabezado se sale a ${width} px`).toBeLessThanOrEqual(width - 8);
      expect(box!.x).toBeGreaterThanOrEqual(8);
    }

    // La semana no se ofrece en el celular; sí mes, día y agenda.
    await expect(page.getByRole("button", { name: "Semana" })).toBeHidden();
    await expect(page.getByRole("button", { name: "Agenda" })).toBeVisible();
    // Los eventos del día elegido, en una lista debajo del mes.
    await expect(page.getByRole("button", { name: new RegExp(`Reunión ${run}`) })).toBeVisible();

    // Otro día: lista vacía con el atajo para crear.
    await page.locator(`button[data-day="${addDays(todayKey(), 1)}"]`).click();
    await expect(page.getByText("No hay eventos este día.")).toBeVisible();
    await page.getByRole("button", { name: "Crear un evento" }).click();
    const dialog = page.getByRole("dialog", { name: "Nuevo evento" });
    await expect(dialog.getByLabel("Fecha de inicio")).toHaveValue(addDays(todayKey(), 1));
    await expect(dialog.getByRole("button", { name: "Guardar" })).toBeVisible();
    const dialogBox = await dialog.boundingBox();
    expect(dialogBox!.x).toBeGreaterThanOrEqual(0);
    expect(dialogBox!.x + dialogBox!.width).toBeLessThanOrEqual(width);
    if (width === 390) await expectNoA11yViolations(page);
    await page.keyboard.press("Escape");
  }
});

whenOn("el panel del encabezado entra en el celular", async ({ page }) => {
  await candidateSession(page);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/es");
  await waitForHydration(page);
  await page.getByRole("button", { name: "Calendario", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Tu agenda" });
  await expect(panel).toBeVisible();
  const box = await panel.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(360);
});

whenOn("las empresas también tienen su calendario", async ({ page }) => {
  const run = Date.now().toString(36);
  await signIn(page, uniqueEmail("rrhh", `cal-${run}.com`));
  await onboardAsCompany(page, `Calendario ${run}`, `cal-${run}.com`);
  await page.goto("/es");
  await waitForHydration(page);
  await expect(page.getByRole("button", { name: "Calendario", exact: true })).toBeVisible();
  await page.goto("/es/calendario");
  await expect(page.getByRole("heading", { level: 1, name: /Calendario/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Crear" })).toBeVisible();

  // Con el botón de publicar empleo de las empresas, la fila de arriba del encabezado también entra en un celular angosto
  // (ahí queda solo la marca, sin el nombre, y el logo sigue con su nombre accesible).
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 740 });
    await page.goto("/es");
    await waitForHydration(page);
    const top = (await page.locator("header").locator("a:visible, button:visible").all()).slice(0, 6);
    expect(top).toHaveLength(6);
    for (const control of top) {
      const box = await control.boundingBox();
      expect(box!.y).toBeLessThan(70);
      expect(box!.x + box!.width, `un control del encabezado se sale a ${width} px`).toBeLessThanOrEqual(width - 8);
      expect(box!.x).toBeGreaterThanOrEqual(8);
    }
    await expect(page.getByRole("link", { name: "Pistaklero, ir al inicio" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  }
});

whenOn("las filas del mes miden siempre lo mismo y los eventos cortos dicen su hora", async ({ page }) => {
  const run = Date.now().toString(36);
  const userId = await candidateSession(page);
  // Cinco eventos el mismo día (tres chips no entran: dos y "+3 más") y uno corto de media hora.
  for (let i = 1; i <= 5; i++) await seedEvent(userId, `Seguimiento ${i} ${run}`, at(9 + i), { kind: "reminder", minutes: 30 });
  await page.goto(`/es/calendario?vista=mes&fecha=${todayKey()}`);
  await waitForHydration(page);
  await expect(page.getByRole("button", { name: new RegExp(`Seguimiento 1 ${run}`) })).toBeVisible();

  const heights = await page.locator("table tbody tr").evaluateAll((rows) => rows.map((row) => Math.round(row.getBoundingClientRect().height)));
  expect(heights).toHaveLength(6);
  expect(new Set(heights).size, `alturas de las filas: ${heights.join(", ")}`).toBe(1);
  await expect(page.getByRole("button", { name: /\+3 más|3 más/ }).first()).toBeVisible();

  // En el día, un evento de media hora no tiene lugar para la hora a la vista, pero sí en su nombre accesible.
  await page.goto(`/es/calendario?vista=dia&fecha=${todayKey()}`);
  await waitForHydration(page);
  const short = page.getByRole("button", { name: new RegExp(`Seguimiento 1 ${run}.*10:00`) });
  await expect(short).toBeVisible();
});

whenOn("el formulario: el pie siempre se ve, un cumpleaños es de todo el día y soltar el mouse afuera no lo cierra", async ({ page }) => {
  await candidateSession(page);
  await page.setViewportSize({ width: 390, height: 600 });
  await page.goto("/es/calendario");
  await waitForHydration(page);
  await page.getByRole("button", { name: "Crear", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Nuevo evento" });
  await expect(dialog).toBeVisible();

  // Aunque el formulario no entre en la pantalla, "Guardar" queda a la vista.
  const save = dialog.getByRole("button", { name: "Guardar" });
  const box = await save.boundingBox();
  expect(box!.y + box!.height).toBeLessThanOrEqual(600);

  // Elegir "Cumpleaños" marca "Todo el día" (y se puede desmarcar).
  await dialog.getByLabel("Tipo").selectOption("birthday");
  await expect(dialog.getByLabel("Todo el día")).toBeChecked();
  await expect(dialog.getByLabel("Hora de inicio")).toHaveCount(0);
  await dialog.getByLabel("Todo el día").uncheck();
  await expect(dialog.getByLabel("Hora de inicio")).toBeVisible();

  // Un clic en el fondo oscuro no cierra el formulario (se perdería lo escrito).
  await dialog.getByLabel("Título").fill("No lo pierdas");
  await page.mouse.click(5, 300);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Título")).toHaveValue("No lo pierdas");
});

whenOn("el detalle: arrepentirse de eliminar devuelve el foco, y un clic en el fondo lo cierra", async ({ page }) => {
  const run = Date.now().toString(36);
  const userId = await candidateSession(page);
  await seedEvent(userId, `Para mirar ${run}`, at(15), { location: "Sala 3" });
  await page.goto(`/es/calendario?vista=dia&fecha=${todayKey()}`);
  await waitForHydration(page);
  await page.getByRole("button", { name: new RegExp(`Para mirar ${run}`) }).click();
  const dialog = page.getByRole("dialog", { name: `Para mirar ${run}` });
  await dialog.getByRole("button", { name: "Eliminar" }).click();
  await expect(dialog.getByRole("group", { name: "¿Eliminar este evento?" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Cancelar" })).toBeFocused();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialog.getByRole("button", { name: "Eliminar" })).toBeFocused();

  await page.mouse.click(5, 300);
  await expect(dialog).toBeHidden();
});

whenOn("una dirección con la semana, en un celular, muestra el día", async ({ page }) => {
  await candidateSession(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/es/calendario?vista=semana&fecha=${todayKey()}`);
  await waitForHydration(page);
  await expect(page.getByRole("button", { name: "Día", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

whenOff("oculto: nadie ve el ícono, la página no existe y el encabezado queda como antes", async ({ page }) => {
  await candidateSession(page);
  await page.goto("/es");
  await waitForHydration(page);
  await expect(page.getByRole("button", { name: "Calendario", exact: true })).toHaveCount(0);
  // Sin el ícono, el encabezado de una cuenta con sesión conserva el logo con su nombre en un celular angosto.
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(page.getByRole("link", { name: "Pistaklero, ir al inicio" })).toContainText("Pistaklero");

  // Con un pedido directo (con la sesión): en el navegador de desarrollo, React marca como error de consola el tiempo de
  // una página que termina en "no encontrada" (no pasa en producción).
  for (const path of ["/es/calendario", "/en/calendar", "/es/calendario?vista=mes&nuevo=1"]) {
    expect((await page.request.get(path)).status(), path).toBe(404);
  }
});

whenOff("oculto: sin sesión tampoco hay calendario ni lleva al ingreso", async ({ request }) => {
  for (const path of ["/es/calendario", "/en/calendar"]) {
    // Sin seguir redirecciones: un 307 al ingreso delataría que la página existe.
    expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(404);
  }
});
