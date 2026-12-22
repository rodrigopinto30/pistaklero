import { admin, clickWhenReady, expect, expectNoA11yViolations, onboardAsCandidate, onboardAsCompany, signIn, test, uniqueEmail, userIdOf } from "./support/fixtures";

test("la campana avisa y lleva a las notificaciones", async ({ page, browser }) => {
  const title = `Aviso de me gusta ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

  // La autora publica.
  await signIn(page, uniqueEmail("autora-avisos"));
  await onboardAsCandidate(page, "Nora Notifica");
  await expect(page.getByRole("link", { name: "Notificaciones", exact: true })).toBeVisible();
  await page.goto("/es/publicaciones/nueva");
  await page.getByRole("textbox", { name: /^Título/ }).fill(title);
  await page.getByRole("textbox", { name: /^Texto/ }).fill("Un consejo para probar que los me gusta avisan.");
  await page.getByRole("button", { name: "Publicar" }).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();

  // Otra persona le da me gusta.
  const reader = await (await browser.newContext()).newPage();
  await signIn(reader, uniqueEmail("lectora-avisos"));
  await onboardAsCandidate(reader, "Lía Lectora");
  await reader.goto(`/es/publicaciones?q=${encodeURIComponent(title)}`);
  await clickWhenReady(reader.getByRole("article").filter({ hasText: title }).getByRole("button", { name: new RegExp(`^Me gusta: ${title}`) }));

  // La campana lo cuenta (al recargar o al volver a la pestaña) y lleva a la sección.
  await page.reload();
  const bell = page.getByRole("link", { name: "Notificaciones: 1 sin leer" });
  await expect(bell).toBeVisible();
  await bell.click();
  await expect(page).toHaveURL("/es/notificaciones");
  await expect(page.getByText(`A alguien le gustó tu publicación «${title}».`)).toBeVisible();
  await expectNoA11yViolations(page);
  // Al abrirla quedan leídas: la campana vuelve a cero.
  await expect(page.getByRole("link", { name: "Notificaciones", exact: true })).toBeVisible();
  await page.getByText(`A alguien le gustó tu publicación «${title}».`).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
});

test("a las empresas se les avisa de las novedades en sus ofertas, y el aviso lleva a Mis ofertas", async ({ page }) => {
  const domain = `novedades-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.com`;
  await signIn(page, uniqueEmail("rrhh", domain));
  await onboardAsCompany(page, "Novedades SA", domain);
  // Lo mismo que hace la migración con las empresas que ya tenían ofertas.
  await admin.from("notifications").insert({ user_id: await userIdOf(page), kind: "feature_announcement", data: { feature: "job_schedule" }, group_key: "feature_announcement:job_schedule" });

  await page.goto("/es/notificaciones");
  const notice = page.getByRole("link", { name: "Novedad para tus ofertas: ahora podés indicar el horario y la zona horaria" });
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("elegir entre todos los países y marcar «Contractor»");
  await expectNoA11yViolations(page);
  await notice.click();
  await expect(page).toHaveURL("/es/panel/ofertas");

  // Un aviso de novedades que este código no conoce igual se muestra, sin romper la página.
  await admin.from("notifications").insert({ user_id: await userIdOf(page), kind: "feature_announcement", data: { feature: "algo_futuro" }, group_key: "feature_announcement:algo_futuro" });
  await page.goto("/es/notificaciones");
  await expect(page.getByRole("link", { name: "Hay novedades en Pistaklero." })).toBeVisible();
});

// Marcar como leídas es una ruta (no una Server Action): una acción en segundo plano que sale justo antes de hacer clic en
// un aviso iba a la página nueva, que no la conoce («An unexpected response…»). La ruta pide sesión y mismo origen.
test("marcar como leídas: sin sesión da 401 y desde otro sitio, 403", async ({ request }) => {
  const own = await request.post("/api/me/notifications/read", { headers: { origin: "http://127.0.0.1:3000" } });
  expect(own.status()).toBe(401);
  const foreign = await request.post("/api/me/notifications/read", { headers: { origin: "https://sitio-malo.example" } });
  expect(foreign.status()).toBe(403);
});
