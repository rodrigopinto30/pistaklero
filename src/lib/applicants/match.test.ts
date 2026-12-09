import { describe, expect, it } from "vitest";
import { type ApplicantProfile, matchRequirement, salaryInRange } from "./match";

const profile = (overrides: Partial<ApplicantProfile> = {}): ApplicantProfile => ({
  skills: [],
  languages: [],
  headline: "",
  experience: [],
  project: [],
  achievement: [],
  education: [],
  ...overrides,
});

describe("matchRequirement", () => {
  it("busca primero entre las habilidades, sin importar acentos ni mayúsculas", () => {
    const p = profile({ skills: ["Python", "Comunicación"], experience: ["Usé Python todos los días"] });
    expect(matchRequirement("python", p)).toBe("skill");
    expect(matchRequirement("Python avanzado", p)).toBe("skill");
    expect(matchRequirement("COMUNICACION", p)).toBe("skill");
  });

  it("no confunde palabras parecidas", () => {
    const p = profile({ skills: ["JavaScript"], headline: "Desarrolladora JavaScript" });
    expect(matchRequirement("Java", p)).toBeNull();
    expect(matchRequirement("C++", profile({ experience: ["Motor en C++ y Go"] }))).toBe("experience");
    expect(matchRequirement("Node.js", profile({ project: ["API con Node.js"] }))).toBe("project");
  });

  it("reconoce los idiomas por su nombre", () => {
    const p = profile({ languages: ["inglés", "English"] });
    expect(matchRequirement("Inglés", p)).toBe("language");
    expect(matchRequirement("Inglés B2", p)).toBe("language");
    expect(matchRequirement("english", p)).toBe("language");
    expect(matchRequirement("Portugués", p)).toBeNull();
  });

  it("busca frases en lo que escribió, en orden", () => {
    const p = profile({
      headline: "Soporte técnico",
      experience: ["Atención al cliente por teléfono"],
      achievement: ["Gané una hackatón de RAG"],
      education: ["Licenciatura en Sistemas"],
    });
    expect(matchRequirement("Soporte técnico", p)).toBe("headline");
    expect(matchRequirement("Atención al cliente", p)).toBe("experience");
    expect(matchRequirement("RAG", p)).toBe("achievement");
    expect(matchRequirement("Sistemas", p)).toBe("education");
    expect(matchRequirement("Kubernetes", p)).toBeNull();
  });

  it("una sola letra solo cuenta como habilidad", () => {
    expect(matchRequirement("R", profile({ experience: ["Análisis de datos con R"] }))).toBeNull();
    expect(matchRequirement("R", profile({ skills: ["R"] }))).toBe("skill");
  });
});

describe("salaryInRange", () => {
  const job = { min: 1000, max: 1500, currency: "USD", period: "month", basis: "gross" };
  it("compara en la misma moneda, hasta el máximo", () => {
    expect(salaryInRange({ amount: 1400, currency: "USD", period: "month", basis: "gross" }, job)).toBe(true);
    expect(salaryInRange({ amount: 2000, currency: "USD", period: "month", basis: "gross" }, job)).toBe(false);
    expect(salaryInRange({ amount: 1400, currency: "ARS", period: "month", basis: "gross" }, job)).toBeNull();
  });
  it("convierte año y mes; no compara bruto con neto", () => {
    expect(salaryInRange({ amount: 18000, currency: "USD", period: "year", basis: "gross" }, job)).toBe(true);
    expect(salaryInRange({ amount: 19000, currency: "USD", period: "year", basis: null }, job)).toBe(false);
    expect(salaryInRange({ amount: 1000, currency: "USD", period: "month", basis: "net" }, job)).toBeNull();
    expect(salaryInRange({ amount: 10, currency: "USD", period: "hour", basis: "gross" }, job)).toBeNull();
  });
  it("sin salario en la oferta o sin expectativa, no se puede comparar", () => {
    expect(salaryInRange(null, job)).toBeNull();
    expect(salaryInRange({ amount: 1, currency: "USD", period: "month", basis: null }, { ...job, min: null, max: null })).toBeNull();
  });
});
