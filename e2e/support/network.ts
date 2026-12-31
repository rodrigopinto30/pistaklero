import { expect, type Page } from "@playwright/test";

/** Cómo restablecer la red: el navegador anota el pedido cortado en la consola (es lo que se provocó) y se lo quita para que cualquier otro error siga haciendo fallar el test. */
function restorer(page: Page, consoleErrors: string[]) {
  return async () => {
    const cut = (message: string) => message.includes("net::ERR_FAILED");
    expect(consoleErrors.some(cut)).toBe(true);
    consoleErrors.splice(0, consoleErrors.length, ...consoleErrors.filter((message) => !cut(message)));
    await page.unroute("**/*");
  };
}

/**
 * Corta los pedidos de las Server Actions (con `delay`, el corte tarda en llegar). Devuelve cómo restablecer la red.
 */
export async function cutNetwork(page: Page, consoleErrors: string[], delay = 0) {
  await page.route("**/*", async (route) => {
    if (route.request().method() !== "POST" || !route.request().headers()["next-action"]) return route.continue();
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    return route.abort();
  });
  return restorer(page, consoleErrors);
}

/**
 * Deja que el pedido de la Server Action llegue al servidor (que hace su trabajo) y corta la respuesta antes de que
 * vuelva al navegador, como un cambio de wifi a datos justo en ese momento. Devuelve cómo restablecer la red.
 */
export async function loseResponses(page: Page, consoleErrors: string[]) {
  await page.route("**/*", async (route) => {
    if (route.request().method() !== "POST" || !route.request().headers()["next-action"]) return route.continue();
    await route.fetch();
    return route.abort();
  });
  return restorer(page, consoleErrors);
}

/** Demora `delay` ms los pedidos de las Server Actions y los deja pasar. Devuelve cómo restablecer la red. */
export async function delayNetwork(page: Page, delay: number) {
  await page.route("**/*", async (route) => {
    if (route.request().method() !== "POST" || !route.request().headers()["next-action"]) return route.continue();
    await new Promise((resolve) => setTimeout(resolve, delay));
    return route.continue();
  });
  return () => page.unroute("**/*");
}
