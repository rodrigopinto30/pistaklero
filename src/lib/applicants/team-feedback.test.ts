import { describe, expect, it } from "vitest";
import { zodFieldErrors } from "@/lib/forms";
import {
  evaluationInputSchema,
  isRating,
  levelSummary,
  MAX_CRITERIA,
  NOTE_MAX_LENGTH,
  noteInputSchema,
  RATING_LEVELS,
  scoresKey,
  teamDetailSchema,
  teamErrorCode,
} from "./team-feedback";

const applicationId = "0b9f0b0e-3f4a-4a52-9a8e-1f6c2d9b7a11";

describe("scoresKey (cambios sin guardar)", () => {
  it("no depende del orden ni cuenta los requisitos sin puntuar", () => {
    expect(scoresKey({ Python: "5", SQL: "3" })).toBe(scoresKey({ SQL: "3", Python: "5" }));
    expect(scoresKey({ Python: "5", SQL: "" })).toBe(scoresKey({ Python: "5" }));
    expect(scoresKey({})).toBe("");
  });

  it("cambia si cambia un puntaje, si se suma uno o si se quita", () => {
    const base = scoresKey({ Python: "5" });
    expect(scoresKey({ Python: "4" })).not.toBe(base);
    expect(scoresKey({ Python: "5", SQL: "1" })).not.toBe(base);
    expect(scoresKey({})).not.toBe(base);
  });

  it("no confunde nombres que se parecen al armar la clave", () => {
    expect(scoresKey({ "a,b": "1" })).not.toBe(scoresKey({ a: "b,1" }));
  });
});

describe("la escala", () => {
  it("va de 1 a 5, en un solo lugar", () => {
    expect([...RATING_LEVELS]).toEqual([1, 2, 3, 4, 5]);
  });

  it("solo reconoce enteros de 1 a 5", () => {
    expect([1, 2, 3, 4, 5].every(isRating)).toBe(true);
    for (const value of [0, 6, -1, 3.5, "3", null, undefined, NaN]) expect(isRating(value)).toBe(false);
  });
});

describe("noteInputSchema", () => {
  it("recorta los espacios y normaliza los saltos de línea del navegador", () => {
    const parsed = noteInputSchema.parse({ applicationId, body: "  Primera\r\nSegunda\rTercera  " });
    expect(parsed.body).toBe("Primera\nSegunda\nTercera");
  });

  it("rechaza una nota vacía o de puros espacios", () => {
    expect(noteInputSchema.safeParse({ applicationId, body: "" }).success).toBe(false);
    expect(noteInputSchema.safeParse({ applicationId, body: " \n\r\n " }).success).toBe(false);
  });

  it("acepta 1000 caracteres y rechaza 1001", () => {
    expect(noteInputSchema.safeParse({ applicationId, body: "a".repeat(NOTE_MAX_LENGTH) }).success).toBe(true);
    const tooLong = noteInputSchema.safeParse({ applicationId, body: "a".repeat(NOTE_MAX_LENGTH + 1) });
    expect(tooLong.success).toBe(false);
    if (!tooLong.success) expect(zodFieldErrors(tooLong.error).body).toEqual({ code: "too_long", limit: NOTE_MAX_LENGTH });
  });

  it("pide una postulación con forma de id", () => {
    expect(noteInputSchema.safeParse({ applicationId: "no-es-un-id", body: "Hola" }).success).toBe(false);
  });

  it("no cuenta como larga una nota que solo entra con los saltos normalizados", () => {
    // 600 saltos \r\n pesan 1200 en bruto y 600 ya normalizados (más un texto): entra.
    const body = `${"\r\n".repeat(300)}hola${"\r\n".repeat(300)}`;
    expect(noteInputSchema.safeParse({ applicationId, body }).success).toBe(true);
  });
});

