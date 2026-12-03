import { expect, test } from "./support/fixtures";

// La pestaña del navegador dice en qué sección está: "Pistaklero - <sección>" (WCAG 2.4.2).
const PAGES = [
  ["/es", "Pistaklero - Empleos"],
  ["/es/empresas", "Pistaklero - Empresas"],
  ["/es/publicaciones", "Pistaklero - Publicaciones"],
  ["/es/ingresar", "Pistaklero - Ingresar"],
  ["/es/registro", "Pistaklero - Crear cuenta"],
  ["/en/posts", "Pistaklero - Posts"],
  ["/es/no-existe-esta-pagina", "Pistaklero - No encontramos esta página"],
] as const;

for (const [path, title] of PAGES) {
  test(`título de la pestaña en ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveTitle(title);
  });
}
