import { admin, expect, expectNoA11yViolations, signInAsReadyCandidate, test, userIdOf } from "./support/fixtures";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#888"/></svg>';

// Las imágenes muestran su descripción al pasar el mouse y al enfocarlas (WCAG 1.4.13).
test("las imágenes muestran su descripción: con el mouse, con el teclado y se cierra con Esc", async ({ page }) => {
  await page.route("https://media.giphy.com/**", (route) => route.fulfill({ contentType: "image/svg+xml", body: SVG }));
  await page.route("**/storage/v1/object/public/avatars/**", (route) => route.fulfill({ contentType: "image/svg+xml", body: SVG }));

  await signInAsReadyCandidate(page, "Tina Tooltip");
  const userId = await userIdOf(page);
  // Una foto cualquiera (el archivo lo sirve la ruta de arriba); el nombre sigue el formato de la base.
  const photo = await admin.from("people").update({ avatar_path: `${userId}/${"a".repeat(32)}.webp` }).eq("user_id", userId);
  if (photo.error) throw photo.error;
  const slug = `tooltip${Date.now().toString(36)}`;
  const { error } = await admin.from("posts").insert({
    author_id: userId,
    slug,
    title: `Con un GIF ${slug}`,
    body: "Un texto con un GIF.\n\n![Gato bailando](https://media.giphy.com/media/abc123/giphy.gif)",
  });
  if (error) throw error;

  await page.goto(`/es/publicaciones/${slug}`);
  const gif = page.getByRole("img", { name: "Gato bailando" });
  const tooltip = page.getByText("Gato bailando", { exact: true });

  // Con el mouse aparece, y se puede pasar por encima sin que se vaya.
  await gif.hover();
  await expect(tooltip).toBeVisible();
  await tooltip.hover();
  await expect(tooltip).toBeVisible();
  // Esc lo cierra sin mover el mouse.
  await page.keyboard.press("Escape");
  await expect(tooltip).toBeHidden();
  await page.mouse.move(0, 0);

  // Con el teclado: la imagen se puede enfocar y también lo muestra.
  await gif.focus();
  await expect(tooltip).toBeVisible();
  await expectNoA11yViolations(page);
  await page.keyboard.press("Escape");
  await expect(tooltip).toBeHidden();

  // En la tarjeta del listado, la foto dice de quién es y el clic igual abre la publicación.
  await page.goto(`/es/publicaciones?q=${slug}`);
  const card = page.getByRole("article").filter({ hasText: slug });
  const avatar = card.locator("[data-image-tooltip]").first();
  await avatar.hover();
  await expect(page.getByText("Foto de perfil de Tina Tooltip", { exact: true })).toBeVisible();
  await avatar.click();
  await page.waitForURL(`/es/publicaciones/${slug}`);
});
