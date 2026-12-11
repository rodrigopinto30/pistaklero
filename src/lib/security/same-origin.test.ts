import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";

vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://pistaklero.com");
vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proyecto.supabase.co");
vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "clave-publica-de-prueba");
const { isSameOrigin } = await import("./same-origin");

const request = (headers: Record<string, string>) => new NextRequest("https://pistaklero.test/api/x", { method: "POST", headers });

it("acepta solo pedidos de páginas del propio sitio (CSRF)", () => {
  expect(isSameOrigin(request({ "sec-fetch-site": "same-origin" }))).toBe(true);
  expect(isSameOrigin(request({ "sec-fetch-site": "cross-site" }))).toBe(false);
  expect(isSameOrigin(request({ "sec-fetch-site": "same-site" }))).toBe(false);
  // Sec-Fetch-Site manda: aunque el Origin parezca el propio.
  expect(isSameOrigin(request({ "sec-fetch-site": "cross-site", origin: "https://pistaklero.test" }))).toBe(false);
  // Sin Sec-Fetch-Site (navegadores viejos): decide el Origin, el de la llamada o el configurado del sitio.
  expect(isSameOrigin(request({ origin: "https://pistaklero.test" }))).toBe(true);
  expect(isSameOrigin(request({ origin: "https://pistaklero.com" }))).toBe(true);
  expect(isSameOrigin(request({ origin: "https://evil.test" }))).toBe(false);
  expect(isSameOrigin(request({ origin: "https://pistaklero.com.evil.test" }))).toBe(false);
  expect(isSameOrigin(request({ origin: "null" }))).toBe(false);
  expect(isSameOrigin(request({}))).toBe(false);
});
