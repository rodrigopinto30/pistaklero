import {
  admin,
  expect,
  expectNoA11yViolations,
  onboardAsCompany,
  publishJobFor,
  seedCandidate,
  seedOldApplication,
  signIn,
  test,
  uniqueEmail,
} from "./support/fixtures";

/*
 * La empresa filtra a quienes se postularon: tilda requisitos de la oferta (y otros filtros) y la lista
 * se achica al instante. Cada tarjeta dice cuántos requisitos cumple y dónde aparecen en el perfil.
 */
test("filtrar postulantes por requisitos, CV, disponibilidad, salario y respuestas", async ({ browser }) => {
  const companyName = `Filtros ${Date.now()}`;
  const domain = `filtros-${Date.now()}${Math.random().toString(36).slice(2, 6)}.com`;
  const recruiter = await (await browser.newContext()).newPage();
  await signIn(recruiter, uniqueEmail("rrhh", domain));
  await onboardAsCompany(recruiter, companyName, domain);
  const job = await publishJobFor(companyName, `Soporte ${Date.now().toString(36)}`);
  await admin.from("job_requirements").insert([
    { job_id: job.id, position: 1, name: "Python", years: 3 },
    { job_id: job.id, position: 2, name: "Inglés" },
    { job_id: job.id, position: 3, name: "Atención al cliente" },
  ]);
  const { data: question } = await admin
    .from("job_questions")
    .insert({ job_id: job.id, position: 1, type: "single_choice" as const, prompt: "¿Tenés auto?", options: ["Sí", "No"] })
    .select("id")
    .single();

  // Lía cumple todo; Teo solo atención al cliente.
  const lia = await seedCandidate(uniqueEmail("lia"), "Lía Torres");
  const teo = await seedCandidate(uniqueEmail("teo"), "Teo Ruiz");
  const { data: python } = await admin.from("skills").select("id").eq("slug", "python").single();
  await admin.from("candidate_skills").insert({ candidate_id: lia, skill_id: python!.id });
  await admin.from("candidates").update({ languages: [{ code: "en", level: "professional_working" }], availability: "immediate" }).eq("user_id", lia);
  await admin.from("candidates").update({ availability: "two_weeks" }).eq("user_id", teo);
  await admin.from("candidate_experiences").insert([
    { candidate_id: lia, title: "Soporte", company_name: "Acme", description: "Atención al cliente en inglés.", start_date: "2024-01-01" },
    { candidate_id: teo, title: "Cajero", company_name: "Súper", description: "Atención al cliente todos los días.", start_date: "2023-01-01" },
  ]);
  await admin.from("candidate_salary_expectations").insert({ candidate_id: lia, amount: 1200, currency: "USD", period: "month", basis: "gross", visibility: "applied_companies" });
  for (const [candidate, option] of [
    [lia, 0],
    [teo, 1],
  ] as const) {
    await seedOldApplication(job.id, candidate, 0);
    // Ya vistas: así no cambian de pestaña mientras la empresa filtra.
    await admin.from("applications").update({ status: "viewed" }).eq("job_id", job.id).eq("candidate_id", candidate);
    const { data: application } = await admin.from("applications").select("id").eq("job_id", job.id).eq("candidate_id", candidate).single();
    await admin.from("application_answers").insert({ application_id: application!.id, question_id: question!.id, answer_option: option });
    if (candidate === lia) {
      const path = `${lia}/${"a".repeat(32)}.pdf`;
      await admin.storage.from("cvs").upload(path, Buffer.from("%PDF-1.4"), { contentType: "application/pdf" });
      await admin.from("application_cvs").insert({ application_id: application!.id, path, file_name: "CV Lía.pdf" });
    }
  }

  await recruiter.goto(`/es/panel/ofertas/${job.id}/postulantes?estado=viewed`);
  const list = recruiter.getByRole("listitem").filter({ has: recruiter.getByRole("heading", { level: 2 }) });
  const card = (name: string) => list.filter({ has: recruiter.getByRole("heading", { name }) });
  await expect(list).toHaveCount(2);

  // Cada tarjeta dice qué cumple y dónde.
  await expect(card("Lía Torres")).toContainText("Cumple 3 de 3 requisitos");
  await expect(card("Lía Torres")).toContainText("Python · 3+ años: en habilidades");
  await expect(card("Lía Torres")).toContainText("Inglés: en idiomas");
  await expect(card("Teo Ruiz")).toContainText("Cumple 1 de 3 requisitos");
  await expect(card("Teo Ruiz")).toContainText("Atención al cliente: en su experiencia");
  await expect(card("Teo Ruiz")).toContainText("Python · 3+ años: no aparece");

  const filters = recruiter.getByRole("region", { name: "Filtrar postulantes" });
  const requirements = filters.getByRole("group", { name: "Requisitos de la oferta" });
  await expect(requirements.getByRole("checkbox", { name: "Atención al cliente (2)" })).toBeVisible();
  await expectNoA11yViolations(recruiter);

  // Tildar un requisito achica la lista al instante (y queda en la dirección).
  await requirements.getByRole("checkbox", { name: "Python · 3+ años (1)" }).check();
  await expect(list).toHaveCount(1);
  await expect(card("Lía Torres")).toBeVisible();
  await expect(recruiter.getByRole("status").filter({ hasText: "Mostrando 1 de 2 en esta pestaña" })).toBeVisible();
  await expect(recruiter).toHaveURL(/requisitos=1/);
  await expect(recruiter.getByRole("link", { name: "Vistas 1" })).toHaveAttribute("aria-current", "page");
  await expect(recruiter.getByRole("link", { name: "Nuevas 0" })).toHaveAttribute("href", /requisitos=1/);
  await expectNoA11yViolations(recruiter);

  // Al limpiar, vuelven todos; cada filtro extra también filtra.
  await filters.getByRole("button", { name: "Limpiar filtros" }).click();
  await expect(list).toHaveCount(2);
  await filters.getByRole("checkbox", { name: "Con CV adjunto (1)" }).check();
  await expect(list).toHaveCount(1);
  await filters.getByRole("checkbox", { name: "Con CV adjunto (1)" }).uncheck();
  await filters.getByRole("checkbox", { name: "Disponibilidad inmediata (1)" }).check();
  await expect(card("Teo Ruiz")).toHaveCount(0);
  await filters.getByRole("checkbox", { name: "Disponibilidad inmediata (1)" }).uncheck();
  await filters.getByRole("checkbox", { name: "Expectativa dentro del rango (1)" }).check();
  await expect(list).toHaveCount(1);
  await filters.getByRole("checkbox", { name: "Expectativa dentro del rango (1)" }).uncheck();
  await filters.getByRole("combobox", { name: "¿Tenés auto?" }).selectOption({ label: "No (1)" });
  await expect(list).toHaveCount(1);
  await expect(card("Teo Ruiz")).toBeVisible();

  // Si nadie cumple, se avisa y se puede limpiar desde ahí.
  await requirements.getByRole("checkbox", { name: "Inglés (1)" }).check();
  await expect(list).toHaveCount(0);
  await expect(recruiter.getByText("Nadie en esta pestaña cumple con todos los filtros elegidos.")).toBeVisible();

  // Los filtros sobreviven a recargar la página.
  await recruiter.reload();
  await expect(requirements.getByRole("checkbox", { name: "Inglés (1)" })).toBeChecked();
  await expect(filters.getByRole("combobox", { name: "¿Tenés auto?" })).toHaveValue("1");
  await expect(list).toHaveCount(0);

  // En el celular el panel se pliega detrás del botón "Filtros" (con cuántos hay puestos).
  await recruiter.setViewportSize({ width: 390, height: 844 });
  const toggle = recruiter.getByRole("button", { name: "Filtros 2 filtros aplicados" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(filters).toBeHidden();
  await toggle.click();
  await expect(filters).toBeVisible();
  await expectNoA11yViolations(recruiter);
});
