/**
 * `keywords`: otras palabras por las que se puede encontrar (el país de una zona horaria, por ejemplo).
 * `popular`: de las que más se eligen, así que van primero entre las que coinciden.
 */
export type Option = { code: string; name: string; keywords?: string; popular?: boolean };

/** Sin tildes ni mayúsculas: "peru" encuentra "Perú". */
export const fold = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * Las opciones que coinciden con lo escrito, la mejor primero (el Enter elige la primera):
 * 1. el código o el nombre exactos ("ar" → Argentina, "dominica" → Dominica);
 * 2. los habituales (`popular`) cuyo nombre, o una palabra del nombre, empieza así: "arg" → Argentina, "dom" →
 *    República Dominicana, "unidos" → Estados Unidos, "gua" → Guatemala;
 * 3. el resto de los que empiezan así ("uru" → Uruguay, "arg" → Argelia);
 * 4. los que lo contienen en cualquier parte.
 * Dentro de cada grupo, primero los que empiezan con lo escrito y después, el orden de la lista.
 * Sin nada escrito, las opciones marcadas como `popular` (si las hay) van primero y el resto sigue en el orden de la lista.
 */
export function searchOptions(options: Option[], query: string | null, popularCodes: ReadonlySet<string> = new Set()) {
  const q = fold(query?.trim() ?? "");
  if (!q) return options.some((option) => option.popular) ? [...options.filter((option) => option.popular), ...options.filter((option) => !option.popular)] : options;
  const rank = (option: Option): [number, number] | null => {
    const name = fold(option.name);
    const popular = option.popular || popularCodes.has(option.code);
    if (option.code.toLowerCase() === q || name === q) return [0, 0];
    const starts = name.startsWith(q);
    if (starts || name.split(/[\s,()-]+/).some((word) => word.startsWith(q))) return [popular ? 1 : 2, starts ? 0 : 1];
    return name.includes(q) || (option.keywords && fold(option.keywords).includes(q)) ? [3, popular ? 0 : 1] : null;
  };
  return options
    .map((option, index) => ({ option, index, rank: rank(option) }))
    .filter((match): match is typeof match & { rank: [number, number] } => match.rank !== null)
    .sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.index - b.index)
    .map((match) => match.option);
}
