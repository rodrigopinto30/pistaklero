import { admin, expect, expectNoA11yViolations, signInAsReadyCandidate, test, userIdOf } from "./support/fixtures";

const SVG = (w: number, h: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#3b82f6"/></svg>`;

// Como en las redes sociales: la foto y la portada se amplían al hacer clic, y se cierran con Esc, con la ✕ o tocando afuera.
test("la foto y la portada del perfil se amplían y se cierran con Esc, con la ✕ o tocando afuera", async ({ page }) => {
  await page.route("**/storage/v1/object/public/avatars/**", (route) => route.fulfill({ contentType: "image/svg+xml", body: SVG(256, 256) }));
  await page.route("**/storage/v1/object/public/candidate-covers/**", (route) => route.fulfill({ contentType: "image/svg+xml", body: SVG(1200, 800) }));

  await signInAsReadyCandidate(page, "Vera Visor");
  const userId = await userIdOf(page);
  const name = `${"b".repeat(32)}.webp`;
  const photo = await admin.from("people").update({ avatar_path: `${userId}/${name}` }).eq("user_id", userId);
  if (photo.error) throw photo.error;
  const { data: candidate, error } = await admin
    .from("candidates")
    .update({ cover_path: `${userId}/${name}`, visibility: "public" })
    .eq("user_id", userId)
    .select("slug")
    .single();
  if (error) throw error;

  await page.goto(`/es/p/${candidate.slug}`);
  const openPhoto = page.getByRole("button", { name: "Ver en grande: Foto de perfil de Vera Visor" });
  const photoDialog = page.getByRole("dialog", { name: "Foto de perfil de Vera Visor" });

  // Con el teclado: se abre, el foco queda en "Cerrar" y Esc la cierra devolviendo el foco a la foto.
  await openPhoto.focus();
  await page.keyboard.press("Enter");
  await expect(photoDialog).toBeVisible();
  await expect(photoDialog.getByRole("img", { name: "Foto de perfil de Vera Visor" })).toBeVisible();
  await expect(photoDialog.getByRole("button", { name: "Cerrar" })).toBeFocused();
  await expectNoA11yViolations(page);
  await page.keyboard.press("Escape");
  await expect(photoDialog).toBeHidden();
  await expect(openPhoto).toBeFocused();

  // Con el mouse: la ✕ la cierra.
  await openPhoto.click();
  await photoDialog.getByRole("button", { name: "Cerrar" }).click();
  await expect(photoDialog).toBeHidden();

  // La portada: tocar afuera (el fondo oscuro) la cierra; tocar la imagen, no.
  await page.getByRole("button", { name: "Ver en grande: Portada de Vera Visor" }).click();
  const coverDialog = page.getByRole("dialog", { name: "Portada de Vera Visor" });
  await expect(coverDialog).toBeVisible();
  await coverDialog.getByRole("img").click();
  await expect(coverDialog).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(coverDialog).toBeHidden();
});
