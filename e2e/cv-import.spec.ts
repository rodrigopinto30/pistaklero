import { PDFDocument } from "pdf-lib";
import { admin, expect, expectNoA11yViolations, expectToast, onboardAsCandidate, signIn, signInAsReadyCandidate, test, uniqueEmail } from "./support/fixtures";

/*
 * "Completar con mi CV". Claude no se llama en los tests: el servidor de desarrollo se levanta con
 * CV_IMPORT_FAKE=e2e/fixtures/cv-extraction.json y devuelve esa lectura (4 experiencias, idiomas,
 * habilidades…). Sin esa variable (ni la clave de la API), el botón no aparece y estos tests se saltean.
 */
async function pdf(pages: number) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage();
  return { name: "cv.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) };
}

test("en el alta, el CV completa todo el formulario y se revisa antes de finalizar", async ({ page }) => {
  await signIn(page, uniqueEmail("cvalta"));
  await onboardAsCandidate(page, "Cami Curriculum", { finishSetup: false });
  const card = page.getByRole("region", { name: "Completá con tu CV" });
  test.skip((await card.count()) === 0, "El servidor no tiene CV_IMPORT_FAKE ni ANTHROPIC_API_KEY.");
  await expectNoA11yViolations(page);

  // Sin archivo, o con uno que no cumple, el botón queda desactivado y se dice por qué.
  const input = card.getByLabel(/Tu CV en PDF/);
  const button = card.getByRole("button", { name: "Completar con mi CV" });
  await expect(button).toBeDisabled();
  // Un archivo que no es PDF se rechaza por su contenido, aunque se llame .pdf.
  await input.setInputFiles({ name: "cv.pdf", mimeType: "application/pdf", buffer: Buffer.from("hola") });
  await expect(input).toHaveAccessibleDescription(/El archivo tiene que ser un PDF\./);
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await expect(button).toBeDisabled();
  // Más de 10 páginas no es un CV (y cada página cuesta al leerla).
  await input.setInputFiles(await pdf(11));
  await expect(input).toHaveAccessibleDescription(/El PDF tiene más de 10 páginas\./);
  await expect(button).toBeDisabled();
  await expectNoA11yViolations(page);

  await input.setInputFiles(await pdf(2));
  await expect(input).not.toHaveAttribute("aria-invalid");
  await button.click();
  await expect(card.getByRole("status")).toContainText("Completamos el formulario con tu CV");

  const basics = page.getByRole("region", { name: "Datos básicos" });
  await expect(basics.getByLabel(/Titular/)).toHaveValue("Desarrolladora Full Stack · React y Node.js");
  await expect(basics.getByRole("combobox", { name: /País/ })).toHaveValue("Argentina");
  await expect(basics.getByRole("combobox", { name: "Idioma 2", exact: true })).toHaveValue("Inglés");
  await expect(basics.getByLabel("Nivel del idioma 2")).toHaveValue("full_professional");
  await expect(basics.getByLabel(/GitHub/)).toHaveValue("https://github.com/cvprueba");
  // Las 4 experiencias, cada una con sus fechas; la actual, con "Fin" deshabilitado.
  const experience = page.getByRole("region", { name: "Experiencia" });
  await expect(experience.getByRole("group")).toHaveCount(4);
  const first = experience.getByRole("group", { name: "Ítem 1" });
  await expect(first.getByLabel(/Puesto/)).toHaveValue("Desarrolladora Full Stack");
  await expect(first.getByLabel(/Inicio/)).toHaveValue("01/04/2023");
  await expect(first.getByLabel(/Fin/)).toBeDisabled();
  await expect(experience.getByRole("group", { name: "Ítem 4" }).getByLabel(/Empresa/)).toHaveValue("Municipio Cuatro");
  await expect(page.getByRole("region", { name: "Certificaciones" }).getByRole("group")).toHaveCount(1);
  // El logro, con dónde se logró (lo eligió Claude entre las opciones).
  const achievement = page.getByRole("region", { name: "Logros" }).getByRole("group", { name: "Ítem 1" });
  await expect(achievement.getByLabel(/^Título/)).toHaveValue("Primer puesto en la Hackatón Ciudad Abierta");
  await expect(achievement.getByRole("combobox", { name: /Dónde/ })).toHaveValue("hackathon");
  await expect(achievement.getByLabel(/^Resultado/)).toHaveValue("Primer puesto entre 40 equipos");
  // Solo las habilidades del catálogo ("Cobol antiguo" no está).
  const skills = page.getByRole("region", { name: "Habilidades" }).getByRole("list", { name: /elegid/i });
  await expect(skills.getByRole("listitem")).toHaveText([/React/, /TypeScript/]);
  await expectNoA11yViolations(page);

  // El curso no tiene fecha de inicio en el CV: el formulario lo pide antes de guardar.
  await page.getByRole("main").getByRole("button", { name: "Finalizar registro" }).click();
  const course = page.getByRole("region", { name: "Formación" }).getByRole("group", { name: "Ítem 2" });
  await expect(course.getByLabel(/Inicio/)).toHaveAttribute("aria-invalid", "true");
  await course.getByLabel(/Inicio/).fill("01/03/2020");
  await course.getByLabel(/Lo estoy cursando/).check();
  await page.getByRole("main").getByRole("button", { name: "Finalizar registro" }).click();

  await expectToast(page, "Tu perfil ya está en Pistaklero");
  await page.getByRole("dialog", { name: "¿Qué esperás de una empresa?" }).getByRole("button", { name: "Completar más tarde" }).click();
  const saved = page.getByRole("region", { name: "Experiencia" });
  for (const title of ["Desarrolladora Full Stack", "Desarrolladora Frontend", "Desarrolladora Junior", "Pasante de sistemas"]) {
    await expect(saved.getByRole("heading", { name: title, exact: true })).toBeVisible();
  }
  await expect(page.getByRole("region", { name: "Certificaciones" }).getByRole("heading", { name: "AWS Cloud Practitioner" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Logros" }).getByRole("heading", { name: "Primer puesto en la Hackatón Ciudad Abierta" })).toBeVisible();
});

test("en el perfil, el CV agrega solo lo que falta y se elige qué", async ({ page }) => {
  const userId = await signInAsReadyCandidate(page, "Pato Perfilado");
  await admin.from("candidate_experiences").insert({ candidate_id: userId, title: "Desarrolladora Frontend", company_name: "Tienda Dos", start_date: "2021-02-01", end_date: "2023-03-01" });
  await page.goto("/es/perfil");
  const card = page.getByRole("region", { name: "Completá con tu CV" });
  test.skip((await card.count()) === 0, "El servidor no tiene CV_IMPORT_FAKE ni ANTHROPIC_API_KEY.");

  await card.getByLabel(/Tu CV en PDF/).setInputFiles(await pdf(1));
  // El aviso solo aclara el uso, sin nombrar a nadie (los proveedores están en Privacidad).
  await expect(card.getByText("Usamos tu CV para completar los campos. Solo lo guardamos si marcás la casilla.", { exact: false })).toBeVisible();
  // Guardarlo es una decisión explícita: la casilla viene desmarcada.
  const keep = card.getByRole("checkbox", { name: /Guardar este CV en mi perfil/ });
  await expect(keep).not.toBeChecked();
  await keep.check();
  await card.getByRole("button", { name: "Completar con mi CV" }).click();
  const review = card.getByRole("heading", { name: /Esto encontramos en tu CV/ });
  await expect(review).toBeFocused();
  await expect(card.getByRole("status")).toContainText("Guardamos tu CV en tu perfil.");
  await expect.poll(async () => (await admin.from("candidate_cvs").select("file_name").eq("candidate_id", userId).maybeSingle()).data?.file_name).toBe("cv.pdf");

  // El titular ya estaba ("Frontend Junior"): no se ofrece. La experiencia repetida tampoco.
  const basics = card.getByRole("group", { name: "Datos básicos" });
  await expect(basics.getByRole("checkbox", { name: /Titular/ })).toHaveCount(0);
  await expect(basics.getByRole("checkbox", { name: /Ciudad/ })).toBeChecked();
  const experience = card.getByRole("group", { name: "Experiencia" });
  await expect(experience.getByRole("checkbox")).toHaveCount(3);
  // Lo que no se puede cargar sin un dato queda deshabilitado, con el motivo.
  await expect(card.getByRole("group", { name: "Formación" }).getByRole("checkbox", { name: /Curso de accesibilidad web/ })).toBeDisabled();
  await expect(card.getByRole("group", { name: "Logros" }).getByRole("checkbox", { name: /Primer puesto en la Hackatón/ })).toBeChecked();
  // Se puede destildar lo que no se quiere.
  await experience.getByRole("checkbox", { name: /Pasante de sistemas/ }).uncheck();
  await expectNoA11yViolations(page);
  await card.getByRole("button", { name: "Agregar al perfil" }).click();
  await expectToast(page, "Agregamos lo de tu CV a tu perfil ✨");

  const saved = page.getByRole("region", { name: "Experiencia" });
  await expect(saved.getByRole("heading", { name: "Desarrolladora Full Stack", exact: true })).toBeVisible();
  await expect(saved.getByRole("heading", { name: "Pasante de sistemas" })).toHaveCount(0);
  await expect(saved.getByRole("heading", { name: "Desarrolladora Frontend", exact: true })).toHaveCount(1);
  await expect(page.getByRole("region", { name: "Datos básicos" }).getByLabel(/Titular/)).toHaveValue("Frontend Junior");
  await expect(page.getByRole("region", { name: "Datos básicos" }).getByLabel(/Ciudad/)).toHaveValue("Rosario");
  await expect(page.getByRole("region", { name: "Logros" }).getByRole("heading", { name: "Primer puesto en la Hackatón Ciudad Abierta" })).toBeVisible();
});
