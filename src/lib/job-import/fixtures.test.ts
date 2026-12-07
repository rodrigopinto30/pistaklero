import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizePosition } from "./normalize";
import { extractedPostingSchema } from "./schema";

// Las respuestas fijas de los tests de punta a punta (JOB_IMPORT_FAKE) tienen que seguir el esquema.
describe("respuestas fijas de la importación", () => {
  it.each(["single", "multiple"])("%s.json sigue el esquema y trae el área", (name) => {
    const posting = extractedPostingSchema.parse(JSON.parse(readFileSync(`e2e/fixtures/job-posting/${name}.json`, "utf8")));
    for (const position of posting.positions) expect(normalizePosition(position).values.area).not.toBe("");
  });

  it("sin área, queda para elegir y se marca para revisar", () => {
    const posting = extractedPostingSchema.parse(JSON.parse(readFileSync("e2e/fixtures/job-posting/single.json", "utf8")));
    const prefill = normalizePosition({ ...posting.positions[0], area: null });
    expect(prefill.values.area).toBe("");
    expect(prefill.review).toContainEqual({ field: "area", reason: "missing" });
  });
});
