import { describe, expect, it } from "vitest";
import { findTemplate, JOB_TEMPLATES } from "./templates";

describe("plantillas de roles", () => {
  it("tienen slugs únicos", () => {
    expect(new Set(JOB_TEMPLATES.map((t) => t.slug)).size).toBe(JOB_TEMPLATES.length);
  });

  it.each(JOB_TEMPLATES)("$slug sugiere requisitos válidos (hasta 15, de hasta 60 caracteres)", (template) => {
    expect(template.requirements.length).toBeGreaterThan(0);
    expect(template.requirements.length).toBeLessThanOrEqual(15);
    for (const { es, en } of template.requirements) {
      expect(es.length).toBeLessThanOrEqual(60);
      expect(en.length).toBeLessThanOrEqual(60);
    }
  });

  it.each(JOB_TEMPLATES)("$slug cumple las reglas del formulario en los dos idiomas", (template) => {
    for (const locale of ["es", "en"] as const) {
      expect(template[locale].title.length).toBeLessThanOrEqual(100);
      expect(template[locale].description.length).toBeGreaterThanOrEqual(20);
      expect(template[locale].description.length).toBeLessThanOrEqual(8000);
      expect(template[locale].description).not.toMatch(/<[a-z]/i);
    }
  });

  it("findTemplate ignora valores desconocidos", () => {
    expect(findTemplate("frontend-junior")?.seniority).toBe("junior");
    expect(findTemplate("../../etc")).toBeUndefined();
    expect(findTemplate(["frontend-junior"])).toBeUndefined();
  });
});
