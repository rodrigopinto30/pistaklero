import { describe, expect, it } from "vitest";
import { formatSalaryRange } from "./format";

const job = { salary_min: 1000, salary_max: 1500, salary_currency: "USD", salary_period: "month", salary_basis: "gross" };
const bounds = { upTo: (amount: string) => `Hasta ${amount}`, from: (amount: string) => `Desde ${amount}` };

describe("formatSalaryRange", () => {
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
