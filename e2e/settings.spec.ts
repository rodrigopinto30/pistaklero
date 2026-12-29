import { readFile } from "node:fs/promises";
import { admin, emailOf, expect, expectNoA11yViolations, onboardAsCandidate, onboardAsCompany, signIn, test, uniqueEmail, expectToast, openAccountMenu } from "./support/fixtures";

test("las páginas legales están enlazadas desde el pie y existen en los dos idiomas", async ({ page }) => {
  await page.goto("/es");
  const footer = page.getByRole("contentinfo");
  await footer.getByRole("link", { name: "Privacidad" }).click();
  await expect(page).toHaveURL("/es/legal/privacidad");
  await expect(page.getByRole("heading", { level: 1, name: "Política de privacidad" })).toBeVisible();
  // Las notas y calificaciones internas del equipo de la empresa están dichas con lo que de verdad pasa (qué se guarda, quién las
  // ve, cuándo dejan de verse, cómo se piden y cuándo se borran).
  const sections = page.getByRole("main");
  await expect(sections).toContainText("pueden guardar notas y calificaciones internas sobre tu postulación");
  await expect(sections).toContainText("vos no las ves en la app");
  await expect(sections).toContainText("vuelven a verse si la desbloqueás");
  await expect(sections).toContainText("La descarga no incluye las notas y calificaciones internas");
  await expect(sections).toContainText("lo que escribiste queda en la empresa sin tu nombre");
  await page.getByRole("link", { name: "ENG – English" }).click();
  await expect(page).toHaveURL("/en/legal/privacy");
  await expect(page.getByRole("heading", { level: 1, name: "Privacy policy" })).toBeVisible();
  await expect(page.getByRole("main")).toContainText("may keep internal notes and ratings about your application");
  await expect(page.getByRole("main")).toContainText("The download doesn't include the internal notes and ratings");
});

test("ajustes: idioma de los emails y descarga de los datos", async ({ page }) => {
  const userId = await signIn(page, uniqueEmail("ajustes"));
  await onboardAsCandidate(page, "Dana Ruiz");
  const menu = await openAccountMenu(page);
  await menu.getByRole("menuitem", { name: "Ajustes" }).click();
  await page.waitForURL("/es/ajustes");
  await expectNoA11yViolations(page);

  // Sin cambios no hay nada que guardar: el botón queda inactivo (y dice por qué).
  const save = page.getByRole("region", { name: "Preferencias" }).getByRole("button", { name: "Guardar" });
  await expect(save).toHaveAttribute("aria-disabled", "true");
  // Al pasar el mouse (o llegar con el teclado) explica por qué; Esc lo cierra (WCAG 1.4.13).
  await save.hover();
  await expect(page.getByText("No hay cambios para guardar")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByText("No hay cambios para guardar")).toBeHidden();
  await page.getByLabel("Idioma de los emails").selectOption("en");
  await expect(save).not.toHaveAttribute("aria-disabled");
  // Volver al valor original también cuenta como "sin cambios".
  await page.getByLabel("Idioma de los emails").selectOption("es");
  await expect(save).toHaveAttribute("aria-disabled", "true");
  await page.getByLabel("Idioma de los emails").selectOption("en");
  await save.click();
  await expectToast(page, "Cambios guardados.");
  // Recién guardado, vuelve a quedar inactivo y el selector sigue mostrando lo guardado (no vuelve al idioma anterior).
  await expect(save).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByLabel("Idioma de los emails")).toHaveValue("en");
  await page.reload();
  await expect(page.getByLabel("Idioma de los emails")).toHaveValue("en");

  // «Tus datos» ya no promete «todo»: dice que las notas internas de las empresas no están en la descarga y cómo se piden.
  await expect(page.getByText("Las notas internas que las empresas escriben sobre tu postulación no se incluyen en la descarga")).toBeVisible();
  await expect(page.getByRole("link", { name: "política de privacidad" })).toHaveAttribute("href", "/es/legal/privacidad");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("link", { name: "Descargar mis datos" }).click();
  const download = await downloadPromise;
  const data = JSON.parse(await readFile((await download.path())!, "utf8"));
  expect(data.account.email).toBe(await emailOf(userId));
  expect(data.person).toEqual({ first_name: "Dana", middle_name: "", last_name: "Ruiz" });
  expect(data.profile.locale).toBe("en");
  // Quien se postula no recibe lo que el equipo de una empresa escribió: la descarga trae esas listas vacías.
  expect(data.team_notes).toEqual([]);
  expect(data.team_evaluations).toEqual([]);
});

