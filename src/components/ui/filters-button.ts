import { cn } from "@/lib/utils";

/**
 * El botón "Filtros" (el del buscador del encabezado), igual en todas las páginas con filtros
 * (Mis ofertas, Talento): píldora con el ícono de controles, que se marca si hay filtros aplicados.
 */
export function filtersButtonClass({ active = false, className }: { active?: boolean; className?: string } = {}) {
  return cn(
    "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full px-3 text-sm font-medium transition-colors hover:bg-muted sm:px-4",
    active && "bg-secondary",
    className
  );
}
