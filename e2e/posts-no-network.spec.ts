import type { Locator } from "@playwright/test";
import { admin, expect, expectToast, onboardAsCandidate, signIn, test, uniqueEmail } from "./support/fixtures";
import { cutNetwork, loseResponses } from "./support/network";

/*
 * Escribir una publicación es lo más caro de rehacer de la app: título y texto con formato de hasta 5000 caracteres. Con la red
 * cortada al publicar, Next mostraba su pantalla de error y se perdía todo. Ahora el formulario sigue como estaba (título, texto
 * y etiquetas), avisa con el foco en el aviso y deja reintentar.
 * Al crear, el aviso no afirma que no se publicó: sin respuesta no se sabe si el servidor llegó a crearla y reintentar a ciegas
 * la duplicaría (no hay clave que lo frene, solo el tope de 5 por día). Al editar repetir es seguro y el aviso es el común.
 */

const UNCONFIRMED = "No sabemos si se guardó. Antes de probar de nuevo, mirá en otra pestaña si ya está.";
const SAVE_FAILED = "No pudimos guardar los cambios. Probá de nuevo.";
const BODY = "Que cada proyecto cuente qué problema resolvió y cómo.";

const token = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** Lo que tiene un campo del formulario: el valor si es un input, el texto si es un editor con formato. */
const textOf = (field: Locator) => field.evaluate((el) => ("value" in el ? String((el as HTMLInputElement).value) : (el.textContent ?? "")));

const postsWith = async (word: string) => (await admin.from("posts").select("id").ilike("title", `%${word}%`)).data ?? [];

/** Una candidata con el formulario de «Escribir una publicación» completo (título, texto y una etiqueta). */
async function fillNewPost(page: import("@playwright/test").Page, word: string) {
  await signIn(page, uniqueEmail("autora"));
  await onboardAsCandidate(page, "Pili Sinred");
  await page.goto("/es/publicaciones/nueva");
  const title = page.getByRole("textbox", { name: /^Título/ });
  const body = page.getByRole("textbox", { name: /^Texto/ });
  await title.fill(`Portfolio ${word}`);
  await body.fill(BODY);
  const tags = page.getByRole("textbox", { name: /^Etiquetas/ });
  await tags.fill("sinred");
  await tags.press("Enter");
  return { title, body, publish: page.getByRole("button", { name: "Publicar" }), alert: page.getByRole("alert").filter({ hasText: UNCONFIRMED }) };
}

test("publicar sin red no pierde el texto, avisa sin afirmar que no se publicó y se puede reintentar", async ({ page, consoleErrors }) => {
  test.slow();
  const word = token();
  const { title, body, publish, alert } = await fillNewPost(page, word);

  const restore = await cutNetwork(page, consoleErrors);
  await publish.click();
  await expect(alert).toBeVisible();
  // El botón se deshabilita mientras envía y el foco se perdía: pasa al aviso.
  await expect(alert).toBeFocused();
  await expect(publish).toBeEnabled();
  await expect.poll(() => textOf(title)).toBe(`Portfolio ${word}`);
  await expect.poll(() => textOf(body)).toContain(BODY);
  await expect(page.getByRole("list", { name: "Etiquetas elegidas" }).getByRole("listitem")).toHaveText(["#sinred"]);
  expect(await postsWith(word)).toHaveLength(0);

  // Un segundo fallo igual se vuelve a anunciar y enfocar (el aviso viejo se reemplaza por uno nuevo).
  const first = await alert.elementHandle();
  await publish.click();
  await expect.poll(() => first!.evaluate((node) => node.isConnected)).toBe(false);
  await expect(alert).toBeFocused();

  // Vuelve la red: con el mismo formulario, sin reescribir nada, se publica.
  await restore();
  await publish.click();
  await expectToast(page, "¡Publicado! Ya lo puede leer toda la comunidad.");
  await expect(page.getByRole("heading", { level: 1, name: `Portfolio ${word}` })).toBeVisible();
  expect(await postsWith(word)).toHaveLength(1);
});

test("publicar: si el servidor la crea y se pierde la respuesta, el aviso no dice que falló", async ({ page, consoleErrors }) => {
  test.slow();
  const word = token();
  const { title, publish, alert } = await fillNewPost(page, word);

  const restore = await loseResponses(page, consoleErrors);
  await publish.click();
  await expect(alert).toBeVisible();
  // El servidor sí la publicó: el aviso manda a mirar y no habla de «No pudimos publicar».
  await expect(page.getByText("No pudimos publicar")).toHaveCount(0);
  await expect.poll(async () => (await postsWith(word)).length, { timeout: 15_000 }).toBe(1);
  await expect.poll(() => textOf(title)).toBe(`Portfolio ${word}`);
  await restore();
});

test("editar sin red conserva los cambios y se puede volver a guardar", async ({ page, consoleErrors }) => {
  test.slow();
  const word = token();
  const { publish } = await fillNewPost(page, word);
  await publish.click();
  await expect(page.getByRole("heading", { level: 1, name: `Portfolio ${word}` })).toBeVisible();

  await page.getByRole("link", { name: "Editar" }).click();
  await page.waitForURL(/\/editar$/);
  const title = page.getByRole("textbox", { name: /^Título/ });
  await title.fill(`Portfolio ${word} editado`);
  const save = page.getByRole("button", { name: "Guardar cambios" });
  await expect(save).not.toHaveAttribute("aria-disabled");

  const restore = await cutNetwork(page, consoleErrors);
  await save.click();
  const alert = page.getByRole("alert").filter({ hasText: SAVE_FAILED });
  await expect(alert).toBeVisible();
  await expect(alert).toBeFocused();
  await expect.poll(() => textOf(title)).toBe(`Portfolio ${word} editado`);
  // Sigue habiendo algo para guardar: el botón no queda en «sin cambios» tras el fallo.
  await expect(save).not.toHaveAttribute("aria-disabled");

  await restore();
  await save.click();
  await expect(page.getByRole("heading", { level: 1, name: `Portfolio ${word} editado` })).toBeVisible();
});
