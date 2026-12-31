import { notFound, redirect } from "next/navigation";
import { describe, expect, it } from "vitest";
import { idleState } from "@/lib/forms";
import { keepOnFailure, recoverFromFailure } from "./keep-on-failure";

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
}

describe("keepOnFailure", () => {
  it("devuelve lo que responde la acción", async () => {
    const done = { status: "success", savedAt: 1 } as const;
    expect(await keepOnFailure(async () => done)(idleState, form({ title: "a" }))).toBe(done);
  });

  it("si el pedido falla, devuelve un error común con lo escrito y no lanza", async () => {
    const save = keepOnFailure(async () => {
      throw new TypeError("Failed to fetch");
    });
    const state = await save(idleState, form({ title: "Backend", city: "Rosario" }));
    expect(state).toEqual({ status: "error", fieldErrors: {}, formError: "unknown", values: { title: "Backend", city: "Rosario" } });
  });

  it("usa la función de valores que se le pase (formularios con listas)", async () => {
    const save = keepOnFailure(
      async () => {
        throw new TypeError("Failed to fetch");
      },
      (data) => ({ names: data.getAll("name").join(",") }),
    );
    const data = new FormData();
    data.append("name", "React");
    data.append("name", "Testing");
    expect(await save(idleState, data)).toMatchObject({ status: "error", values: { names: "React,Testing" } });
  });

  it("deja pasar las redirecciones y los «no encontrado» de Next", async () => {
    const redirects = keepOnFailure(async () => redirect("/es/panel/ofertas"));
    await expect(redirects(idleState, form({}))).rejects.toMatchObject({ digest: expect.stringContaining("NEXT_REDIRECT") });
    const missing = keepOnFailure(async () => notFound());
    await expect(missing(idleState, form({}))).rejects.toBeInstanceOf(Error);
  });
});

describe("recoverFromFailure", () => {
  type State = { status: "idle" } | { status: "error"; code: "failed"; run: number };
  const idle: State = { status: "idle" };
  const failure = (): State => ({ status: "error", code: "failed", run: 7 });

  it("devuelve lo que responde la acción", async () => {
    const done: State = { status: "error", code: "failed", run: 1 };
    expect(await recoverFromFailure<State>(async () => done, failure)(idle, form({}))).toBe(done);
  });

  it("si el pedido falla, devuelve el estado de error que se le dio y no lanza", async () => {
    const save = recoverFromFailure<State>(async () => {
      throw new TypeError("Failed to fetch");
    }, failure);
    expect(await save(idle, form({ payload: "[]" }))).toEqual({ status: "error", code: "failed", run: 7 });
  });

  it("deja pasar las redirecciones y los «no encontrado» de Next", async () => {
    const redirects = recoverFromFailure<State>(async () => redirect("/es/panel/ofertas"), failure);
    await expect(redirects(idle, form({}))).rejects.toMatchObject({ digest: expect.stringContaining("NEXT_REDIRECT") });
    const missing = recoverFromFailure<State>(async () => notFound(), failure);
    await expect(missing(idle, form({}))).rejects.toBeInstanceOf(Error);
  });
});
