import { describe, expect, it } from "vitest";
import { boxFromParam, boxHref } from "./boxes";

describe("cajas de Mensajes", () => {
  it("lee la caja de la URL; cualquier otra cosa es la bandeja", () => {
    expect(boxFromParam("solicitudes")).toBe("requests");
    expect(boxFromParam("bloqueados")).toBe("blocked");
    expect(boxFromParam(undefined)).toBe("inbox");
    expect(boxFromParam("cualquiera")).toBe("inbox");
    expect(boxFromParam(["solicitudes", "bloqueados"])).toBe("inbox");
  });

  it("arma el enlace de ida y vuelta", () => {
    expect(boxHref("inbox")).toEqual({ pathname: "/messages", query: {} });
    for (const box of ["requests", "blocked"] as const) expect(boxFromParam(boxHref(box).query.caja)).toBe(box);
  });
});
