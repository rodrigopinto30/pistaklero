import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CONFIRMED_EXTERNAL_MS,
  confirmExternal,
  forgetExternal,
  PENDING_EXTERNAL_MS,
  PENDING_GUEST_MS,
  readConfirmedExternal,
  readPendingExternal,
  writePendingExternal,
} from "./external";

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

  it("sin sesión la toma quien ingrese después, pero solo por un día", () => {
    writePendingExternal({ ...pending, userId: null });
    expect(readPendingExternal(null)).toMatchObject({ jobId: "j1" });
    expect(readPendingExternal("beto")).toMatchObject({ jobId: "j1" });
    writePendingExternal({ ...pending, userId: null, at: Date.now() - PENDING_GUEST_MS - 1000 });
    expect(readPendingExternal("beto")).toBeNull();
  });

  it("lo confirmado sin sesión dura una hora, no se pisa con otro clic y se borra al salir", () => {
    confirmExternal({ jobId: "j1", title: "Analista", at: Date.now() });
    confirmExternal({ jobId: "j2", title: "Tester", at: Date.now() });
    writePendingExternal({ ...pending, jobId: "j3", userId: null });
    expect(readConfirmedExternal().map((item) => item.jobId)).toEqual(["j1", "j2"]);
    confirmExternal({ jobId: "j1", title: "Analista", at: Date.now() - CONFIRMED_EXTERNAL_MS - 1000 });
    expect(readConfirmedExternal().map((item) => item.jobId)).toEqual(["j2"]);
    forgetExternal();
    expect(readConfirmedExternal()).toEqual([]);
    expect(readPendingExternal("ana")).toBeNull();
  });
});
