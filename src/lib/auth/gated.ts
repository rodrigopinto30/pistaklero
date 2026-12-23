/** Lo que un visitante quiso abrir sin tener sesión: el ingreso se lo dice ("Ingresá para ver este empleo"). */
export const GATED_KINDS = ["job", "company", "post", "profile"] as const;
export type GatedKind = (typeof GATED_KINDS)[number];

/** El motivo que viaja en la dirección (?motivo=…); cualquier otra cosa se ignora. */
export function parseGatedKind(value: unknown): GatedKind | undefined {
  return GATED_KINDS.find((kind) => kind === value);
}
