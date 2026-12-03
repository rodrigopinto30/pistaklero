/** Cuánto se guarda del texto como resumen (posts.excerpt): si llega a esto, la publicación sigue. */
export const STORED_EXCERPT_LENGTH = 1000;

/** Largo de una tarjeta, en palabras: cualquiera en este rango, así la grilla no repite un patrón. */
const MIN_WORDS = 30;
const MAX_WORDS = 120;
/** Si una frase termina después de esta proporción del largo, la tarjeta corta ahí (no a mitad de frase). */
const SENTENCE_CUT_FROM = 0.6;

/**
 * Cuántas palabras muestra la tarjeta de una publicación. Sale de su id, así cada publicación tiene
 * siempre el mismo largo: el muro no salta al recargar ni al volver, y el servidor y el navegador coinciden.
 */
export function cardWordCount(id: string): number {
  // FNV-1a (chico y estable, no hace falta que sea criptográfico) y una mezcla final para que ids
  // parecidos (los que se crean seguidos) no den largos parecidos.
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return MIN_WORDS + ((hash >>> 0) % (MAX_WORDS - MIN_WORDS + 1));
}

const endsSentence = (word: string) => /[.!?…]["»”')]*$/.test(word);

/**
 * El resumen recortado para la tarjeta. `truncated` dice si quedó texto afuera; `ellipsis`, si hace
 * falta "…" (no cuando el corte cae justo al final de una frase).
 */
export function cardExcerpt(excerpt: string, id: string): { text: string; truncated: boolean; ellipsis: boolean } {
  const words = excerpt.split(" ").filter(Boolean);
  const limit = cardWordCount(id);
  if (words.length <= limit) {
    const truncated = excerpt.length >= STORED_EXCERPT_LENGTH;
    return { text: words.join(" "), truncated, ellipsis: truncated };
  }
  // La última frase que termina dentro del largo, si no deja la tarjeta demasiado corta.
  for (let end = limit; end >= Math.ceil(limit * SENTENCE_CUT_FROM); end--) {
    if (endsSentence(words[end - 1])) return { text: words.slice(0, end).join(" "), truncated: true, ellipsis: false };
  }
  return { text: words.slice(0, limit).join(" "), truncated: true, ellipsis: true };
}
