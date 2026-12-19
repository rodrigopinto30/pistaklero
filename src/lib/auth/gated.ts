/** Lo que un visitante quiso abrir sin tener sesión: el ingreso se lo dice ("Ingresá para ver este empleo"). */
export const GATED_KINDS = ["job", "company", "post"] as const;
export type GatedKind = (typeof GATED_KINDS)[number];
