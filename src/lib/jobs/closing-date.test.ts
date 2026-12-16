import { describe, expect, it } from "vitest";
import { closingDay, hasClosingDate, NO_CLOSING_DATE, today, toValidThrough } from "./closing-date";
import { isExpired } from "./format";

describe("fecha de cierre", () => {
  it("sin fecha: nunca vence y el campo queda vacío", () => {
    expect(toValidThrough(undefined)).toBe(NO_CLOSING_DATE);
    expect(hasClosingDate(NO_CLOSING_DATE)).toBe(false);
    expect(isExpired(NO_CLOSING_DATE)).toBe(false);
    expect(closingDay(NO_CLOSING_DATE)).toBe("");
  });

  it("el día elegido dura hasta que termina en Argentina y vuelve igual al campo", () => {
    const stored = toValidThrough("2030-12-31");
    expect(new Date(stored).toISOString()).toBe("2031-01-01T02:59:59.000Z");
    expect(closingDay(new Date(stored).toISOString())).toBe("2030-12-31");
    expect(today(new Date("2026-12-17T02:00:00Z"))).toBe("2026-12-16");
  });
});
