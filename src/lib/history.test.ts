import { describe, expect, it } from "vitest";
import { stepsOutOf } from "./history";

const origin = "https://pistaklero.test";
const at = (...paths: string[]) => paths.map((path) => ({ url: path.startsWith("http") ? path : `${origin}${path}` }));

describe("Volver: salir de una sección", () => {
  it("saltea las pestañas y conversaciones recorridas adentro", () => {
    const entries = at("/es", "/es/empresas", "/es/mensajes", "/es/mensajes?caja=solicitudes", "/es/mensajes/abc");
    expect(stepsOutOf(entries, 4, "/es/mensajes", origin)).toBe(3);
  });

  it("si la anterior ya está afuera, es un paso", () => {
    expect(stepsOutOf(at("/es/empresas", "/es/mensajes"), 1, "/es/mensajes", origin)).toBe(1);
  });

  it("no confunde una ruta que solo empieza igual", () => {
    expect(stepsOutOf(at("/es/mensajes-viejos", "/es/mensajes"), 1, "/es/mensajes", origin)).toBe(1);
  });

  it("si entraste directo a la sección (o vino de otro sitio), no hay a dónde volver", () => {
    expect(stepsOutOf(at("/es/mensajes", "/es/mensajes/abc"), 1, "/es/mensajes", origin)).toBeNull();
    expect(stepsOutOf(at("https://google.com/", "/es/mensajes"), 1, "/es/mensajes", origin)).toBeNull();
  });
});
