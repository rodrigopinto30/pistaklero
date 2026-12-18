import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COUNTRY_CODES, countryOptions } from "./geo";
import { REGION_COUNTRIES } from "./regions";

describe("países", () => {
  it("no hay códigos repetidos y todos son de dos letras", () => {
    expect(new Set(COUNTRY_CODES).size).toBe(COUNTRY_CODES.length);
    expect(COUNTRY_CODES.every((code) => /^[A-Z]{2}$/.test(code))).toBe(true);
  });

  it("cada país de una región se puede elegir también como país", () => {
    const missing = Object.values(REGION_COUNTRIES).flat().filter((code) => !(COUNTRY_CODES as readonly string[]).includes(code));
    expect(missing).toEqual([]);
  });

  it("cada país tiene su bandera en public/flags", () => {
    const missing = COUNTRY_CODES.filter((code) => !existsSync(`public/flags/${code.toLowerCase()}.svg`));
    expect(missing).toEqual([]);
  });

  it("la lista sale en orden alfabético del idioma y con nombre propio (no el código)", () => {
    for (const locale of ["es", "en"]) {
      const options = countryOptions(locale);
      const names = options.map((o) => o.name);
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, locale)));
      expect(options.filter((o) => o.name === o.code)).toEqual([]);
    }
  });
});
