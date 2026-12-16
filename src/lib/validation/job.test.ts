import { describe, expect, it } from "vitest";
import { jobSchema } from "./job";

const valid = {
  title: "Frontend Junior",
  description: "Vas a trabajar con React y TypeScript en un equipo chico.",
  language: "es",
  area: "technology",
  seniority: "junior",
  employmentType: "full_time",
  workMode: "remote",
  countryScope: "unspecified",
  countries: [],
  salaryNegotiable: false,
  city: "",
  salaryMin: "1000",
  salaryMax: "1500",
  salaryCurrency: "USD",
  salaryPeriod: "month",
  salaryBasis: "gross",
  requirements: [],
  question1: { type: "none", prompt: "", options: "" },
  question2: { type: "none", prompt: "", options: "" },
  applyMode: "pistaklero",
  externalUrl: "",
};

const errorPaths = (input: object) => jobSchema.safeParse(input).error?.issues.map((i) => i.path.join(".")) ?? [];

describe("jobSchema", () => {
  it("acepta una oferta remota con salario", () => {
    const job = jobSchema.parse(valid);
    expect(job.salaryMin).toBe(1000);
    expect(job.countries).toEqual([]);
  });

  it("el país es opcional, pero «Elegir regiones o países» pide al menos uno", () => {
    expect(errorPaths({ ...valid, workMode: "onsite" })).toEqual([]);
    expect(errorPaths({ ...valid, countryScope: "countries" })).toContain("countries");
    expect(jobSchema.parse({ ...valid, countryScope: "countries", countries: ["AR", "UY"] }).countries).toEqual(["AR", "UY"]);
    expect(errorPaths({ ...valid, countryScope: "countries", countries: ["XX"] })).toContain("countries.0");
  });

  it("el salario es opcional: los dos montos o ninguno", () => {
    expect(errorPaths({ ...valid, salaryMin: "", salaryMax: "" })).toEqual([]);
    expect(jobSchema.parse({ ...valid, salaryMin: "", salaryMax: "" }).salaryMin).toBeUndefined();
    expect(errorPaths({ ...valid, salaryMin: "1000", salaryMax: "" })).toContain("salaryMax");
    expect(errorPaths({ ...valid, salaryMin: "", salaryMax: "1000" })).toContain("salaryMin");
  });

  it.each([
    ["el máximo es menor al mínimo", "1500", "1000"],
    ["el rango es demasiado amplio", "1000", "5000"],
  ])("rechaza el salario cuando %s", (_, salaryMin, salaryMax) => {
    expect(errorPaths({ ...valid, salaryMin, salaryMax })).toContain("salaryMax");
  });

  it("con un solo monto, pide el otro", () => {
    expect(errorPaths({ ...valid, salaryMin: "" })).toContain("salaryMin");
  });

  it("una pregunta de opción única necesita entre 2 y 5 opciones", () => {
    const one = { ...valid, question1: { type: "single_choice", prompt: "¿Inglés?", options: "Sí" } };
    expect(errorPaths(one)).toContain("question1Options");
    const ok = { ...valid, question1: { type: "single_choice", prompt: "¿Inglés?", options: "Básico\nIntermedio\n\nAvanzado" } };
    expect(jobSchema.parse(ok).question1.optionList).toEqual(["Básico", "Intermedio", "Avanzado"]);
  });

  it("una pregunta necesita enunciado", () => {
    expect(errorPaths({ ...valid, question2: { type: "short_text", prompt: "", options: "" } })).toContain("question2Prompt");
  });

  it("acepta hasta 15 requisitos, con años opcionales", () => {
    const job = jobSchema.parse({ ...valid, requirements: [{ name: " Python ", years: "8" }, { name: "RAG", years: "" }] });
    expect(job.requirements).toEqual([{ name: "Python", years: 8 }, { name: "RAG", years: undefined }]);
    const many = Array.from({ length: 16 }, (_, i) => ({ name: `Requisito ${i}`, years: "" }));
    expect(errorPaths({ ...valid, requirements: many })).toContain("requirements");
  });

  it("un requisito necesita nombre y años razonables", () => {
    expect(errorPaths({ ...valid, requirements: [{ name: "", years: "3" }] })).toContain("requirements.0.name");
    expect(errorPaths({ ...valid, requirements: [{ name: "Go", years: "99" }] })).toContain("requirements.0.years");
  });

  it("postular en otro sitio pide el link (y lo pasa a https)", () => {
    expect(errorPaths({ ...valid, applyMode: "external" })).toEqual(["externalUrl"]);
    expect(jobSchema.parse({ ...valid, applyMode: "external", externalUrl: "empresa.com/empleos" }).externalUrl).toBe("https://empresa.com/empleos");
  });

  it("con postulación externa, las preguntas filtro no se validan", () => {
    expect(errorPaths({ ...valid, applyMode: "external", externalUrl: "https://empresa.com", question1: { type: "short_text", prompt: "", options: "" } })).toEqual([]);
  });
});

describe("fecha de cierre", () => {
  it("es opcional y de hoy en adelante", () => {
    expect(jobSchema.parse({ ...valid, validThrough: "" }).validThrough).toBeUndefined();
    expect(jobSchema.parse({ ...valid, validThrough: "2099-12-31" }).validThrough).toBe("2099-12-31");
    expect(errorPaths({ ...valid, validThrough: "2020-01-01" })).toEqual(["validThrough"]);
  });

  it("no acepta fechas que no existen o fuera de rango", () => {
    for (const validThrough of ["2030-02-30", "31/12/2030", "9999-12-31"]) {
      expect(errorPaths({ ...valid, validThrough }), validThrough).toContain("validThrough");
    }
  });
});
