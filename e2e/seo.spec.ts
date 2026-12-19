import { expect, jobSlug, seedCandidate, seedCompanyWithJobs, signIn, test, uniqueEmail } from "./support/fixtures";

test("robots.txt apunta al sitemap y bloquea las páginas privadas", async ({ request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /api/");
  expect(robots).toContain("Disallow: /es/panel");
  expect(robots).toMatch(/Sitemap: .*\/sitemap\.xml/);
});

test("el sitemap no lista los detalles (son solo con sesión) y, con sesión, la oferta lleva hreflang y JobPosting", async ({ page, request }) => {
  const title = `SEO ${Date.now().toString(36)} </script><b>`;
  await seedCompanyWithJobs("Indexable", [{ title }]);
  const slug = await jobSlug(title);

  // El detalle de una oferta solo se ve con sesión: un buscador solo vería el ingreso, así que no va al mapa del sitio.
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).not.toContain(`/es/empleos/${slug}`);
  expect(sitemap).toContain("/es/empresas</loc>");

  const email = uniqueEmail("seo");
  await seedCandidate(email);
  await signIn(page, email);
  // HTML del servidor, con la sesión de la persona.
  const html = await (await page.request.get(`/es/empleos/${slug}`)).text();
  expect(html).toContain(`<link rel="canonical" href="http://127.0.0.1:3000/es/empleos/${slug}"/>`);
  expect(html).toContain(`hrefLang="en" href="http://127.0.0.1:3000/en/jobs/${slug}"`);
  const match = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/);
  expect(match).not.toBeNull();
  const ld = JSON.parse(match![1]!);
  expect(ld).toMatchObject({ "@type": "JobPosting", title, hiringOrganization: { name: "Indexable" }, jobLocationType: "TELECOMMUTE" });
  expect(ld.baseSalary.value).toMatchObject({ minValue: 1000, maxValue: 1500, unitText: "MONTH" });
  // El título con "</script>" no rompe la etiqueta: queda escapado.
  expect(match![1]).not.toContain("</script>");
});
