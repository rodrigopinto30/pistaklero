import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { countriesOfRegions, REGION_CODES, REGION_COUNTRIES, regionsFromText } from "./regions";

describe("regiones", () => {
  // La base tiene la misma lista (public.region_countries): si cambia una, tiene que cambiar la otra.
  it("la migración carga los mismos países por región", () => {
    const sql = readFileSync("supabase/migrations/20261210170000_regiones.sql", "utf8");
    const rows = [...sql.matchAll(/\('([a-z_]+)', '([A-Z]{2})'\)/g)].map(([, region, country]) => `${region}:${country}`);
    const expected = REGION_CODES.flatMap((region) => REGION_COUNTRIES[region].map((country) => `${region}:${country}`));
    expect(rows.sort()).toEqual(expected.sort());
  });

  it("Perú está en LATAM; las regiones se expanden sin repetir", () => {
    expect(REGION_COUNTRIES.latam).toContain("PE");
    expect(countriesOfRegions(["latam", "north_america"]).filter((c) => c === "MX")).toHaveLength(1);
    expect(countriesOfRegions(["nope"])).toEqual([]);
  });

  it("reconoce regiones escritas en una ubicación", () => {
    expect(regionsFromText("Remote - LATAM")).toEqual(["latam"]);
    expect(regionsFromText("Remoto, Latinoamérica")).toEqual(["latam"]);
    expect(regionsFromText("Remote (Europe)")).toEqual(["europe"]);
    expect(regionsFromText("APAC")).toEqual(["asia"]);
    expect(regionsFromText("Buenos Aires, Argentina")).toEqual([]);
    expect(regionsFromText("Remoto, África")).toEqual(["africa"]);
    expect(regionsFromText("Remoto desde Oceanía")).toEqual(["oceania"]);
    expect(regionsFromText("Remote - US/EU overlap")).toEqual([]);
    expect(regionsFromText("Eurasia Group")).toEqual([]);
  });
});
