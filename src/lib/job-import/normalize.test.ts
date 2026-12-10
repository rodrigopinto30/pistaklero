import { describe, expect, it } from "vitest";
import { normalizePosition } from "./normalize";
import type { ExtractedPosition } from "./schema";

const base: ExtractedPosition = {
  title: "Senior Software Engineer – Full Stack",
  description: "Looking for an experienced engineer.\n\n#Hiring #RemoteJobs",
  language: "en",
  area: "technology",
  seniority: "senior",
  employmentType: null,
  workMode: "remote",
  countries: [],
  regions: [],
  city: null,
  salaryMin: null,
  salaryMax: null,
  salaryCurrency: null,
  salaryPeriod: null,
  salaryBasis: null,
  requirements: [
    { name: "Python", years: null },
    { name: "TypeScript", years: 8 },
    { name: "typescript", years: null },
  ],
  applyUrl: null,
  inferred: ["workMode"],
};

describe("normalizePosition", () => {
  it("marca lo deducido por pistas y lo que faltaba", () => {
    const { review, values } = normalizePosition(base);
    expect(review).toEqual([
      { field: "workMode", reason: "inferred" },
      { field: "employmentType", reason: "missing" },
    ]);
    expect(values.employmentType).toBe("full_time");
    expect(values.workMode).toBe("remote");
  });

  it("deja la descripción con sus hashtags y los requisitos sin repetir", () => {
    const { values } = normalizePosition(base);
    expect(values.description).toContain("#Hiring #RemoteJobs");
    expect(JSON.parse(values.requirements)).toEqual([
      { name: "Python", years: "" },
      { name: "TypeScript", years: "8" },
    ]);
  });

  it("sin salario coherente, lo deja vacío (a convenir)", () => {
    expect(normalizePosition({ ...base, salaryMin: 1000, salaryMax: 5000, salaryCurrency: "USD" }).values.salaryMin).toBe("");
    expect(normalizePosition({ ...base, salaryMin: 3000, salaryMax: null, salaryCurrency: "USD" }).values.salaryMax).toBe("");
    const ok = normalizePosition({ ...base, salaryMin: 3000, salaryMax: 4000, salaryCurrency: "USD", salaryPeriod: "month", salaryBasis: null });
    expect([ok.values.salaryMin, ok.values.salaryMax, ok.values.salaryBasis]).toEqual(["3000", "4000", "gross"]);
    expect(ok.review).toContainEqual({ field: "salary", reason: "missing" });
  });

  it("solo países válidos; con países, se eligen", () => {
    const { values } = normalizePosition({ ...base, countries: ["ar", "UY", "XX", "AR"] });
    expect(values.countryScope).toBe("countries");
    expect(values.countries).toBe("AR,UY");
  });

  it("el link para postularse, solo si es https", () => {
    expect(normalizePosition({ ...base, applyUrl: "https://acme.com/jobs/1" }).values).toMatchObject({ applyMode: "external", externalUrl: "https://acme.com/jobs/1" });
    expect(normalizePosition({ ...base, applyUrl: "javascript:alert(1)" }).values).toMatchObject({ applyMode: "pistaklero", externalUrl: "" });
  });
});
