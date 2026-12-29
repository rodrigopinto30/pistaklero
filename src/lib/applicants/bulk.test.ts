import { describe, expect, it } from "vitest";
import {
  BULK_RESULTS,
  bulkDraftKey,
  bulkErrorCode,
  bulkMessageSchema,
  bulkMoveSchema,
  bulkRejectSchema,
  bulkRowsSchema,
  bulkSchemaErrorCode,
  bulkStagesFor,
  hasBulkActions,
  MAX_BULK,
  MAX_DIRECT_MESSAGE,
  MAX_REJECT_MESSAGE,
  selectAllVisible,
  summarizeBulk,
  visibleSelection,
} from "./bulk";

const job = "0b9f0b0e-3f4a-4a52-9a8e-1f6c2d9b7a11";
const ids = (count: number) =>
  Array.from({ length: count }, (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`);

describe("etapas que ofrece cada pestaña", () => {
  it("Nuevas y Vistas ofrecen Preseleccionar y Entrevista; Preseleccionadas, solo Entrevista", () => {
    expect(bulkStagesFor("received"), "Nuevas").toEqual(["shortlisted", "interview"]);
    expect(bulkStagesFor("viewed"), "Vistas").toEqual(["shortlisted", "interview"]);
    expect(bulkStagesFor("shortlisted"), "Preseleccionadas").toEqual(["interview"]);
  });

  it("Entrevista y Cerradas no tienen a dónde mover, y nunca se ofrece Contratar en masa", () => {
    expect(bulkStagesFor("interview"), "Entrevista").toEqual([]);
    expect(bulkStagesFor("closed"), "Cerradas").toEqual([]);
    for (const tab of ["received", "viewed", "shortlisted", "interview", "closed"] as const) {
      expect(bulkStagesFor(tab) as readonly string[], `«hired» no va en masa (${tab})`).not.toContain("hired");
    }
  });

  it("Cerradas es la única pestaña sin acciones masivas", () => {
    expect(hasBulkActions("closed"), "Cerradas").toBe(false);
    for (const tab of ["received", "viewed", "shortlisted", "interview"] as const) {
      expect(hasBulkActions(tab), `con acciones en ${tab}`).toBe(true);
    }
  });
});

describe("selección", () => {
  it("elegir todas respeta el tope y el orden en que se ven", () => {
    expect(selectAllVisible(ids(3)), "con 3 se eligen las 3").toEqual(ids(3));
    const many = ids(MAX_BULK + 20);
    expect(selectAllVisible(many), "con más del tope, las primeras").toEqual(many.slice(0, MAX_BULK));
  });

  it("quien deja de verse sale de la selección y nadie se agrega solo", () => {
    const visible = ids(4);
    const selected = new Set([visible[0]!, visible[2]!, "99999999-9999-4999-8999-999999999999"]);
    expect(visibleSelection(selected, visible), "solo las que siguen a la vista").toEqual([visible[0], visible[2]]);
    expect(visibleSelection(selected, [visible[1]!]), "si se ocultan todas, no queda ninguna").toEqual([]);
  });

  it("nunca devuelve más que el tope", () => {
    const visible = ids(MAX_BULK + 5);
    expect(visibleSelection(new Set(visible), visible), "tope").toHaveLength(MAX_BULK);
  });
});

describe("mover", () => {
  it("acepta de 1 a 50 postulaciones y las etapas Preseleccionada y Entrevista", () => {
    expect(bulkMoveSchema.safeParse({ jobId: job, applicationIds: ids(1), to: "shortlisted" }).success, "una").toBe(true);
    expect(bulkMoveSchema.safeParse({ jobId: job, applicationIds: ids(MAX_BULK), to: "interview" }).success, "cincuenta").toBe(true);
  });

  it("rechaza 0, 51, repetidas, ids que no son uuid y Contratada", () => {
    expect(bulkMoveSchema.safeParse({ jobId: job, applicationIds: [], to: "interview" }).success, "ninguna").toBe(false);
    expect(bulkMoveSchema.safeParse({ jobId: job, applicationIds: ids(MAX_BULK + 1), to: "interview" }).success, "51").toBe(false);
    expect(bulkMoveSchema.safeParse({ jobId: job, applicationIds: [ids(1)[0], ids(1)[0]], to: "interview" }).success, "repetidas").toBe(false);
    expect(bulkMoveSchema.safeParse({ jobId: job, applicationIds: ["x"], to: "interview" }).success, "id inválido").toBe(false);
    expect(bulkMoveSchema.safeParse({ jobId: job, applicationIds: ids(2), to: "hired" }).success, "contratar no va en masa").toBe(false);
    expect(bulkMoveSchema.safeParse({ jobId: "x", applicationIds: ids(2), to: "interview" }).success, "oferta inválida").toBe(false);
  });
});

describe("descartar", () => {
  const base = { jobId: job, applicationIds: ids(2), skills: ["Python"], criteria: ["language"], message: "Gracias." };

  it("acepta la devolución y deja el mensaje sin espacios de más ni saltos de línea de Windows", () => {
    const parsed = bulkRejectSchema.parse({ ...base, message: "  Hola\r\nchau  " });
    expect(parsed.message, "mensaje normalizado").toBe("Hola\nchau");
  });

  it("el mensaje puede quedar vacío (la base arma la devolución con lo tildado), pero no pasar de 1000", () => {
    expect(bulkRejectSchema.safeParse({ ...base, message: "" }).success, "vacío").toBe(true);
    expect(bulkRejectSchema.safeParse({ ...base, message: "a".repeat(MAX_REJECT_MESSAGE) }).success, "justo el tope").toBe(true);
    expect(bulkRejectSchema.safeParse({ ...base, message: "a".repeat(MAX_REJECT_MESSAGE + 1) }).success, "uno más").toBe(false);
  });

  it("no acepta más de 5 casillas de cada lista", () => {
    expect(bulkRejectSchema.safeParse({ ...base, skills: ["a", "b", "c", "d", "e", "f"] }).success, "seis habilidades").toBe(false);
  });
});

describe("escribir", () => {
  const base = { jobId: job, applicationIds: ids(3) };

  it("de 1 a 2000 caracteres, sin contar los espacios de los bordes", () => {
    expect(bulkMessageSchema.safeParse({ ...base, body: "Hola" }).success, "normal").toBe(true);
    expect(bulkMessageSchema.safeParse({ ...base, body: "   " }).success, "solo espacios").toBe(false);
    expect(bulkMessageSchema.safeParse({ ...base, body: "" }).success, "vacío").toBe(false);
    expect(bulkMessageSchema.safeParse({ ...base, body: "a".repeat(MAX_DIRECT_MESSAGE) }).success, "justo el tope").toBe(true);
    expect(bulkMessageSchema.safeParse({ ...base, body: "a".repeat(MAX_DIRECT_MESSAGE + 1) }).success, "uno más").toBe(false);
  });
});

describe("códigos de error", () => {
  it("traduce lo que contesta la base y manda lo demás a «unknown»", () => {
    expect(bulkErrorCode({ message: "not_found" }), "not_found").toBe("not_found");
    expect(bulkErrorCode({ message: "invalid_selection" }), "invalid_selection").toBe("invalid_selection");
    expect(bulkErrorCode({ message: "feedback_required" }), "feedback_required").toBe("feedback_required");
    expect(bulkErrorCode({ message: "permission denied for function bulk_check" }), "un error de permisos no se muestra").toBe("unknown");
    expect(bulkErrorCode(null), "sin error").toBe("unknown");
  });

  it("deduce el código de la regla de la entrada que falló", () => {
    const code = (input: unknown, schema: typeof bulkMessageSchema | typeof bulkMoveSchema | typeof bulkRejectSchema) => {
      const parsed = schema.safeParse(input);
      return parsed.success ? null : bulkSchemaErrorCode(parsed.error);
    };
    expect(code({ jobId: job, applicationIds: [], to: "interview" }, bulkMoveSchema), "sin postulaciones").toBe("invalid_selection");
    expect(code({ jobId: job, applicationIds: ids(2), body: "" }, bulkMessageSchema), "mensaje vacío").toBe("invalid_body");
    expect(code({ jobId: job, applicationIds: ids(2), body: "a".repeat(MAX_DIRECT_MESSAGE + 1) }, bulkMessageSchema), "mensaje largo").toBe("message_too_long");
    expect(
      code({ jobId: job, applicationIds: ids(2), skills: [], criteria: [], message: "a".repeat(MAX_REJECT_MESSAGE + 1) }, bulkRejectSchema),
      "devolución larga"
    ).toBe("message_too_long");
  });
});

describe("resumen del resultado", () => {
  it("separa las hechas de las que se salteó, con su motivo, y marca las que quedaron por un límite", () => {
    const [a, b, c, d, e] = ids(5) as [string, string, string, string, string];
    const summary = summarizeBulk([
      { application_id: a, result: "ok" },
      { application_id: b, result: "invalid_transition" },
      { application_id: c, result: "rate_limited" },
      { application_id: d, result: "closed" },
      { application_id: e, result: "unavailable" },
    ]);
    expect(summary.done, "hechas").toEqual([a]);
    expect(summary.failed, "no se pudieron, en el mismo orden").toEqual([
      { id: b, code: "invalid_transition" },
      { id: c, code: "rate_limited" },
      { id: d, code: "closed" },
      { id: e, code: "unavailable" },
    ]);
    expect(summary.retry, "solo el límite sigue elegido para reintentar").toEqual([c]);
  });

  it("si todo salió bien no hay fallas ni reintentos", () => {
    const summary = summarizeBulk(ids(3).map((id) => ({ application_id: id, result: "ok" as const })));
    expect(summary.done, "hechas").toHaveLength(3);
    expect(summary.failed, "sin fallas").toEqual([]);
    expect(summary.retry, "sin reintentos").toEqual([]);
  });

  it("lo que devuelve la base se valida antes de usarlo", () => {
    expect(bulkRowsSchema.safeParse([{ application_id: ids(1)[0], result: "ok" }]).success, "fila válida").toBe(true);
    expect(bulkRowsSchema.safeParse([{ application_id: ids(1)[0], result: "inventado" }]).success, "motivo desconocido").toBe(false);
    expect(BULK_RESULTS, "los motivos que conoce la interfaz").toEqual(["ok", "not_found", "invalid_transition", "closed", "unavailable", "rate_limited"]);
  });
});

describe("borrador del mensaje", () => {
  it("es distinto para cada cuenta y para cada oferta", () => {
    const other = "11111111-2222-4333-8444-555555555555";
    expect(bulkDraftKey(job, "cuenta-a")).not.toBe(bulkDraftKey(job, "cuenta-b"));
    expect(bulkDraftKey(job, "cuenta-a")).not.toBe(bulkDraftKey(other, "cuenta-a"));
    expect(bulkDraftKey(job, "cuenta-a")).toBe(bulkDraftKey(job, "cuenta-a"));
  });

  it("sin cuenta conocida usa una clave propia, que no choca con ninguna cuenta", () => {
    expect(bulkDraftKey(job, null)).toBe(bulkDraftKey(job, undefined));
    expect(bulkDraftKey(job, null)).not.toBe(bulkDraftKey(job, "cuenta-a"));
  });
});
