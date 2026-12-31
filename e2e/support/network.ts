import { expect, type Page } from "@playwright/test";

/**
 * Corta los pedidos de las Server Actions (con `delay`, el corte tarda en llegar). Devuelve cómo restablecer la red:
 * el navegador anota el pedido cortado en la consola, es lo que se provocó, y se lo quita para que cualquier otro
 * error siga haciendo fallar el test.
 */
export async function cutNetwork(page: Page, consoleErrors: string[], delay = 0) {
  await page.route("**/*", async (route) => {
    if (route.request().method() !== "POST" || !route.request().headers()["next-action"]) return route.continue();
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    return route.abort();
  });
  return async () => {
    const cut = (message: string) => message.includes("net::ERR_FAILED");
    expect(consoleErrors.some(cut)).toBe(true);
    consoleErrors.splice(0, consoleErrors.length, ...consoleErrors.filter((message) => !cut(message)));
    await page.unroute("**/*");
  };
}
