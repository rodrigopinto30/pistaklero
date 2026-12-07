import { admin, expect, expectNoA11yViolations, expectToast, seedCandidate, signIn, test, uniqueEmail } from "./support/fixtures";

test("a quien ya tenía cuenta se le pide el área de trabajo, y la elige en el perfil (hasta 3)", async ({ page }) => {
  const email = uniqueEmail("sin-area");
  const userId = await seedCandidate(email, "Olga Antigua");
  // Lo mismo que hace la migración con quienes ya estaban sin área.
  await admin.from("notifications").insert({ user_id: userId, kind: "complete_profile", data: { field: "areas" }, group_key: "complete_profile:areas" });
  await signIn(page, email, "/es/notificaciones");
  // Al verla queda leída (esperamos a que termine antes de seguir).
  await expect.poll(async () => (await admin.from("notifications").select("read_at").eq("user_id", userId).eq("kind", "complete_profile").single()).data?.read_at).not.toBeNull();
  await page.getByRole("link", { name: "Completá tu perfil: elegí tu área de trabajo." }).click();
  await page.waitForURL("/es/perfil");

  const section = page.getByRole("region", { name: "Área de trabajo" });
  await expect(section.getByText("Todavía no elegiste tu área de trabajo.", { exact: false })).toBeVisible();
  await section.getByLabel("RR. HH.").check();
  await section.getByLabel("Legal").check();
  await section.getByLabel("Datos y analítica").check();
  // Con 3 elegidas, las demás quedan deshabilitadas.
  await expect(section.getByLabel("Diseño")).toBeDisabled();
  await expectNoA11yViolations(page);
  await section.getByRole("button", { name: "Guardar" }).click();
  await expectToast(page, "Cambios guardados.");

  await expect.poll(async () => (await admin.from("candidates").select("areas").eq("user_id", userId).single()).data?.areas).toEqual(["data", "hr", "legal"]);
  await page.reload();
  await expect(section.getByText("Todavía no elegiste tu área de trabajo.", { exact: false })).toBeHidden();
  await expect(section.getByLabel("Legal")).toBeChecked();
});
