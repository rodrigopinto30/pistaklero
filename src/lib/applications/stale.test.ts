import { describe, expect, it } from "vitest";
import { isStaleExternal } from "./stale";

const now = new Date("2026-12-31T12:00:00Z").getTime();

describe("isStaleExternal", () => {
  it("sugiere 'Sin respuesta' pasados 30 días en las primeras etapas", () => {
    expect(isStaleExternal("applied", "2026-11-20T12:00:00Z", now)).toBe(true);
    expect(isStaleExternal("contacted", "2026-11-20T12:00:00Z", now)).toBe(true);
  });

  it("no antes de los 30 días ni en etapas avanzadas o cerradas", () => {
    expect(isStaleExternal("applied", "2026-12-15T12:00:00Z", now)).toBe(false);
    expect(isStaleExternal("interview", "2026-10-01T12:00:00Z", now)).toBe(false);
    expect(isStaleExternal("no_response", "2026-10-01T12:00:00Z", now)).toBe(false);
  });
});
