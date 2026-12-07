import { describe, expect, it } from "vitest";
import { answersFromRow, answersSchema, COMPANY_SURVEY, isAnswered } from "./questions";

const candidate = {
  trainee: { min: 0, max: 1 },
  junior: { min: 1, max: 3 },
  priorities: ["salary", "tech_stack"],
  transparency: ["salary_range"],
  red_flags: ["no_salary"],
  support: "mentor",
  take_home: "up_to_2h",
  response_time: "w1_2",
};

describe("cuestionario de candidatos", () => {
  it("acepta respuestas completas", () => {
    expect(answersSchema("candidate").safeParse(candidate).success).toBe(true);
  });

  it("rechaza un rango al revés, más de 3 prioridades, repetidas u opciones inventadas", () => {
    const schema = answersSchema("candidate");
    expect(schema.safeParse({ ...candidate, junior: { min: 3, max: 1 } }).success).toBe(false);
    expect(schema.safeParse({ ...candidate, junior: { min: 0, max: 6 } }).success).toBe(false);
    expect(schema.safeParse({ ...candidate, priorities: ["salary", "team", "growth", "training"] }).success).toBe(false);
    expect(schema.safeParse({ ...candidate, priorities: ["salary", "salary"] }).success).toBe(false);
    expect(schema.safeParse({ ...candidate, support: "otra" }).success).toBe(false);
    expect(schema.safeParse({ ...candidate, red_flags: [] }).success).toBe(false);
  });

  it("pasa de las columnas guardadas a las respuestas del formulario", () => {
    const row = { user_id: "x", trainee_min: 0, trainee_max: 1, junior_min: 1, junior_max: 3, priorities: ["salary", "tech_stack"], transparency: ["salary_range"], red_flags: ["no_salary"], support: "mentor", take_home: "up_to_2h", response_time: "w1_2", created_at: "hoy" };
    expect(answersFromRow("candidate", row)).toEqual(candidate);
  });
});

describe("cuestionario de empresas", () => {
  it("'Nada formal' va sola", () => {
    const support = COMPANY_SURVEY.flatMap((s) => s.questions).find((q) => q.id === "support")!;
    expect(isAnswered(support, ["none"])).toBe(true);
    expect(isAnswered(support, ["mentor", "code_reviews"])).toBe(true);
    expect(isAnswered(support, ["none", "mentor"])).toBe(false);
  });
});
