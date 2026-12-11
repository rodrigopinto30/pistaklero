import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { checkUrl, safeGet } = await import("./safe-fetch");

describe("checkUrl", () => {
  it("acepta https al puerto por defecto", () => {
    expect(checkUrl("https://example.com/a?b=1").hostname).toBe("example.com");
    expect(checkUrl("https://example.com:443/").hostname).toBe("example.com");
  });

  it.each(["http://example.com", "ftp://example.com", "https://user:pass@example.com", "https://example.com:8443", "javascript:alert(1)", "no es una url"])(
    "rechaza %s",
    (url) => {
      expect(() => checkUrl(url)).toThrow("invalid_url");
    }
  );

  it.each(["https://127.0.0.1/", "https://169.254.169.254/latest/meta-data", "https://[::1]/", "https://10.0.0.5/"])("bloquea la IP interna %s", (url) => {
    expect(() => checkUrl(url)).toThrow("blocked_address");
  });

  // Direcciones tramposas: la misma IP interna escrita de otra forma, o un dominio propio "adelante" que
  // en realidad es usuario, fragmento o barra invertida.
  it.each([
    ["decimal", "https://2130706433/"],
    ["hexadecimal", "https://0x7f000001/"],
    ["abreviada", "https://127.1/"],
    ["octal", "https://0177.0.0.1/"],
    ["IPv4 dentro de IPv6", "https://[::ffff:127.0.0.1]/"],
    ["metadatos de la nube en decimal", "https://2852039166/latest/meta-data"],
  ])("bloquea la IP interna escrita en %s", (_name, url) => {
    expect(() => checkUrl(url)).toThrow("blocked_address");
  });

  it.each(["https://pistaklero.com@127.0.0.1/", "https://pistaklero.com:x@evil.example.com/"])("rechaza usuario y contraseña en la dirección: %s", (url) => {
    expect(() => checkUrl(url)).toThrow("invalid_url");
  });

  it.each([
    ["fragmento", "https://evil.example.com#@pistaklero.com", "evil.example.com"],
    ["barra invertida", "https://evil.example.com\\@pistaklero.com/", "evil.example.com"],
    ["punto y coma", "https://evil.example.com;@pistaklero.com/", null],
  ])("lo de después de %s no cambia adónde va", (_name, url, host) => {
    // Se valida (y se conecta a) el host real, no el que "parece" por el texto: nunca pistaklero.com.
    let parsed: URL | null = null;
    try {
      parsed = checkUrl(url);
    } catch (error) {
      expect(String(error)).toMatch(/invalid_url/);
    }
    if (host) expect(parsed?.hostname).toBe(host);
    expect(parsed?.hostname).not.toBe("pistaklero.com");
  });
});

describe("safeGet", () => {
  it("no se conecta a un nombre que resuelve a una IP interna", async () => {
    // "localhost" resuelve a 127.0.0.1 / ::1: el lookup propio lo frena antes de conectar.
    await expect(safeGet("https://localhost/", { maxBytes: 1000, timeoutMs: 3000, accept: "text/html" })).rejects.toThrow("blocked_address");
  });
});
