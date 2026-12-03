/** Cuánto se guarda del texto como resumen (posts.excerpt): si llega a esto, la publicación sigue. */
export const STORED_EXCERPT_LENGTH = 1000;

/** Largos posibles de una tarjeta, en palabras: la grilla queda despareja sin tarjetas exageradas. */
const CARD_WORDS = [30, 45, 60, 75, 90, 105, 120] as const;

/**
 * Cuántas palabras muestra la tarjeta de una publicación. Sale de su id, así cada publicación tiene
 * siempre el mismo largo: el muro no salta al recargar ni al volver, y el servidor y el navegador coinciden.
 */
export function cardWordCount(id: string): number {
  // FNV-1a: un hash chico y estable (no hace falta que sea criptográfico).
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return CARD_WORDS[(hash >>> 0) % CARD_WORDS.length];
}

/** El resumen recortado para la tarjeta, y si quedó texto afuera (para mostrar "…"). */
export function cardExcerpt(excerpt: string, id: string): { text: string; truncated: boolean } {
  const words = excerpt.split(" ").filter(Boolean);
  const limit = cardWordCount(id);
  if (words.length > limit) return { text: words.slice(0, limit).join(" "), truncated: true };
  return { text: words.join(" "), truncated: excerpt.length >= STORED_EXCERPT_LENGTH };
}
