import { describe, expect, it } from "vitest";
import { attemptOf, withAttempt, withoutAttempt } from "./attempt";

describe("intento de ingreso", () => {
  it("se agrega a la consulta de la página y se reconoce", () => {
    const next = withAttempt("/es/publicaciones", "abc123");
    expect(next).toBe("/es/publicaciones?pendiente=abc123");
    expect(attemptOf(next)).toBe("abc123");
  });

  it("respeta la consulta que ya tenía la página (búsqueda y filtros)", () => {
    const next = withAttempt("/es?q=react&junior=1", "abc123");
    expect(next).toBe("/es?q=react&junior=1&pendiente=abc123");
    expect(withoutAttempt(next)).toBe("/es?q=react&junior=1");
  });

  it("sin el identificador, la página queda exactamente igual", () => {
    expect(withoutAttempt("/es")).toBe("/es");
    expect(withoutAttempt("/es/empleos/algo?x=1")).toBe("/es/empleos/algo?x=1");
    expect(attemptOf("/es")).toBeNull();
    expect(attemptOf("/es/empleos/algo?x=1")).toBeNull();
  });

  it("desde el registro, la bienvenida lo lleva dentro de su propio next", () => {
    const origin = withAttempt("/es/empresas?q=a", "zzz999");
    const welcome = `/es/bienvenida?${new URLSearchParams({ role: "candidate", next: origin })}`;
    expect(attemptOf(welcome)).toBe("zzz999");
    const clean = withoutAttempt(welcome);
    expect(attemptOf(clean)).toBeNull();
    expect(new URL(clean, "http://x").searchParams.get("next")).toBe("/es/empresas?q=a");
    expect(new URL(clean, "http://x").searchParams.get("role")).toBe("candidate");
  });

  it("una bienvenida sin página de origen no tiene intento", () => {
    expect(attemptOf("/es/bienvenida?role=candidate")).toBeNull();
    expect(withoutAttempt("/es/bienvenida?role=candidate")).toBe("/es/bienvenida?role=candidate");
  });

  it("un next que no es una dirección no rompe nada", () => {
    expect(attemptOf("/es?next=http://")).toBeNull();
    expect(withoutAttempt("/es?next=http://")).toBe("/es?next=http://");
  });
});
