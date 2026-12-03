import { describe, expect, it } from "vitest";
import { describeLanguages, languagesFromForm, languagesSchema, parseLanguages } from "./languages";

const form = (rows: [string, string][]) => {
  const data = new FormData();
  for (const [code, level] of rows) {
    data.append("languageCode", code);
    data.append("languageLevel", level);
  }
  return data;
};

describe("languagesFromForm", () => {
  it("toma las filas en orden, sin las vacías ni los idiomas repetidos", () => {
    expect(languagesFromForm(form([["en", "native"], ["", "elementary"], ["pt", ""], ["en", "elementary"]]))).toEqual([
      { code: "en", level: "native" },
      { code: "pt", level: "" },
    ]);
  });
});

describe("languagesSchema", () => {
  it("el nivel vacío queda como null", () => {
    expect(languagesSchema.parse([{ code: "pt", level: "" }])).toEqual([{ code: "pt", level: null }]);
  });

  it("rechaza idiomas o niveles que no existen", () => {
    expect(languagesSchema.safeParse([{ code: "xx", level: "" }]).success).toBe(false);
    expect(languagesSchema.safeParse([{ code: "en", level: "fluido" }]).success).toBe(false);
  });
});

describe("parseLanguages y describeLanguages", () => {
  it("ignoran datos con otra forma", () => {
    expect(parseLanguages("no es una lista")).toEqual([]);
    expect(parseLanguages([{ code: "en", level: "native" }, { code: 3 }])).toEqual([{ code: "en", level: "native" }]);
  });

  it("muestran el idioma con su nivel, o solo el idioma", () => {
    const texts = describeLanguages([{ code: "en", level: "full_professional" }, { code: "gn", level: null }], "es", (level) => `nivel ${level}`);
    expect(texts.map((l) => l.text)).toEqual(["Inglés (nivel full_professional)", "Guaraní"]);
  });
});
