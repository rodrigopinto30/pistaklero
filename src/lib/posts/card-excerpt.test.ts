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
    // No 7 largos fijos: casi cualquier valor del rango, sin un patrón a la vista.
    expect(counts.size).toBeGreaterThanOrEqual(60);
  });

  it("ids creados seguidos no dan largos parecidos", () => {
    const jumps = ids.slice(1).map((id, i) => Math.abs(cardWordCount(id) - cardWordCount(ids[i])));
    expect(jumps.filter((jump) => jump >= 10).length).toBeGreaterThan(ids.length * 0.6);
  });
});

describe("cardExcerpt", () => {
  const long = Array.from({ length: 200 }, (_, i) => `palabra${i}`).join(" ");

  it("corta en el largo de la publicación y avisa que sigue", () => {
    const { text, truncated } = cardExcerpt(long, ids[0]);
    expect(text.split(" ")).toHaveLength(cardWordCount(ids[0]));
    expect(truncated).toBe(true);
  });

  it("si una frase termina cerca del límite, corta ahí y sin «…»", () => {
    const limit = cardWordCount(ids[0]);
    const words = Array.from({ length: 200 }, (_, i) => (i === limit - 3 ? "fin." : `palabra${i}`));
    const result = cardExcerpt(words.join(" "), ids[0]);
    expect(result.text.endsWith("fin.")).toBe(true);
    expect(result).toMatchObject({ truncated: true, ellipsis: false });
  });

  it("si la frase terminaría muy temprano, corta en el límite con «…»", () => {
    const words = Array.from({ length: 200 }, (_, i) => (i === 2 ? "fin." : `palabra${i}`));
    const result = cardExcerpt(words.join(" "), ids[0]);
    expect(result.text.split(" ")).toHaveLength(cardWordCount(ids[0]));
    expect(result.ellipsis).toBe(true);
  });

  it("un texto corto queda entero", () => {
    expect(cardExcerpt("Hola mundo", ids[0])).toEqual({ text: "Hola mundo", truncated: false, ellipsis: false });
  });

  it("si el resumen guardado llegó al tope, también sigue", () => {
    const capped = "a".repeat(1000);
    expect(cardExcerpt(capped, ids[0]).truncated).toBe(true);
  });
});
