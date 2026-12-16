import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PENDING_EXTERNAL_MS, readPendingExternal, writePendingExternal } from "./external";

const pending = { jobId: "j1", title: "Analista", company: "Acme", at: Date.now(), userId: "ana" };

describe("postulación externa por confirmar", () => {
  beforeEach(() => {
    const items = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => items.get(key) ?? null,
        setItem: (key: string, value: string) => void items.set(key, value),
        removeItem: (key: string) => void items.delete(key),
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("la lee solo la cuenta que hizo el clic", () => {
    writePendingExternal(pending);
    expect(readPendingExternal("beto")).toBeNull();
    expect(readPendingExternal("ana")).toEqual(pending);
  });

  it("después de una semana ya no pregunta", () => {
    writePendingExternal({ ...pending, at: Date.now() - PENDING_EXTERNAL_MS - 1000 });
    expect(readPendingExternal("ana")).toBeNull();
  });
});
