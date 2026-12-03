import { describe, expect, it } from "vitest";
import { formatTyped, parseTyped, withSlashes } from "./date-field";

describe("parseTyped", () => {
  it("lee día/mes/año en español y mes/día/año en inglés", () => {
    expect(parseTyped("30/09/2025", "es")).toEqual({ day: 30, month: 9, year: 2025 });
    expect(parseTyped("09/30/2025", "en")).toEqual({ day: 30, month: 9, year: 2025 });
    expect(parseTyped("1-2-2024", "es")).toEqual({ day: 1, month: 2, year: 2024 });
  });

  it("rechaza fechas que no existen o incompletas", () => {
    expect(parseTyped("30/09/2025", "en")).toBeNull();
    expect(parseTyped("29/02/2023", "es")).toBeNull();
    expect(parseTyped("29/02/2024", "es")).not.toBeNull();
    expect(parseTyped("30/09", "es")).toBeNull();
    expect(parseTyped("septiembre", "es")).toBeNull();
  });
});

describe("formatTyped", () => {
  it("respeta el formato del idioma", () => {
    expect(formatTyped({ day: 5, month: 3, year: 2024 }, "es")).toBe("05/03/2024");
    expect(formatTyped({ day: 5, month: 3, year: 2024 }, "en")).toBe("03/05/2024");
  });
});

describe("withSlashes", () => {
  it("agrega las barras al escribir de corrido o al pegar números", () => {
    expect(withSlashes("300")).toBe("30/0");
    expect(withSlashes("30/092")).toBe("30/09/2");
    expect(withSlashes("30092025")).toBe("30/09/2025");
    expect(withSlashes("1/2/2024")).toBe("1/2/2024");
    expect(withSlashes("30")).toBe("30");
  });
});
