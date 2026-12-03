import { describe, expect, it } from "vitest";
import { linkHandle } from "./links";

describe("linkHandle", () => {
  it.each([
    ["https://github.com/ana-dev", "github", "ana-dev"],
    ["https://www.github.com/ana-dev/repo", "github", "ana-dev"],
    ["https://www.linkedin.com/in/ana-perez/", "linkedin", "in/ana-perez"],
    ["https://ar.linkedin.com/in/jos%C3%A9-p", "linkedin", "in/josé-p"],
    ["https://ana.dev/", "website", "ana.dev"],
    ["https://www.ana.dev/portfolio/", "website", "ana.dev/portfolio"],
    // Si el enlace no es del sitio que dice ser, se muestra la dirección tal cual (sin engañar).
    ["https://evil.example/in/ana", "linkedin", "evil.example/in/ana"],
    ["https://github.com/", "github", "github.com"],
  ] as const)("%s → %s", (url, kind, expected) => expect(linkHandle(url, kind)).toBe(expected));
});
