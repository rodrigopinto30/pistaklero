import { describe, expect, it } from "vitest";
import { countryOptions, POPULAR_COUNTRY_CODES } from "./geo";
import { searchOptions } from "./search-options";

const popular = new Set<string>(POPULAR_COUNTRY_CODES);
const first = (query: string, locale = "es") => searchOptions(countryOptions(locale), query, popular)[0]?.name;

describe("buscar un país", () => {
  it("lo que se escribe de siempre encuentra el país de siempre (con 210 países)", () => {
    expect(first("arg")).toBe("Argentina"); // y no Argelia
    expect(first("uru")).toBe("Uruguay"); // y no Burundi
    expect(first("gua")).toBe("Guatemala"); // y no Guam
    expect(first("dom")).toBe("República Dominicana"); // y no Dominica
    expect(first("unidos")).toBe("Estados Unidos"); // y no Emiratos Árabes Unidos
    expect(first("mex")).toBe("México");
    expect(first("peru")).toBe("Perú");
  });

  it("el código o el nombre exactos van primero", () => {
    expect(first("ar")).toBe("Argentina");
    expect(first("dominica")).toBe("Dominica");
    expect(first("japon")).toBe("Japón");
  });

  it("los que no son habituales también se encuentran, y en inglés", () => {
    expect(first("arge")).toBe("Argentina");
    expect(first("argel")).toBe("Argelia");
    expect(first("united states", "en")).toBe("United States");
    expect(searchOptions(countryOptions("es"), "zzz", popular)).toEqual([]);
  });

  it("sin texto, la lista entera en su orden", () => {
    const options = countryOptions("es");
    expect(searchOptions(options, "  ", popular)).toEqual(options);
  });

  it("sin texto, las opciones marcadas como habituales van primero", () => {
    const options = [{ code: "a", name: "Alfa" }, { code: "b", name: "Beta", popular: true }, { code: "c", name: "Gama" }, { code: "d", name: "Delta", popular: true }];
    expect(searchOptions(options, "").map((option) => option.code)).toEqual(["b", "d", "a", "c"]);
  });
});