describe("evaluationInputSchema", () => {
  const valid = { applicationId, rating: 4, criteria: [{ name: "Python", score: 5 }] };

  it("acepta un nivel general con puntajes por requisito, o sin ellos", () => {
    expect(evaluationInputSchema.safeParse(valid).success).toBe(true);
    expect(evaluationInputSchema.safeParse({ ...valid, criteria: [] }).success).toBe(true);
  });

  it("acepta cada nivel de 1 a 5, en el general y en los puntajes", () => {
    for (const level of RATING_LEVELS) {
      expect(evaluationInputSchema.safeParse({ ...valid, rating: level, criteria: [{ name: "SQL", score: level }] }).success).toBe(true);
    }
  });

  it("rechaza 0, 6, decimales, números escritos como texto y la falta de nivel general", () => {
    for (const rating of [0, 6, 3.5, "3", null, undefined]) {
      expect(evaluationInputSchema.safeParse({ ...valid, rating }).success, `rating ${String(rating)}`).toBe(false);
    }
    for (const score of [0, 6, 3.5, "4", null, undefined]) {
      expect(evaluationInputSchema.safeParse({ ...valid, criteria: [{ name: "Python", score }] }).success, `score ${String(score)}`).toBe(false);
    }
  });

  it("sin nivel general avisa que falta («required»)", () => {
    const result = evaluationInputSchema.safeParse({ ...valid, rating: undefined });
    expect(result.success).toBe(false);
    if (!result.success) expect(zodFieldErrors(result.error).rating).toEqual({ code: "required" });
  });

  it("rechaza requisitos repetidos, campos de más y más de 15 requisitos", () => {
    const twice = [{ name: "SQL", score: 3 }, { name: "SQL", score: 4 }];
    expect(evaluationInputSchema.safeParse({ ...valid, criteria: twice }).success).toBe(false);
    expect(evaluationInputSchema.safeParse({ ...valid, criteria: [{ name: "SQL", score: 3, extra: 1 }] }).success).toBe(false);
    const many = Array.from({ length: MAX_CRITERIA + 1 }, (_, i) => ({ name: `Req ${i}`, score: 3 }));
    expect(evaluationInputSchema.safeParse({ ...valid, criteria: many.slice(0, MAX_CRITERIA) }).success).toBe(true);
    expect(evaluationInputSchema.safeParse({ ...valid, criteria: many }).success).toBe(false);
  });

  it("rechaza un nombre de requisito vacío o de más de 60 caracteres", () => {
    expect(evaluationInputSchema.safeParse({ ...valid, criteria: [{ name: "", score: 3 }] }).success).toBe(false);
    expect(evaluationInputSchema.safeParse({ ...valid, criteria: [{ name: "x".repeat(61), score: 3 }] }).success).toBe(false);
  });
});

describe("levelSummary", () => {
  it("lista del nivel más alto al más bajo y omite los que están en cero", () => {
    // [nivel 1, 2, 3, 4, 5]
    expect(levelSummary([0, 0, 2, 0, 1])).toEqual([
      { level: 5, count: 1 },
      { level: 3, count: 2 },
    ]);
  });

  it("sin calificaciones no hay resumen", () => {
    expect(levelSummary([0, 0, 0, 0, 0])).toEqual([]);
    expect(levelSummary(null)).toEqual([]);
    expect(levelSummary([])).toEqual([]);
  });

  it("no inventa niveles con datos raros", () => {
    expect(levelSummary([-3, Number.NaN, 1.9, 0, 0])).toEqual([{ level: 3, count: 1 }]);
  });
});

describe("teamErrorCode", () => {
  it("traduce lo que lanza la base", () => {
    expect(teamErrorCode({ message: "not_found" })).toBe("not_found");
    expect(teamErrorCode({ message: "limit_reached" })).toBe("limit_reached");
  });

  it("cualquier otra cosa es un error desconocido (sin mostrar detalles)", () => {
    expect(teamErrorCode({ message: "invalid_rating" })).toBe("unknown");
    expect(teamErrorCode({ message: "permission denied", code: "42501" })).toBe("unknown");
    expect(teamErrorCode(null)).toBe("unknown");
  });
});

describe("teamDetailSchema", () => {
  const note = { id: applicationId, body: "Hola", created_at: "2026-12-29T10:00:00Z", author: null, mine: false, can_delete: true };
  const evaluation = { rating: 5, criteria: [{ name: "SQL", score: 2 }], updated_at: "2026-12-29T10:00:00Z", author: "Mara Dos", mine: true };

  it("lee el detalle, también con un autor que ya no existe", () => {
    expect(teamDetailSchema.safeParse({ notes: [note], evaluations: [evaluation] }).success).toBe(true);
  });

  it("rechaza una calificación fuera de la escala", () => {
    expect(teamDetailSchema.safeParse({ notes: [], evaluations: [{ ...evaluation, rating: 6 }] }).success).toBe(false);
  });
});
