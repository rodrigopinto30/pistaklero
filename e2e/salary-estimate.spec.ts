import { admin, expect, expectNoA11yViolations, seedCompanyWithJobs, signInAsReader, test } from "./support/fixtures";

// Si una oferta no publica el salario, se muestra una referencia de Pistaklero con ofertas parecidas.
test("una oferta sin salario muestra la referencia de ofertas parecidas", async ({ page }) => {
  const run = Date.now().toString(36);
  // Un puesto con nombre al azar, para no parecerse a las ofertas de otros tests (ni de un reintento):
  // con la hora, dos corridas empiezan igual y los títulos se parecen.
  const token = () => Math.random().toString(36).slice(2, 10);
  const title = `Puesto ${token()}${token()}`;
  await seedCompanyWithJobs(`Uno ${run}`, [{ title, salary: [900, 1100] }, { title: `${title} Sr`, salary: [1100, 1300] }]);
  const companyId = await seedCompanyWithJobs(`Dos ${run}`, [{ title, salary: [1300, 1500] }, { title, salary: [1500, 1700] }]);

  // Sin salario.
  const { data: job, error } = await admin
    .from("jobs")
    .insert({
      company_id: companyId,
      title: `${title} BI`,
      description: "Oferta sin salario publicado.",
      language: "es",
      seniority: "junior",
      employment_type: "full_time",
      work_mode: "remote",
      valid_through: new Date(Date.now() + 30 * 86_400_000).toISOString(),
      status: "published",
    })
    .select("slug")
    .single();
  if (error) throw error;

  // Con 4 parecidas de 2 empresas todavía no alcanza.
  await signInAsReader(page, `/es/empleos/${job.slug}`);
  await expect(page.getByText("Salario a convenir")).toBeVisible();
  await expect(page.getByRole("region", { name: "Referencia Pistaklero" })).toHaveCount(0);

  // Con 5 de 3 empresas, sí: puntos medios 1.000, 1.200, 1.400, 1.600 y 1.800.
  await seedCompanyWithJobs(`Tres ${run}`, [{ title, salary: [1700, 1900] }]);
  await page.reload();
  const estimate = page.getByRole("region", { name: "Referencia Pistaklero" });
  await expect(estimate).toContainText(/Ofertas parecidas pagan entre 1200\s*US\$ y 1600\s*US\$/);
  await expect(estimate).toContainText(/USD · por mes · bruto · la del medio, 1400\s*US\$/);
  await expect(estimate).toContainText("Lo calculamos con 5 ofertas Junior parecidas de los últimos 12 meses.");
  await expect(estimate).toContainText("no lo que ofrece esta empresa");
  await expectNoA11yViolations(page);
});
