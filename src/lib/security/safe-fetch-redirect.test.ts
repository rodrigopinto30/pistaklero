import { PassThrough } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";

/*
 * El SSRF más realista: un sitio público que responde con una redirección a una dirección interna
 * (metadatos de la nube, localhost). La conexión se simula: cada pedido responde 302 al destino que
 * diga el test, y se anota a qué direcciones se intentó conectar.
 */
const net = vi.hoisted(() => ({ requested: [] as string[], location: "" }));

vi.mock("server-only", () => ({}));
vi.mock("node:https", () => ({
  default: {
    request: (url: URL, _options: unknown, onResponse: (res: PassThrough & { statusCode: number; headers: object }) => void) => {
      net.requested.push(url.toString());
      const res = Object.assign(new PassThrough(), { statusCode: 302, headers: { location: net.location } });
      queueMicrotask(() => onResponse(res));
      return { on: () => undefined, end: () => undefined };
    },
  },
}));

const { safeGet } = await import("./safe-fetch");

beforeEach(() => {
  net.requested = [];
});

describe("safeGet con redirecciones", () => {
  it.each([
    ["metadatos de la nube", "https://169.254.169.254/latest/meta-data/", "blocked_address"],
    ["localhost", "https://127.0.0.1/", "blocked_address"],
    ["localhost en decimal", "https://2130706433/", "blocked_address"],
    ["IPv6 local", "https://[::1]/", "blocked_address"],
    ["red interna", "https://10.0.0.5/admin", "blocked_address"],
    ["http (sin cifrar)", "http://169.254.169.254/", "invalid_url"],
    ["otro puerto", "https://example.com:8080/", "invalid_url"],
  ])("no sigue una redirección a %s", async (_name, location, code) => {
    net.location = location;
    await expect(safeGet("https://example.com/", { maxBytes: 1000, timeoutMs: 3000, accept: "text/html" })).rejects.toThrow(code);
    // Se conectó solo al sitio original: la dirección interna nunca se pidió.
    expect(net.requested).toEqual(["https://example.com/"]);
  });

  it("corta las redirecciones en cadena", async () => {
    net.location = "https://example.com/otra-vez";
    await expect(safeGet("https://example.com/", { maxBytes: 1000, timeoutMs: 3000, accept: "text/html" })).rejects.toThrow("too_many_redirects");
    expect(net.requested).toHaveLength(4);
  });
});
