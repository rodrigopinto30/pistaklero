import { describe, expect, it } from "vitest";
import { normalizeImport, withoutContacts } from "./normalize-import";
import type { ExtractedImport } from "./schema";
import { importedJobSchema } from "@/lib/validation/import";

const position = (overrides: Partial<ExtractedImport["positions"][number]> = {}): ExtractedImport["positions"][number] => ({
  title: "Analista de datos",
  summary: "Armar tableros de ventas y analizar datos para el equipo comercial.",
  language: "es",
  seniority: "junior",
  employmentType: "full_time",
  workMode: "hybrid",
  country: "ar",
  city: "Córdoba",
  salaryMin: null,
  salaryMax: null,
  salaryCurrency: null,
  salaryPeriod: null,
  salaryBasis: null,
  applyUrl: null,
  inferred: [],
  ...overrides,
});

describe("normalizeImport", () => {
  it("con empresa: nombre, sitio https y un formulario por posición", () => {
    const [first, second] = normalizeImport({
      isJobPosting: true,
      companyName: "Acme",
      companyWebsite: "https://acme.com",
      positions: [position({ applyUrl: "https://acme.com/empleos/1" }), position({ title: "Diseñadora UX", applyUrl: "http://acme.com/2" })],
    });
    expect(first.values).toMatchObject({ confidential: "", companyName: "Acme", companyWebsite: "https://acme.com", externalUrl: "https://acme.com/empleos/1", country: "AR" });
    // Un enlace http pasa a https; algo que no es un enlace, no se propone.
    expect(second.values).toMatchObject({ title: "Diseñadora UX", externalUrl: "https://acme.com/2" });
  });

  it("sin empresa en el posteo: confidencial y sin sitio", () => {
    const [only] = normalizeImport({ isJobPosting: true, companyName: null, companyWebsite: "https://algo.com", positions: [position()] });
    expect(only.values).toMatchObject({ confidential: "on", companyName: "", companyWebsite: "" });
  });

  it("lo que falta o se dedujo queda para revisar, y el salario es todo o nada", () => {
    const [only] = normalizeImport({
      isJobPosting: true,
      companyName: "Acme",
      companyWebsite: null,
      positions: [position({ applyUrl: "mandá tu CV por DM", seniority: null, workMode: "remote", inferred: ["workMode"], country: "XX", salaryMin: 1000, salaryMax: 1500, salaryCurrency: "USD" })],
    });
    expect(only.review).toEqual([
      { field: "workMode", reason: "inferred" },
      { field: "seniority", reason: "missing" },
    ]);
    expect(only.values).toMatchObject({ externalUrl: "", seniority: "junior", country: "", salaryMin: "", salaryCurrency: "" });
  });
});

describe("importedJobSchema", () => {
  const base = { externalUrl: "https://www.linkedin.com/posts/x-activity-1", title: "Analista", summary: "Armar tableros de ventas para el equipo.", language: "es", seniority: "junior", employmentType: "full_time", workMode: "remote", city: "", validDays: "30" };

  it("confidencial: sin campos de empresa", () => {
    expect(importedJobSchema.safeParse({ ...base, confidential: "on" }).success).toBe(true);
  });

  it("si no es confidencial, la empresa es obligatoria", () => {
    const result = importedJobSchema.safeParse({ ...base, companyName: "" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(["companyName"]);
  });
});

describe("datos que no van", () => {
  it("sin sitio si es una red social, y sin emails ni teléfonos en el resumen", () => {
    const [only] = normalizeImport({
      isJobPosting: true,
      companyName: "Acme",
      companyWebsite: "https://www.linkedin.com/company/acme",
      positions: [position({ summary: "Buscamos analista. Mandá tu CV a maria.perez@gmail.com o al +54 11 5555-1234 y te contactamos." })],
    });
    expect(only.values.companyWebsite).toBe("");
    expect(only.values.summary).toBe("Buscamos analista. Mandá tu CV a o al y te contactamos.");
  });
});

describe("withoutContacts", () => {
  it("deja montos y años, saca teléfonos", () => {
    expect(withoutContacts("Salario 1.500.000 - 2.000.000 ARS, contrato 2026 - 2027.")).toBe("Salario 1.500.000 - 2.000.000 ARS, contrato 2026 - 2027.");
    expect(withoutContacts("Llamá al 11-5555-1234 o al 1155551234.")).toBe("Llamá al o al .");
  });
});
