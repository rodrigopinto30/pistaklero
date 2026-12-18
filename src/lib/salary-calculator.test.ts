import { describe, expect, it } from "vitest";
import { calculatorSchema, toReference } from "./salary-calculator";

describe("calculatorSchema", () => {
  it("acepta área, experiencia y país (opcional)", () => {
    expect(calculatorSchema.parse({ area: "technology", seniority: "junior", country: "AR" })).toEqual({ area: "technology", seniority: "junior", country: "AR" });
    expect(calculatorSchema.parse({ area: "legal", seniority: "lead", country: "" }).country).toBeUndefined();
    expect(calculatorSchema.parse({ area: "legal", seniority: "lead", country: null }).country).toBeUndefined();
    expect(calculatorSchema.safeParse({ area: "legal", seniority: "lead" }).success).toBe(true);
  });

  it("rechaza lo que no existe", () => {
    expect(calculatorSchema.safeParse({ area: "magia", seniority: "junior" }).success).toBe(false);
    expect(calculatorSchema.safeParse({ area: "legal", seniority: "enorme" }).success).toBe(false);
    expect(calculatorSchema.safeParse({ area: "legal", seniority: "junior", country: "ar" }).success).toBe(false);
    expect(calculatorSchema.safeParse({ area: "legal", seniority: "junior", country: "XX" }).success).toBe(false);
    expect(calculatorSchema.safeParse({ area: "legal", seniority: "junior", country: "AR; drop table jobs" }).success).toBe(false);
    expect(calculatorSchema.safeParse({ seniority: "junior" }).success).toBe(false);
  });
});

describe("toReference", () => {
  it("pasa los números (que pueden llegar como texto) y el alcance", () => {
    const row = { salary_low: "1200", salary_median: 1500, salary_high: "1800", currency: "USD", period: "month", basis: "gross", sample: 7, scope: "country" } as const;
    expect(toReference(row)).toEqual({ low: 1200, median: 1500, high: 1800, currency: "USD", period: "month", basis: "gross", sample: 7, scope: "country" });
    expect(toReference({ ...row, scope: "any" }).scope).toBe("any");
    expect(toReference({ ...row, scope: "otra cosa" }).scope).toBe("any");
  });
});
