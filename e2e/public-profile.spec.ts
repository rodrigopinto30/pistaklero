import { admin, expect, expectNoA11yViolations, signInAsReadyCandidate, test } from "./support/fixtures";

test("el perfil público: enlaces con su logo y tarjetas del alto de su contenido", async ({ page }) => {
  const userId = await signInAsReadyCandidate(page, "Paula Pública");
  await admin
    .from("candidates")
    .update({
      bio: "Me gusta el código prolijo.",
      linkedin_url: "https://www.linkedin.com/in/paula-publica",
      github_url: "https://github.com/paulapub",
      website_url: "https://paula.dev/portfolio",
      visibility: "public",
    })
    .eq("user_id", userId);
  const { data: catalog } = await admin.from("skills").select("id").neq("slug", "react").limit(12);
  await admin.from("candidate_skills").insert(catalog!.map((s) => ({ candidate_id: userId, skill_id: s.id })));
  const { data: candidate } = await admin.from("candidates").select("slug").eq("user_id", userId).single();

  await page.goto(`/es/p/${candidate!.slug}`);
  const links = page.getByRole("region", { name: "Enlaces" });
  await expect(links.getByRole("link")).toHaveText([/LinkedIn\s*in\/paula-publica/, /GitHub\s*paulapub/, /Sitio web\s*paula\.dev\/portfolio/]);
  await expect(links.getByRole("link", { name: /^LinkedIn in\/paula-publica/ })).toHaveAttribute("href", "https://www.linkedin.com/in/paula-publica");

  // "Sobre mí" tiene una línea: no se estira hasta el alto de las 13 habilidades de al lado.
  const about = await page.getByRole("region", { name: "Sobre mí" }).boundingBox();
  const skills = await page.getByRole("region", { name: "Habilidades" }).boundingBox();
  expect(about!.height).toBeLessThan(skills!.height);
  expect(about!.height).toBeLessThan(160);
  await expectNoA11yViolations(page);
});
