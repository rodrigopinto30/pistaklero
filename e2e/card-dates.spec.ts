import { admin, expect, seedCandidate, seedCompanyWithJobs, signInAsReader, test, uniqueEmail, waitForHydration } from "./support/fixtures";
import type { Page } from "@playwright/test";

// La antigüedad de una tarjeta («hace 2 días») es solo con sesión: quien no ingresó no la ve en las tarjetas de
// empleos ni en las de publicaciones, en ninguna pantalla donde aparezcan. Con sesión, la misma tarjeta la muestra.

const token = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** Una empresa con una oferta y una publicación suya, más una publicación de una candidata (datos únicos por corrida). */
async function seed() {
  const word = `zf${token()}`;
  const companyId = await seedCompanyWithJobs(`Fechas ${word} SA`, [{ title: `${word} Oferta` }]);
  const [{ data: company }, { data: member }, authorId] = await Promise.all([
    admin.from("companies").select("slug").eq("id", companyId).single(),
    admin.from("company_members").select("user_id").eq("company_id", companyId).single(),
    seedCandidate(uniqueEmail("autora")),
  ]);
  // La reclutadora del helper no tiene nombre cargado y una publicación necesita a su autora en `people`.
  await admin.from("people").insert({ user_id: member!.user_id, first_name: "Rita", last_name: "Reclutadora" });
  const posts = [
    { author_id: authorId, slug: `fechas-${word}-a`, title: `${word} Consejo de una candidata`, body: "Un cuerpo con suficiente texto para publicar." },
    { author_id: member!.user_id, slug: `fechas-${word}-b`, title: `${word} Novedad de la empresa`, body: "Un cuerpo con suficiente texto para publicar." },
  ];
  const { error } = await admin.from("posts").insert(posts);
  if (error) throw error;
  return { word, companySlug: company!.slug };
}

let seeded: ReturnType<typeof seed> | undefined;
const data = () => (seeded ??= seed());

test.setTimeout(120_000);

/**
 * Cada pantalla con tarjetas, y la tarjeta que se mira en ella. La página de una empresa es solo con sesión:
 * un visitante ve la invitación a ingresar y ninguna tarjeta (`guest: false`).
 */
async function screens() {
  const { word, companySlug } = await data();
  return [
    { name: "Empleos", url: `/es?q=${word}`, card: `${word} Oferta`, guest: true },
    { name: "Publicaciones", url: `/es/posts?q=${word}`, card: `${word} Consejo`, guest: true },
    { name: "Ofertas de la empresa", url: `/es/companies/${companySlug}?tab=jobs`, card: `${word} Oferta`, guest: false },
    { name: "Publicaciones de la empresa", url: `/es/companies/${companySlug}?tab=posts`, card: `${word} Novedad`, guest: false },
  ];
}

const card = (page: Page, title: string) => page.getByRole("article").filter({ hasText: title });
/** «este minuto», «hace 3 horas», «ayer»…: cualquier forma de decir cuánto hace. */
const AGO = /este minuto|\bhace\b|\bhoy\b|\bayer\b|\bahora\b/i;

test("un visitante no ve la antigüedad en las tarjetas de empleos ni de publicaciones", async ({ page }) => {
  for (const screen of await screens()) {
    await page.goto(screen.url);
    await waitForHydration(page);
    if (!screen.guest) {
      await expect(page.getByRole("status").filter({ hasText: "para ver esta empresa" }), screen.name).toBeVisible();
      await expect(page.getByRole("article"), screen.name).toHaveCount(0);
      continue;
    }
    // La tarjeta está (no es un vacío que pasa por casualidad) y no trae ninguna fecha.
    await expect(card(page, screen.card), screen.name).toBeVisible();
    await expect(card(page, screen.card).locator("time"), screen.name).toHaveCount(0);
    await expect(card(page, screen.card), screen.name).not.toContainText(AGO);
    // Tampoco llega en la página (no está solo oculta): ni la etiqueta `<time>` ni los campos de fecha que viajarían
    // si alguien le pasara el empleo o la publicación a un componente de cliente.
    const html = await page.content();
    expect(html, screen.name).not.toContain("<time");
    expect(html, screen.name).not.toContain("published_at");
    expect(html, screen.name).not.toContain("created_at");
  }
});

test("con sesión, las mismas tarjetas muestran la antigüedad", async ({ page }) => {
  await signInAsReader(page);
  for (const screen of await screens()) {
    await page.goto(screen.url);
    await waitForHydration(page);
    const time = card(page, screen.card).locator("time");
    await expect(time, screen.name).toHaveCount(1);
    await expect(time, screen.name).toHaveText(AGO);
  }
});
