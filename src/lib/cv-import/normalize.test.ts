import { describe, expect, it } from "vitest";
import type { ExtractedCv } from "./schema";
import { clip, cvDate, cvUrl, missingFromProfile, normalizeCv } from "./normalize";

const empty: ExtractedCv = {
  isCv: true,
  headline: null,
  bio: null,
  country: null,
  city: null,
  githubUrl: null,
  linkedinUrl: null,
  websiteUrl: null,
  languages: [],
  skills: [],
  experiences: [],
  education: [],
  certifications: [],
  projects: [],
  achievements: [],
};
const catalog = [
  { id: "11111111-1111-4111-8111-111111111111", name_es: "React", name_en: "React" },
  { id: "22222222-2222-4222-8222-222222222222", name_es: "Node.js", name_en: "Node.js" },
  { id: "33333333-3333-4333-8333-333333333333", name_es: "Gestión de proyectos", name_en: "Project management" },
];

describe("cvDate", () => {
  it.each([
    ["2024-03", "2024-03-01"],
    ["2024", "2024-01-01"],
    ["2024-02-29", "2024-02-29"],
    ["2023-02-29", ""],
    ["marzo 2024", ""],
    ["1900", ""],
    [null, ""],
  ])("%s → %s", (input, expected) => expect(cvDate(input)).toBe(expected));
});

describe("cvUrl y clip", () => {
  it("normaliza a https y descarta lo que no es un enlace", () => {
    expect(cvUrl("linkedin.com/in/ana")).toBe("https://linkedin.com/in/ana");
    expect(cvUrl("http://ana.dev")).toBe("https://ana.dev");
    expect(cvUrl("javascript:alert(1)")).toBe("");
    expect(cvUrl(null)).toBe("");
  });

  it("recorta sin cortar palabras", () => {
    expect(clip("uno dos tres cuatro", 10)).toBe("uno dos");
    expect(clip("  corto  ", 10)).toBe("corto");
  });
});

describe("normalizeCv", () => {
  it("carga todas las experiencias, con fechas ISO y sin fin si sigue en curso", () => {
    const cv = normalizeCv(
      {
        ...empty,
        experiences: [
          { title: "Dev", company: "Uno", startDate: "2023-05", endDate: "2024", current: true, description: "- Hice cosas" },
          { title: "Pasante", company: "Dos", startDate: "2021", endDate: "2022-12", current: false, description: null },
          { title: "Freelance", company: "Tres", startDate: null, endDate: null, current: false, description: null },
          { title: "Analista", company: "Cuatro", startDate: "2019-01", endDate: "2020-06", current: false, description: null },
          { title: "", company: "Sin puesto", startDate: null, endDate: null, current: false, description: null },
        ],
      },
      catalog,
      "es"
    );
    expect(cv.experience).toHaveLength(4);
    expect(cv.experience[0]).toEqual({ title: "Dev", companyName: "Uno", startDate: "2023-05-01", endDate: "", current: true, description: "- Hice cosas" });
    expect(cv.experience[1]).toMatchObject({ startDate: "2021-01-01", endDate: "2022-12-01" });
  });

  it("solo deja país, idiomas y habilidades que existen en el sitio", () => {
    const cv = normalizeCv(
      {
        ...empty,
        country: "uy",
        languages: [
          { code: "EN", level: "full_professional" },
          { code: "es", level: "native" },
          { code: "en", level: "elementary" },
          { code: "klingon", level: null },
        ],
        skills: ["react", "NodeJS", "Gestion de proyectos", "Cobol"],
      },
      catalog,
      "es"
    );
    expect(cv.basics.country).toBe("UY");
    expect(cv.languages).toEqual([
      { code: "en", level: "full_professional" },
      { code: "es", level: "native" },
    ]);
    expect(cv.skills.map((s) => s.name)).toEqual(["React", "Node.js", "Gestión de proyectos"]);
  });
});

describe("missingFromProfile", () => {
  it("agrega solo lo que falta y no pisa lo cargado", () => {
    const cv = normalizeCv(
      {
        ...empty,
        headline: "Frontend",
        city: "Montevideo",
        languages: [{ code: "en", level: "native" }, { code: "pt", level: null }],
        skills: ["React", "Node.js"],
        experiences: [
          { title: "Dev", company: "Uno", startDate: "2023", endDate: null, current: true, description: null },
          { title: "Pasante", company: "Dos", startDate: "2021", endDate: "2022", current: false, description: null },
        ],
      },
      catalog,
      "es"
    );
    const missing = missingFromProfile(cv, {
      basics: { headline: "Ya tengo titular", bio: "", country: "", city: "", githubUrl: "", linkedinUrl: "", websiteUrl: "" },
      languages: ["en"],
      skillIds: [catalog[0].id],
      experience: [{ title: "DEV", companyName: "uno" }],
      education: [],
      certification: [],
      project: [],
      achievement: [],
    });
    expect(missing.basics).toMatchObject({ headline: "", city: "Montevideo" });
    expect(missing.languages.map((l) => l.code)).toEqual(["pt"]);
    expect(missing.skills.map((s) => s.name)).toEqual(["Node.js"]);
    expect(missing.experience.map((e) => e.title)).toEqual(["Pasante"]);
  });
});

describe("logros", () => {
  it("limpia los logros del CV y no repite los que ya están en el perfil", () => {
    const cv = normalizeCv(
      {
        ...empty,
        achievements: [
          { title: "Primer puesto en hackatón", context: "hackathon", description: "Un mapa de rampas.", result: "1.º de 40", date: "2024-05", url: "mapa.example.com" },
          { title: "Mentoría", context: "volunteering", description: "", result: null, date: null, url: null },
          { title: "Bot de turnos", context: "personal_project", description: "Un bot que da turnos.", result: null, date: "fecha rara", url: "http://inseguro.example.com" },
        ],
      },
      catalog,
      "es"
    );
    // Sin descripción no se puede guardar: se descarta.
    expect(cv.achievement).toEqual([
      { title: "Primer puesto en hackatón", context: "hackathon", description: "Un mapa de rampas.", result: "1.º de 40", achievedOn: "2024-05-01", url: "https://mapa.example.com" },
      { title: "Bot de turnos", context: "personal_project", description: "Un bot que da turnos.", result: "", achievedOn: "", url: "https://inseguro.example.com" },
    ]);
    const missing = missingFromProfile(cv, {
      basics: { headline: "", bio: "", country: "", city: "", githubUrl: "", linkedinUrl: "", websiteUrl: "" },
      languages: [],
      skillIds: [],
      experience: [],
      education: [],
      certification: [],
      project: [],
      achievement: [{ title: "primer puesto en HACKATON" }],
    });
    expect(missing.achievement.map((a) => a.title)).toEqual(["Bot de turnos"]);
  });
});
