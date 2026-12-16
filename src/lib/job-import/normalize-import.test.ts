import { describe, expect, it } from "vitest";
import { normalizeImport, withoutContacts, withoutLinks } from "./normalize-import";
import type { ExtractedImport } from "./schema";
import { importedJobSchema } from "@/lib/validation/import";

const position = (overrides: Partial<ExtractedImport["positions"][number]> = {}): ExtractedImport["positions"][number] => ({
  title: "Analista de datos",
  summary: "Armar tableros de ventas y analizar datos para el equipo comercial.",
  language: "es",
  seniority: "junior",
  employmentType: "full_time",
  workMode: "hybrid",
  countries: ["ar"],
  regions: [],
  city: "Córdoba",
  salaryMin: null,
  requirements: [],
  salaryMax: null,
  salaryCurrency: null,
  salaryPeriod: null,
  salaryBasis: null,
  applyUrl: null,
  inferred: [],
  ...overrides,
});

describe("normalizeImport", () => {
  it("propone los requisitos que pide el posteo, sin repetir, y llegan validados a la publicación", () => {
    const [only] = normalizeImport({
      isJobPosting: true,
      companyName: "Acme",
      companyWebsite: null,
      positions: [position({ applyUrl: "https://acme.com/1", requirements: [{ name: "SQL", years: 2 }, { name: "sql", years: null }, { name: "  ", years: null }, { name: "Excel", years: 99 }] })],
    });
    expect(JSON.parse(only.values.requirements)).toEqual([{ name: "SQL", years: "2" }, { name: "Excel", years: "" }]);
    const parsed = importedJobSchema.parse(only.values);
    expect(parsed.requirements).toEqual([{ name: "SQL", years: 2 }, { name: "Excel", years: undefined }]);
  });

  it("con empresa: nombre, sitio https y un formulario por posición", () => {
    const [first, second] = normalizeImport({
      isJobPosting: true,
      companyName: "Acme",
      companyWebsite: "https://acme.com",
      positions: [position({ applyUrl: "https://acme.com/empleos/1" }), position({ title: "Diseñadora UX", applyUrl: "http://acme.com/2" })],
    });
    expect(first.values).toMatchObject({ confidential: "", companyName: "Acme", companyWebsite: "https://acme.com", externalUrl: "https://acme.com/empleos/1", countryScope: "countries", countries: "AR" });
    // Un enlace http pasa a https; algo que no es un enlace, no se propone.
    expect(second.values).toMatchObject({ title: "Diseñadora UX", externalUrl: "https://acme.com/2" });
  });

  it("sin empresa en el posteo: confidencial y sin sitio", () => {
    const [only] = normalizeImport({ isJobPosting: true, companyName: null, companyWebsite: "https://algo.com", positions: [position()] });
    expect(only.values).toMatchObject({ confidential: "on", companyName: "", companyWebsite: "" });
  });

  it("lo que falta o se dedujo queda para revisar", () => {
    const [only] = normalizeImport({
      isJobPosting: true,
      companyName: "Acme",
      companyWebsite: null,
      positions: [position({ applyUrl: "mandá tu CV por DM", seniority: null, workMode: "remote", inferred: ["workMode"], countries: ["XX", "uy", "AR", "UY"], salaryMin: 1000, salaryMax: 1500, salaryCurrency: "USD" })],
    });
    expect(only.review).toEqual([
      { field: "workMode", reason: "inferred" },
      { field: "seniority", reason: "missing" },
      // El posteo no dice el período ni si es bruto o neto: mensual y bruto, para revisar.
      { field: "salary", reason: "missing" },
    ]);
    expect(only.values).toMatchObject({ externalUrl: "", seniority: "junior", countryScope: "countries", countries: "UY,AR", salaryMin: "1000", salaryMax: "1500", salaryPeriod: "month", salaryBasis: "gross" });
  });

  it("una región («remoto, LATAM») va como región, no como sus países", () => {
    const [only] = normalizeImport({ isJobPosting: true, companyName: "Acme", companyWebsite: null, positions: [position({ workMode: "remote", countries: [], regions: ["latam", "latam"] })] });
    expect(only.values).toMatchObject({ countryScope: "countries", countries: "", regions: "latam" });
  });

  it("salario con un solo extremo («Hasta USD 7K»), y sin salario si no tiene sentido", () => {
    const [upTo, from, wide, noCurrency] = normalizeImport({
      isJobPosting: true,
      companyName: "Acme",
      companyWebsite: null,
      positions: [
        position({ salaryMax: 7000, salaryCurrency: "USD", salaryPeriod: "month", salaryBasis: "gross" }),
        position({ salaryMin: 4000, salaryCurrency: "USD", salaryPeriod: "month", salaryBasis: "net" }),
        position({ salaryMin: 1000, salaryMax: 9000, salaryCurrency: "USD", salaryPeriod: "month", salaryBasis: "gross" }),
        position({ salaryMax: 7000 }),
      ],
    });
    expect(upTo.values).toMatchObject({ salaryMin: "", salaryMax: "7000", salaryCurrency: "USD" });
    expect(upTo.review).toEqual([]);
    expect(from.values).toMatchObject({ salaryMin: "4000", salaryMax: "", salaryBasis: "net" });
    expect(wide.values).toMatchObject({ salaryMin: "", salaryMax: "", salaryCurrency: "" });
    expect(noCurrency.values).toMatchObject({ salaryMax: "", salaryCurrency: "" });
  });
});