test("eliminar la cuenta pide la contraseña y borra todo", async ({ page }) => {
  const email = uniqueEmail("borrar");
  const userId = await signIn(page, email);
  await onboardAsCandidate(page, "Eli Borrada");
  await page.goto("/es/ajustes");

  const danger = page.getByRole("region", { name: "Eliminar mi cuenta" });
  const openDialog = () => danger.getByRole("button", { name: "Eliminar mi cuenta para siempre" }).click();
  const dialog = page.getByRole("alertdialog", { name: "¿Eliminar tu cuenta para siempre?" });
  const password = dialog.getByLabel("Para confirmar, escribí tu contraseña");
  const confirm = dialog.getByRole("button", { name: "Eliminar mi cuenta" });

  // Sin escribir la contraseña, el botón no se habilita.
  await openDialog();
  await expect(password).toBeFocused();
  await expect(confirm).toBeDisabled();
  await expectNoA11yViolations(page);
  // Cancelar cierra sin hacer nada.
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialog).toBeHidden();

  // Si no es la correcta, el diálogo sigue abierto, avisa y deja reintentar. (Las cuentas sin
  // contraseña, las de Google o GitHub, las cubre el test de la base.)
  await openDialog();
  const secret = "Clave-segura-2026";
  const { error } = await admin.auth.admin.updateUserById(userId, { password: secret });
  if (error) throw error;
  await password.fill("Otra-clave-2026");
  await confirm.click();
  await expect(dialog.getByRole("alert")).toHaveText("La contraseña no es correcta.");
  await expect(password).toHaveValue("");
  await expect(password).toBeFocused();
  await expectNoA11yViolations(page);
  await password.fill(secret);
  await confirm.click();
  await page.waitForURL("/es");
  await expect(page.getByRole("banner").getByRole("link", { name: "Ingresar" })).toBeVisible();

  // Con el mismo email, la cuenta es nueva: vuelve a la bienvenida
  await signIn(page, email);
  await page.waitForURL("/es/bienvenida");
});

test("nombre, segundo nombre y apellido se guardan por separado", async ({ page }) => {
  // Una empresa los edita en los ajustes.
  await signIn(page, uniqueEmail("nombres"));
  await page.waitForURL("/es/bienvenida");
  await onboardAsCompany(page, "Nombres SA", "", "Rita Reclutadora");
  await page.goto("/es/ajustes");
  const person = page.getByRole("region", { name: "Datos personales" });
  await expect(person.getByLabel(/^Nombre/)).toHaveValue("Rita");
  await expect(person.getByLabel(/^Apellido/)).toHaveValue("Reclutadora");

  await person.getByLabel(/^Apellido/).fill("");
  await person.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(person.getByText("Este campo es obligatorio.")).toBeVisible();
  await expect(person.getByLabel(/^Apellido/)).toBeFocused();

  await person.getByLabel(/^Segundo nombre/).fill("María");
  await person.getByLabel(/^Apellido/).fill("Gómez");
  await person.getByRole("button", { name: "Guardar", exact: true }).click();
  await expectToast(page, "Cambios guardados.");
  await page.reload();
  await expect(page.getByRole("region", { name: "Datos personales" }).getByLabel(/^Segundo nombre/)).toHaveValue("María");
});
