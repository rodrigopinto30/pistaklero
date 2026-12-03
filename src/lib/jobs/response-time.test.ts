import { describe, expect, it } from "vitest";
import { responseTime } from "./response-time";

describe("responseTime", () => {
  it("sin historial no promete nada", () => {
    expect(responseTime(null)).toBeNull();
    expect(responseTime(undefined)).toBeNull();
    expect(responseTime(Number.NaN)).toBeNull();
  });

  it("menos de un día", () => {
    expect(responseTime(5)).toEqual({ unit: "hours" });
  });

  it("redondea a días", () => {
    expect(responseTime(24)).toEqual({ unit: "days", days: 1 });
    expect(responseTime(60)).toEqual({ unit: "days", days: 3 });
    expect(responseTime(200)).toEqual({ unit: "days", days: 8 });
  });
});
