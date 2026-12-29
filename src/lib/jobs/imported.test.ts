import { describe, expect, it } from "vitest";
import { importedJobSchema } from "@/lib/validation/import";
import { importedColumns, importedFormValues } from "./imported";

const job = {
  employer_name: "Acme SA" as string | null,
  employer_website: "https://acme.example.com" as string | null,
  external_url: "https://acme.example.com/empleos/7",
  title: "Analista de datos",
  summary: "Analizar datos de ventas y armar tableros para el equipo comercial.",
  language: "es" as const,
  seniority: "semi_senior" as const,
  employment_type: "full_time" as const,
  work_mode: "hybrid" as "hybrid" | "remote",
  is_global: false,
  countries: ["UY", "AR"],
  regions: [] as string[],
  city: "Montevideo" as string | null,
  salary_min: 3000 as number | null,
  salary_max: 4000 as number | null,
  salary_currency: "USD" as "USD" | null,
  salary_period: "month" as "month" | null,
  salary_basis: "gross" as "gross" | null,
  valid_through: "2027-03-31T23:59:59-03:00",
};

/** Abrir una importada para editarla y guardarla sin tocar nada tiene que dejarla igual. */
function roundTrip(stored: typeof job, requirements: { name: string; years: number | null }[] = []) {
  const parsed = importedJobSchema.safeParse(importedFormValues(stored, requirements));
  if (!parsed.success) throw new Error(JSON.stringify(parsed.error.issues));
  return { columns: importedColumns(parsed.data), requirements: parsed.data.requirements };
}

describe("editar una oferta importada", () => {
  it("el formulario con lo guardado se valida y vuelve a guardar lo mismo", () => {
    const { columns } = roundTrip(job);
    expect(columns).toMatchObject({
      employer_name: job.employer_name,
      employer_website: job.employer_website,
      external_url: job.external_url,
      title: job.title,
      language: "es",
      seniority: "semi_senior",
      employment_type: "full_time",
      work_mode: "hybrid",
      countries: ["UY", "AR"],
      regions: [],
      is_global: false,
      city: "Montevideo",
      salary_min: 3000,
      salary_max: 4000,
      salary_currency: "USD",
      salary_period: "month",
      salary_basis: "gross",
    });
    expect(new Date(columns.valid_through).getTime()).toBe(new Date(job.valid_through).getTime());
    // El resumen pasa por el mismo limpiador que al importarla: no se pierde el texto.
    expect(columns.summary).toContain("Analizar datos de ventas");
  });

  it("una oferta confidencial sigue sin nombre ni sitio", () => {
    const values = importedFormValues({ ...job, employer_name: null, employer_website: null }, []);
    expect(values.confidential).toBe("on");
    const { columns } = roundTrip({ ...job, employer_name: null, employer_website: null });
    expect(columns.employer_name).toBeNull();
    expect(columns.employer_website).toBeNull();
  });

  it("sin salario, sin ciudad y sin fecha de cierre sigue igual", () => {
    const bare = { ...job, salary_min: null, salary_max: null, salary_currency: null, salary_period: null, salary_basis: null, city: null, valid_through: "infinity", work_mode: "remote" as const };
    const { columns } = roundTrip(bare);
    expect(columns).toMatchObject({ salary_min: null, salary_max: null, salary_currency: null, salary_period: null, salary_basis: null, city: null, valid_through: "infinity" });
  });

  it("el salario de un solo extremo se conserva", () => {
    const { columns } = roundTrip({ ...job, salary_min: null, salary_max: 7000 });
    expect(columns).toMatchObject({ salary_min: null, salary_max: 7000, salary_currency: "USD" });
  });

  it("global y regiones se distinguen de «sin especificar»", () => {
    expect(importedFormValues({ ...job, is_global: true, countries: [] }, []).countryScope).toBe("global");
    expect(importedFormValues({ ...job, countries: [], regions: ["latam"] }, []).countryScope).toBe("countries");
    expect(importedFormValues({ ...job, countries: [] }, []).countryScope).toBe("unspecified");
    const { columns } = roundTrip({ ...job, work_mode: "remote", countries: [], regions: ["latam"] });
    expect(columns).toMatchObject({ countries: [], regions: ["latam"], is_global: false });
  });

  it("los requisitos con años se conservan, en orden", () => {
    const { requirements } = roundTrip(job, [
      { name: "Power BI", years: 2 },
      { name: "SQL", years: null },
    ]);
    expect(requirements).toEqual([
      { name: "Power BI", years: 2 },
      { name: "SQL", years: undefined },
    ]);
  });
});
