import { admin, expect, expectToast, onboardAsCompany, publishJobFor, signIn, signInAsAdmin, test, uniqueEmail } from "./support/fixtures";

/*
 * Tras guardar, React 19 reinicia el formulario: un <select> sin estado volvía a la opción con la que se
 * había montado y no a la recién guardada. Se veía el nivel anterior y el próximo guardado (de otro dato,
 * como el nombre) lo escribía de nuevo, pisando el cambio. Acá se cambian los selectores, se guarda y se
 * comprueba que la pantalla y la base siguen mostrando lo guardado, también después de otro guardado.
 */

type Page = import("@playwright/test").Page;

async function cambiarYGuardar(page: Page, jobId: string, titulo: string) {
  const form = page.getByRole("main");
  const guardar = form.getByRole("button", { name: "Guardar cambios" });
  await form.getByLabel(/^Seniority/).selectOption("senior");
  await form.getByLabel(/^Idioma de la oferta/).selectOption("en");
  await form.getByLabel(/^Tipo de contrato/).selectOption("contract");
  await guardar.click();
  await expectToast(page, "Oferta guardada.");

  // La pantalla sigue mostrando lo recién guardado (no vuelve a lo anterior).
  await expect(form.getByLabel(/^Seniority/)).toHaveValue("senior");
  await expect(form.getByLabel(/^Idioma de la oferta/)).toHaveValue("en");
  await expect(form.getByLabel(/^Tipo de contrato/)).toHaveValue("contract");
  await expect(guardar).toHaveAttribute("aria-disabled", "true");

  // Un segundo guardado, de otro dato, no pisa los selectores.
  await form.getByLabel(/^Puesto/).fill(titulo);
  await expect(guardar).not.toHaveAttribute("aria-disabled");
  await guardar.click();
  // El aviso del primer guardado puede seguir a la vista: se espera a que este también termine.
  await expect(guardar).toHaveAttribute("aria-disabled", "true");
  await expect(form.getByLabel(/^Puesto/)).toHaveValue(titulo);
  const { data } = await admin.from("jobs").select("title, seniority, language, employment_type").eq("id", jobId).single();
  expect(data).toEqual({ title: titulo, seniority: "senior", language: "en", employment_type: "contract" });
  await expect(form.getByLabel(/^Seniority/)).toHaveValue("senior");

  // Y al volver a abrirla sigue igual.
  await page.goto(`/es/panel/ofertas/${jobId}/editar`);
  await expect(form.getByLabel(/^Seniority/)).toHaveValue("senior");
  await expect(form.getByLabel(/^Idioma de la oferta/)).toHaveValue("en");
}

test("oferta importada: los selectores muestran lo guardado y no se pisan en el guardado siguiente", async ({ page }) => {
  test.slow();
  const run = Date.now().toString(36);
  const { data: official } = await admin.rpc("official_company_id");
  const { data: job } = await admin
    .from("jobs")
    .insert({
      company_id: official!,
      source: "imported",
      external_provider: "manual",
      external_employer: true,
      employer_name: `Origen ${run}`,
      external_url: `https://origen-${run}.com/1`,
      title: `Importada ${run}`,
      summary: "Responder consultas de clientes por chat y por correo.",
      language: "es",
      seniority: "junior",
      employment_type: "full_time",
      work_mode: "remote",
      status: "published",
      valid_through: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    })
    .select("id")
    .single();
  await signInAsAdmin(page);
  await page.goto(`/es/panel/ofertas/${job!.id}/editar`);
  await cambiarYGuardar(page, job!.id, `Importada ${run} (corregida)`);
});

test("oferta de empresa: los selectores muestran lo guardado y no se pisan en el guardado siguiente", async ({ page }) => {
  test.slow();
  const run = Date.now().toString(36);
  const domain = `sel-${run}.com`;
  await signIn(page, uniqueEmail("rrhh", domain));
  await onboardAsCompany(page, `Sel ${run}`, domain);
  const job = await publishJobFor(`Sel ${run}`, `Con selectores ${run}`);
  await page.goto(`/es/panel/ofertas/${job.id}/editar`);
  await cambiarYGuardar(page, job.id, `Con selectores ${run} (corregida)`);
});
