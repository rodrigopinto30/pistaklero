import { describe, expect, it } from "vitest";
import { searchOptions } from "./search-options";
import { canonicalTimeZone, offsetLabel, timeZoneCity, timeZoneLabel, timeZoneOptions } from "./timezones";

const DEC = new Date("2026-12-18T12:00:00Z");
const JUL = new Date("2026-07-01T12:00:00Z");

describe("canonicalTimeZone", () => {
  it("acepta zonas reales, también con otro nombre o con minúsculas", () => {
    expect(canonicalTimeZone("Europe/Madrid")).toBe("Europe/Madrid");
    expect(canonicalTimeZone("UTC")).toBe("UTC");
    expect(canonicalTimeZone("America/Argentina/Buenos_Aires")).toBe(canonicalTimeZone("America/Buenos_Aires"));
    expect(canonicalTimeZone("europe/madrid")).toBe("Europe/Madrid");
  });

  it("rechaza lo que no es una zona, sin romper", () => {
    for (const bad of ["", "Madrid", "Mars/Olympus", "../etc/passwd", "<script>", "a".repeat(80), "Europe/Madrid; drop table jobs"]) {
      expect(canonicalTimeZone(bad)).toBeNull();
    }
    expect(canonicalTimeZone(null)).toBeNull();
    expect(canonicalTimeZone(undefined)).toBeNull();
  });
});

describe("nombres de zona", () => {
  it("muestra la ciudad con su diferencia con UTC, al día con el horario de verano", () => {
    expect(timeZoneCity("America/Buenos_Aires")).toBe("Buenos Aires");
    expect(timeZoneLabel("America/Argentina/Buenos_Aires", "es", DEC)).toBe("Buenos Aires (GMT-3)");
    expect(offsetLabel("Europe/Madrid", DEC)).toBe("GMT+1");
    expect(offsetLabel("Europe/Madrid", JUL)).toBe("GMT+2");
    expect(timeZoneLabel("Asia/Kolkata", "es", DEC)).toBe("Kolkata (GMT+5:30)");
    expect(timeZoneLabel("UTC", "es", DEC)).toBe("UTC");
  });

  it("usa el nombre actual de las ciudades que cambiaron", () => {
    expect(timeZoneCity("Asia/Calcutta")).toBe("Kolkata");
    expect(timeZoneCity("America/Bogota", "es")).toBe("Bogotá");
    expect(timeZoneCity("America/Bogota", "en")).toBe("Bogota");
    expect(timeZoneCity("America/Mexico_City", "es")).toBe("Ciudad de México");
    expect(timeZoneCity("America/Montevideo", "es")).toBe("Montevideo");
    expect(timeZoneCity("Europe/Kiev")).toBe("Kyiv");
  });
});

describe("timeZoneOptions", () => {
  const options = timeZoneOptions("es", DEC);
  const names = (query: string) => searchOptions(options, query).map((option) => option.name);

  it("lista cientos de zonas, en orden alfabético y con UTC", () => {
    expect(options.length).toBeGreaterThan(300);
    expect(options.some((option) => option.code === "UTC")).toBe(true);
    expect(options.map((o) => o.name)).toEqual([...options.map((o) => o.name)].sort(new Intl.Collator("es").compare));
  });

  it("sin escribir, las habituales van primero y el resto sigue en orden alfabético", () => {
    const list = searchOptions(options, "");
    const popular = list.filter((option) => option.popular);
    expect(list.slice(0, popular.length)).toEqual(popular);
    expect(popular.length).toBeGreaterThan(15);
    expect(popular.map((option) => option.name)).toContain("Buenos Aires (GMT-3)");
    expect(list.slice(popular.length).every((option) => !option.popular)).toBe(true);
  });

  it("se busca por ciudad o por país, y las habituales van primero", () => {
    expect(names("buenos aires")[0]).toBe("Buenos Aires (GMT-3)");
    expect(names("argentina")).toContain("Buenos Aires (GMT-3)");
    expect(names("argentina")[0]).toBe("Buenos Aires (GMT-3)");
    expect(names("bogota")[0]).toBe("Bogotá (GMT-5)");
    expect(names("sao paulo")[0]).toBe("São Paulo (GMT-3)");
    expect(names("madrid")[0]).toBe("Madrid (GMT+1)");
    expect(names("new york")[0]).toBe("Nueva York (GMT-5)");
    expect(names("nueva york")[0]).toBe("Nueva York (GMT-5)");
    expect(names("oriental")).toContain("Nueva York (GMT-5)");
    expect(names("zzzz")).toEqual([]);
  });
});
