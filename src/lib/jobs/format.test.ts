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
  const labels = { global: "Global", region: (code: string) => (code === "latam" ? "LATAM" : code === "europe" ? "Europa" : code) };
  const job = { countries: ["UY", "MX", "AR"], regions: [], is_global: false, city: null };

  it("ordena los países alfabéticamente en el idioma, sin importar cómo se eligieron", () => {
    const es = jobLocation(job, "es", labels);
    expect(es.places.map((place) => place.flag)).toEqual(["AR", "MX", "UY"]);
    expect(es.full).toBe("Argentina, México y Uruguay");
    expect(jobLocation(job, "en", labels).full).toBe("Argentina, Mexico, and Uruguay");
    // En inglés "Germany" va antes que "Spain"; en español, "Alemania" antes que "España".
    expect(jobLocation({ ...job, countries: ["ES", "DE"] }, "en", labels).places.map((place) => place.flag)).toEqual(["DE", "ES"]);
  });

  it("regiones primero (sin bandera), ciudad adelante, global y sin especificar", () => {
    expect(jobLocation({ ...job, countries: ["ES"], regions: ["latam"] }, "es", labels)).toMatchObject({
      places: [{ label: "LATAM", flag: null }, { label: "España", flag: "ES" }],
      full: "LATAM y España",
    });
    expect(jobLocation({ ...job, countries: ["AR"], city: "Córdoba" }, "es", labels)).toMatchObject({ city: "Córdoba", full: "Córdoba, Argentina" });
    expect(jobLocation({ ...job, regions: ["latam", "europe"], countries: [] }, "es", labels).places.map((place) => place.label)).toEqual(["Europa", "LATAM"]);
    expect(jobLocation({ ...job, is_global: true }, "es", labels)).toMatchObject({ places: [{ label: "Global", flag: null }], full: "Global" });
    expect(jobLocation({ ...job, countries: [] }, "es", labels)).toEqual({ places: [], city: null, full: null });
  });
});
