"use client";

import { useRouter } from "next/navigation";
import { Fragment, type ReactNode } from "react";

/**
 * Next guarda las páginas que se dejan (ocultas, con lo escrito) y las vuelve a mostrar igual. Para un
 * formulario que tiene que empezar limpio en cada visita, esto lo vuelve a montar al entrar desde un
 * enlace; con "Atrás" y "Adelante" del navegador, lo escrito sigue ahí.
 */
export function FreshOnVisit({ children }: { children: ReactNode }) {
  const { bfcacheId } = useRouter();
  return <Fragment key={bfcacheId}>{children}</Fragment>;
}