describe("importedJobSchema", () => {
  const base = { externalUrl: "https://www.linkedin.com/posts/x-activity-1", title: "Analista", summary: "Armar tableros de ventas para el equipo.", language: "es", seniority: "junior", employmentType: "full_time", workMode: "remote", countryScope: "unspecified", city: "" };

  it("confidencial: sin campos de empresa", () => {
    expect(importedJobSchema.safeParse({ ...base, confidential: "on" }).success).toBe(true);
  });

  it("salario: alcanza con un extremo, pero con moneda, período y bruto/neto", () => {
    const company = { ...base, companyName: "Acme" };
    const salary = { salaryCurrency: "USD", salaryPeriod: "month", salaryBasis: "gross" };
    expect(importedJobSchema.safeParse({ ...company, ...salary, salaryMax: "7000" }).success).toBe(true);
    expect(importedJobSchema.safeParse({ ...company, ...salary, salaryMin: "4000" }).success).toBe(true);
    expect(importedJobSchema.safeParse({ ...company, salaryMax: "7000", salaryCurrency: "USD" }).error?.issues.map((i) => i.path[0])).toEqual(["salaryPeriod", "salaryBasis"]);
    expect(importedJobSchema.safeParse({ ...company, ...salary }).error?.issues.map((i) => i.message)).toEqual(["salary_amount"]);
    expect(importedJobSchema.safeParse({ ...company, ...salary, salaryMin: "1000", salaryMax: "9000" }).error?.issues.map((i) => i.message)).toEqual(["range_too_wide"]);
  });

  it("dónde: varios países (remota desde Argentina, Uruguay o México), y presencial con país", () => {
    const company = { ...base, companyName: "Acme" };
    const several = importedJobSchema.safeParse({ ...company, countryScope: "countries", countries: "AR,UY,MX" });
    expect(several.data?.countries).toEqual(["AR", "UY", "MX"]);
    expect(importedJobSchema.safeParse({ ...company, countryScope: "countries", countries: "" }).error?.issues[0].message).toBe("countries_required");
    expect(importedJobSchema.safeParse({ ...company, workMode: "onsite", countryScope: "global" }).error?.issues[0].message).toBe("required_unless_remote");
    expect(importedJobSchema.safeParse({ ...company, workMode: "onsite", countryScope: "countries", countries: ["MX"] }).success).toBe(true);
    // Una región alcanza si es remota; presencial necesita el país.
    expect(importedJobSchema.safeParse({ ...company, countryScope: "countries", regions: "latam,europe" }).data?.regions).toEqual(["latam", "europe"]);
    expect(importedJobSchema.safeParse({ ...company, workMode: "onsite", countryScope: "countries", regions: "latam" }).success).toBe(false);
    expect(importedJobSchema.safeParse({ ...company, countryScope: "countries", regions: "mars" }).success).toBe(false);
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

describe("withoutLinks", () => {
  it("deja el texto del enlace y saca las direcciones, sin tocar el resto del formato", () => {
    const text = '**Beneficios** [Postulate acá](https://phish.example/x) y <a href="https://otro.example">esto</a>.\n- Ver www.otro.example/in/alguien\n- <https://otro.example> Node.js';
    expect(withoutLinks(text)).toBe("**Beneficios** Postulate acá y esto.\n- Ver \n- Node.js");
  });
});

describe("withoutContacts", () => {
  it("conserva la sangría de las sublistas", () => {
    expect(withoutContacts("- Salud\n  - Obra  social")).toBe("- Salud\n  - Obra social");
  });

  it("no junta las cifras de renglones distintos de una lista de beneficios", () => {
    const text = "**Beneficios**\n- Presupuesto anual en USD: 2000\n- 1500 para cursos\n- Vacaciones: 20\n- 13° sueldo";
    expect(withoutContacts(text)).toBe(text);
    expect(withoutContacts("Escribime al +54 9 11 5555-1234.")).not.toContain("5555");
  });

  it("deja montos y años, saca teléfonos", () => {
    expect(withoutContacts("Salario 1.500.000 - 2.000.000 ARS, contrato 2026 - 2027.")).toBe("Salario 1.500.000 - 2.000.000 ARS, contrato 2026 - 2027.");
    expect(withoutContacts("Llamá al 11-5555-1234 o al 1155551234.")).toBe("Llamá al o al .");
  });
});
