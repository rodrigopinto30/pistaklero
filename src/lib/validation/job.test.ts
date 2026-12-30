import { describe, expect, it } from "vitest";
import { canonicalTimeZone } from "@/lib/timezones";
import { jobFormValues, jobSchema } from "./job";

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
  flexibleHours: false,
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

  it("el horario es opcional: las dos horas, distintas, y con zona horaria", () => {
    const hours = { workHoursStart: "09:00", workHoursEnd: "18:00", workTimezone: "Europe/Madrid" };
    expect(errorPaths({ ...valid, ...hours })).toEqual([]);
    expect(jobSchema.parse({ ...valid, ...hours })).toMatchObject(hours);
    // Un nombre con otra forma de la misma zona se guarda con el nombre que usa el motor de fechas.
    expect(jobSchema.parse({ ...valid, ...hours, workTimezone: "America/Argentina/Buenos_Aires" }).workTimezone).toBe(canonicalTimeZone("America/Argentina/Buenos_Aires"));
    // Sin nada, o solo la zona o solo «flexible», también vale.
    expect(errorPaths({ ...valid, workHoursStart: "", workHoursEnd: "", workTimezone: "" })).toEqual([]);
    expect(errorPaths({ ...valid, workTimezone: "Europe/Madrid", flexibleHours: true })).toEqual([]);
    // De noche a la mañana (cruza la medianoche) es válido; la misma hora dos veces, no.
    expect(errorPaths({ ...valid, ...hours, workHoursStart: "22:00", workHoursEnd: "06:00" })).toEqual([]);
    expect(errorPaths({ ...valid, ...hours, workHoursEnd: "09:00" })).toContain("workHoursEnd");
    // Una sola hora, o las horas sin zona, no dicen nada.
    expect(errorPaths({ ...valid, ...hours, workHoursEnd: "" })).toContain("workHoursEnd");
    expect(errorPaths({ ...valid, ...hours, workHoursStart: "" })).toContain("workHoursStart");
    expect(errorPaths({ ...valid, ...hours, workTimezone: "" })).toContain("workTimezone");
  });

  it("rechaza horas y zonas que no existen", () => {
    const hours = { workHoursStart: "09:00", workHoursEnd: "18:00", workTimezone: "Europe/Madrid" };
    for (const bad of ["24:00", "9:00", "09:60", "ab:cd", "09:00:00"]) expect(errorPaths({ ...valid, ...hours, workHoursStart: bad })).toContain("workHoursStart");
    for (const bad of ["Madrid", "Mars/Olympus", "../etc/passwd", "UTC+3", "<script>"]) expect(errorPaths({ ...valid, ...hours, workTimezone: bad })).toContain("workTimezone");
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

describe("jobFormValues", () => {
  it("junta requisitos, países y regiones, que formValues dejaría con un solo valor", () => {
    const data = new FormData();
    data.set("title", "Backend");
    data.append("requirementName", "React");
    data.append("requirementYears", "2");
    data.append("requirementName", "Testing");
    data.append("requirementYears", "");
    data.append("requirementName", "");
    data.append("requirementYears", "");
    data.append("regions", "latam");
    data.append("regions", "europe");
    data.append("countries", "AR");
    data.append("countries", "UY");
    const values = jobFormValues(data);
    expect(values.title).toBe("Backend");
    expect(JSON.parse(values.requirements)).toEqual([
      { name: "React", years: "2" },
      { name: "Testing", years: "" },
    ]);
    expect(values.regions).toBe("latam,europe");
    expect(values.countries).toBe("AR,UY");
  });

  it("sin listas, las deja vacías (no se pierde la clave)", () => {
    expect(jobFormValues(new FormData())).toEqual({ requirements: "[]", countries: "", regions: "" });
  });
});
