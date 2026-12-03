import { describe, expect, it } from "vitest";
import { cardExcerpt, cardWordCount } from "./card-excerpt";

const ids = Array.from({ length: 200 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);

describe("cardWordCount", () => {
  it("es siempre el mismo para la misma publicación", () => {
    for (const id of ids) expect(cardWordCount(id)).toBe(cardWordCount(id));
  });

  it("queda entre 30 y 120 palabras, y varía entre publicaciones", () => {
    const counts = new Set(ids.map(cardWordCount));
    for (const count of counts) {
      expect(count).toBeGreaterThanOrEqual(30);
      expect(count).toBeLessThanOrEqual(120);
    }
    expect(counts.size).toBeGreaterThanOrEqual(5);
  });
});

describe("cardExcerpt", () => {
  const long = Array.from({ length: 200 }, (_, i) => `palabra${i}`).join(" ");

  it("corta en el largo de la publicación y avisa que sigue", () => {
    const { text, truncated } = cardExcerpt(long, ids[0]);
    expect(text.split(" ")).toHaveLength(cardWordCount(ids[0]));
    expect(truncated).toBe(true);
  });

  it("un texto corto queda entero", () => {
    expect(cardExcerpt("Hola mundo", ids[0])).toEqual({ text: "Hola mundo", truncated: false });
  });

  it("si el resumen guardado llegó al tope, también sigue", () => {
    const capped = "a".repeat(1000);
    expect(cardExcerpt(capped, ids[0]).truncated).toBe(true);
  });
});
