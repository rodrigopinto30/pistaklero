import { describe, expect, it } from "vitest";
import { convertClock, formatClock, formatHours, isClock, toClock } from "./schedule";

const DEC = new Date("2026-12-18T12:00:00Z");
const JUL = new Date("2026-07-01T12:00:00Z");
const BA = "America/Argentina/Buenos_Aires";

describe("convertClock", () => {
  it("misma zona: la misma hora", () => {
    expect(convertClock("09:00", BA, BA, DEC)).toEqual({ clock: "09:00", dayShift: 0 });
  });

  it("entre zonas, con diferencias enteras y con media hora", () => {
    expect(convertClock("09:00", "America/New_York", BA, DEC)).toEqual({ clock: "11:00", dayShift: 0 });
    expect(convertClock("09:30", "Asia/Kolkata", BA, DEC)).toEqual({ clock: "01:00", dayShift: 0 });
    expect(convertClock("09:00", BA, "Asia/Kolkata", DEC)).toEqual({ clock: "17:30", dayShift: 0 });
  });

  it("avisa si allá es otro día", () => {
    expect(convertClock("02:00", "Asia/Tokyo", BA, DEC)).toEqual({ clock: "14:00", dayShift: -1 });
    expect(convertClock("23:00", BA, "Europe/Madrid", DEC)).toEqual({ clock: "03:00", dayShift: 1 });
  });

  it("usa el horario de verano del día que se mira", () => {
    // Madrid: UTC+1 en diciembre y UTC+2 en julio; Nueva York: UTC-5 y UTC-4.
    expect(convertClock("09:00", "Europe/Madrid", "America/New_York", DEC)).toEqual({ clock: "03:00", dayShift: 0 });
    expect(convertClock("09:00", "Europe/Madrid", "America/New_York", JUL)).toEqual({ clock: "03:00", dayShift: 0 });
    expect(convertClock("09:00", "Europe/Madrid", BA, DEC)).toEqual({ clock: "05:00", dayShift: 0 });
    expect(convertClock("09:00", "Europe/Madrid", BA, JUL)).toEqual({ clock: "04:00", dayShift: 0 });
  });

  it("medianoche y UTC", () => {
    expect(convertClock("00:00", "UTC", BA, DEC)).toEqual({ clock: "21:00", dayShift: -1 });
    expect(convertClock("21:00", BA, "UTC", DEC)).toEqual({ clock: "00:00", dayShift: 1 });
  });
});

describe("horas", () => {
  it("valida el formato HH:MM de 24 horas", () => {
    expect(["00:00", "09:30", "23:59"].every(isClock)).toBe(true);
    expect(["24:00", "9:00", "09:60", "09:00:00", "", "ab:cd"].some(isClock)).toBe(false);
  });

  it("lo que guarda la base pierde los segundos", () => {
    expect(toClock("09:00:00")).toBe("09:00");
    expect(toClock(null)).toBeNull();
  });

  it("se muestra con el formato del idioma", () => {
    expect(formatClock("09:00", "es")).toBe("09:00");
    expect(formatClock("18:30", "en")).toMatch(/^6:30\sPM$/);
    expect(formatHours("09:00", "18:00", "es")).toBe("09:00\u00A0–\u00A018:00");
  });
});
