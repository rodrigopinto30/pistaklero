import { Children, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Grilla intercalada (estilo Pinterest) con columnas de CSS: cada tarjeta ocupa su alto natural.
 * El orden de lectura y de tabulación sigue el del HTML (columna por columna), igual que la vista.
 */
export function Masonry({ label, className, results, children }: { label?: string; className?: string; results?: boolean; children: ReactNode }) {
  return (
    <ul aria-label={label} data-results={results ? "" : undefined} className={cn("columns-1 gap-4 sm:columns-2 lg:columns-3 xl:columns-4 [&>li]:mb-4 [&>li]:break-inside-avoid", className)}>
      {children}
    </ul>
  );
}

/**
 * Lo mismo, pero cada `size` tarjetas van en su propio bloque de columnas, uno debajo del otro.
 *
 * Es para los listados con «Ver más»: las columnas de CSS se reparten el contenido en partes iguales, así que
 * al sumar tarjetas a una lista única se reacomodan todas (lo que la persona ya leyó cambia de columna y de
 * altura, y lo nuevo queda mezclado). En bloques, lo ya visto no se mueve y lo nuevo aparece debajo. Cada bloque
 * termina con sus columnas un poco desparejas; es el costo de no mover nada.
 */
export function MasonryBatches({ label, className, size, children }: { label?: string; className?: string; size: number; children: ReactNode }) {
  const items = Children.toArray(children);
  const batches: ReactNode[][] = [];
  const step = Math.max(1, size);
  for (let start = 0; start < items.length; start += step) batches.push(items.slice(start, start + step));
  // Sin separación propia entre bloques: queda solo el margen de cada tarjeta, igual que entre filas.
  return (
    <div className="flex flex-col">
      {batches.map((batch, index) => (
        <Masonry key={index} label={label} className={className} results>
          {batch}
        </Masonry>
      ))}
    </div>
  );
}
