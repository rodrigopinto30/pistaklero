import { describe, expect, it } from "vitest";
import { formatSalaryRange, jobLocation } from "./format";

const job = { salary_min: 1000, salary_max: 1500, salary_currency: "USD", salary_period: "month", salary_basis: "gross" };
const bounds = { upTo: (amount: string) => `Hasta ${amount}`, from: (amount: string) => `Desde ${amount}` };

describe("formatSalaryRange", () => {
  it("en las tarjetas abrevia las cifras grandes sin perder precisión", () => {
    const big = { ...job, salary_min: 1_250_000, salary_max: 2_500_000, salary_currency: "ARS" };
    expect(formatSalaryRange(big, "es", bounds, { compact: true })).toMatch(/^1,25.2,5\sM\sARS$/);
    expect(formatSalaryRange(job, "en", bounds, { compact: true })).toBe("$1,000 – $1,500");
  });

  it("formatea el rango con la moneda y el idioma", () => {
    expect(formatSalaryRange(job, "en", bounds)).toBe("$1,000 – $1,500");
    expect(formatSalaryRange(job, "es", bounds)).toMatch(/1000.*1500|1\.000.*1\.500/);
  });

  it("un solo valor si mínimo y máximo coinciden", () => {
    expect(formatSalaryRange({ ...job, salary_max: 1000 }, "en", bounds)).toBe("$1,000");
  });

  it("null si no informa sueldo", () => {
    expect(formatSalaryRange({ ...job, salary_min: null, salary_max: null, salary_currency: null }, "es", bounds)).toBeNull();
  });

  it("un solo extremo (ofertas importadas): «Hasta» o «Desde»", () => {
    expect(formatSalaryRange({ ...job, salary_min: null, salary_max: 7000 }, "en", bounds)).toBe("Hasta $7,000");
    expect(formatSalaryRange({ ...job, salary_min: 4000, salary_max: null }, "en", bounds)).toBe("Desde $4,000");
  });
});

describe("jobLocation", () => {
  const labels = { global: "Global", region: (code: string) => (code === "latam" ? "LATAM" : code) };
  const job = { countries: ["AR", "UY", "MX"], regions: [], is_global: false, city: null };

  it("en la tarjeta resume con +N; en el detalle, todos", () => {
    expect(jobLocation(job, "es", labels)).toEqual({ short: "Argentina, Uruguay +1", full: "Argentina, Uruguay y México" });
    expect(jobLocation(job, "en", labels).full).toBe("Argentina, Uruguay, and Mexico");
  });

  it("regiones primero, ciudad adelante, global y sin especificar", () => {
    expect(jobLocation({ ...job, countries: ["ES"], regions: ["latam"] }, "es", labels).full).toBe("LATAM y España");
    expect(jobLocation({ ...job, countries: ["AR"], city: "Córdoba" }, "es", labels)).toEqual({ short: "Córdoba, Argentina", full: "Córdoba, Argentina" });
    expect(jobLocation({ ...job, is_global: true }, "es", labels).full).toBe("Global");
    expect(jobLocation({ ...job, countries: [] }, "es", labels)).toEqual({ short: null, full: null });
  });
});
