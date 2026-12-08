import { describe, expect, it } from "vitest";
import { allowedSkills, feedbackLabels, feedbackMessage, suggestionsFor } from "./feedback";

const requirements = [
  { name: "React.js", years: 2 },
  { name: "TypeScript", years: null },
  { name: "SQL", years: 1 },
];

describe("feedbackMessage", () => {
  it("arma el descarte con los requisitos (y sus años), el perfil y las condiciones", () => {
    const message = feedbackMessage({
      mode: "reject",
      language: "es",
      jobTitle: "Full Stack",
      skills: ["React.js", "TypeScript", "SQL"],
      criteria: ["leadership", "salary"],
      requirements,
    });
    expect(message).toBe(
      "¡Gracias por postularte a Full Stack! Revisamos tu perfil con atención.\n\n" +
        "Para este puesto priorizamos experiencia con React.js (al menos 2 años), TypeScript y SQL (al menos 1 año). " +
        "Además, buscábamos experiencia liderando equipos. También tuvimos en cuenta las expectativas salariales.\n\n" +
        "En esta oportunidad avanzamos con perfiles más cercanos a eso, pero nos gustó conocerte: te deseamos mucha suerte en la búsqueda."
    );
  });

  it("sin habilidades, el perfil abre la frase; solo condiciones, también", () => {
    expect(feedbackMessage({ mode: "reject", language: "es", jobTitle: "X", skills: [], criteria: ["experience", "communication"] })).toContain(
      "Para este puesto priorizamos más años de experiencia en roles similares y habilidades de comunicación."
    );
    expect(feedbackMessage({ mode: "reject", language: "en", jobTitle: "X", skills: [], criteria: ["location"] })).toContain(
      "For this role we took into account location and work mode."
    );
  });

  it("puesto cubierto y búsqueda cancelada", () => {
    const filled = feedbackMessage({ mode: "filled", language: "en", jobTitle: "Data Analyst", skills: ["SQL"], criteria: [] });
    expect(filled).toContain("we've filled the position");
    expect(filled).toContain("For this role we prioritized experience with SQL.");
    const cancelled = feedbackMessage({ mode: "cancelled", language: "es", jobTitle: "Data Analyst", skills: ["SQL"], criteria: ["salary"] });
    expect(cancelled).toContain("No tiene que ver con tu perfil.");
    expect(cancelled).not.toContain("SQL");
  });
});

describe("sugerencias y etiquetas", () => {
  it("suma sugerencias del área solo con pocos requisitos, sin repetir", () => {
    expect(suggestionsFor("data", "es", requirements)).toEqual([]);
    expect(suggestionsFor("data", "es", [{ name: "sql", years: null }])).not.toContain("SQL");
    expect(suggestionsFor("other", "es", [])).toEqual([]);
    expect(suggestionsFor(null, "es", [])).toEqual([]);
    expect(allowedSkills("data", "en", [{ name: "dbt", years: null }]).has("Power BI")).toBe(true);
  });

  it("traduce los criterios e ignora claves desconocidas", () => {
    expect(feedbackLabels("es", ["SQL"], ["leadership", "nope"])).toEqual(["SQL", "Experiencia liderando equipos"]);
  });
});
