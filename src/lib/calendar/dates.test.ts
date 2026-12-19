import { describe, expect, it } from "vitest";
import { addDays, addMonths, daysBetween, fetchWindow, monthGrid, parseDayKey, shiftAnchor, startOfWeek, viewFromParam, visibleRange, weekDays, weekStartFor } from "./dates";

describe("parseDayKey", () => {
  it("acepta fechas reales y rechaza el resto", () => {
    expect(parseDayKey("2026-12-19")).toBe("2026-12-19");
    expect(parseDayKey("2024-02-29")).toBe("2024-02-29");
    for (const bad of ["2026-02-30", "2026-13-01", "2026-1-1", "1899-12-31", "2101-01-01", "hoy", "", null, undefined, 20261219]) {
      expect(parseDayKey(bad)).toBeNull();
    }
  });
});

describe("sumar días y meses", () => {
  it("cruza meses y años", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(daysBetween("2026-12-19", "2027-01-02")).toBe(14);
  });
  it("el día que no existe queda en el último del mes", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2024-01-31", 1)).toBe("2024-02-29");
    expect(addMonths("2026-01-15", -1)).toBe("2025-12-15");
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
  });
});

describe("semanas y mes", () => {
  it("la semana empieza en lunes (español) o domingo (inglés)", () => {
    // El 19 de diciembre de 2026 es sábado.
    expect(startOfWeek("2026-12-19", 1)).toBe("2026-12-14");
    expect(startOfWeek("2026-12-19", 0)).toBe("2026-12-13");
    expect(startOfWeek("2026-12-14", 1)).toBe("2026-12-14");
    expect(weekDays("2026-12-19", 1)).toEqual(["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"]);
    expect(weekStartFor("es")).toBe(1);
    expect(weekStartFor("en")).toBe(0);
  });
  it("el mes siempre tiene 42 días y arranca en la semana del día 1", () => {
    const grid = monthGrid("2026-12-19", 1);
    expect(grid).toHaveLength(42);
    // El 1 de diciembre de 2026 es martes.
    expect(grid[0]).toBe("2026-11-30");
    expect(grid[41]).toBe("2027-01-10");
    expect(monthGrid("2026-02-10", 1)[0]).toBe("2026-01-26");
  });
});

describe("rangos de cada vista", () => {
  it("cubre los días que se ven (el fin no se incluye)", () => {
    expect(visibleRange("month", "2026-12-19", 1)).toEqual({ from: "2026-11-30", to: "2027-01-11" });
    expect(visibleRange("week", "2026-12-19", 1)).toEqual({ from: "2026-12-14", to: "2026-12-21" });
    expect(visibleRange("day", "2026-12-19", 1)).toEqual({ from: "2026-12-19", to: "2026-12-20" });
    expect(visibleRange("agenda", "2026-12-19", 1)).toEqual({ from: "2026-12-19", to: "2027-01-18" });
  });
  it("la ventana que se pide sobra un día de cada lado (alcanza para cualquier zona horaria)", () => {
    expect(fetchWindow({ from: "2026-12-14", to: "2026-12-21" })).toEqual({ from: "2026-12-13T00:00:00.000Z", to: "2026-12-22T00:00:00.000Z" });
  });
  it("ir hacia atrás y adelante depende de la vista", () => {
    expect(shiftAnchor("month", "2026-01-31", 1)).toBe("2026-02-28");
    expect(shiftAnchor("week", "2026-12-19", -1)).toBe("2026-12-12");
    expect(shiftAnchor("day", "2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftAnchor("agenda", "2026-12-19", 1)).toBe("2027-01-18");
  });
  it("la vista sale de la dirección y, si no se entiende, es el mes", () => {
    expect(viewFromParam("semana")).toBe("week");
    expect(viewFromParam("dia")).toBe("day");
    expect(viewFromParam("agenda")).toBe("agenda");
    expect(viewFromParam("mes")).toBe("month");
    expect(viewFromParam("cualquier cosa")).toBe("month");
    expect(viewFromParam(undefined)).toBe("month");
  });
});
