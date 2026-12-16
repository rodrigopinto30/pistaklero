import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/** Un bloque gris con brillo que pasa (el "platinado"): reemplaza un texto, una foto o un chip mientras carga. */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-md", className)} />;
}

// Largo de cada tarjeta de ejemplo: en las grillas tipo Pinterest no todas miden lo mismo.
const LINES = [3, 2, 4, 2, 3, 4, 2, 3];

function CardSkeleton({ index, list }: { index: number; list: boolean }) {
  if (list) {
    // Fila de un listado (Mis ofertas, Mis postulaciones, Notificaciones).
    return (
      <li className="flex items-center gap-4 rounded-2xl bg-card p-5 shadow-soft">
        <Skeleton className="size-11 shrink-0 rounded-full" />
        <div className="flex min-w-0 flex-1 flex-col gap-2.5">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className={cn("h-3.5", index % 2 ? "w-3/4" : "w-2/3")} />
          <Skeleton className="h-3.5 w-1/4" />
        </div>
      </li>
    );
  }
  return (
    <li className="mb-4 flex break-inside-avoid flex-col gap-4 rounded-2xl bg-card p-5 shadow-soft">
      <div className="flex items-center gap-3">
        <Skeleton className="size-10 shrink-0 rounded-xl" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-3.5 w-1/2" />
          <Skeleton className="h-3 w-1/3" />
        </div>
      </div>
      <Skeleton className="h-5 w-4/5" />
      <div className="flex flex-col gap-2">
        {Array.from({ length: LINES[index % LINES.length] }, (_, line) => (
          <Skeleton key={line} className={cn("h-3.5", line === LINES[index % LINES.length] - 1 ? "w-3/5" : "w-full")} />
        ))}
      </div>
      <div className="flex gap-2">
        <Skeleton className="h-6 w-16 rounded-full" />
        <Skeleton className="h-6 w-20 rounded-full" />
        <Skeleton className="h-6 w-14 rounded-full" />
      </div>
    </li>
  );
}

/** Una tarjeta de empleo: mismos renglones y altos que la de verdad. */
function JobSkeleton() {
  return (
    <li className="flex flex-col gap-3 rounded-2xl bg-card p-5 shadow-soft">
      <div className="flex items-center gap-3">
        <Skeleton className="size-10 shrink-0 rounded-lg" />
        <Skeleton className="h-3.5 w-1/2" />
      </div>
      <div className="flex h-[3.1rem] flex-col justify-center gap-2">
        <Skeleton className="h-5 w-4/5" />
      </div>
      <Skeleton className="h-6 w-1/2" />
      <Skeleton className="h-5 w-3/5" />
      <div className="flex h-6 gap-1.5">
        <Skeleton className="h-6 w-24 rounded-lg" />
        <Skeleton className="h-6 w-20 rounded-lg" />
      </div>
      <Skeleton className="h-6 w-2/5" />
      <div className="-mx-5 mt-1 border-t border-border px-5 pt-4">
        <Skeleton className="h-10 w-full rounded-full" />
      </div>
    </li>
  );
}

/**
 * Lo que se ve mientras llegan las tarjetas de una sección: la forma de la página con bloques que brillan.
 * - Aparece recién a los 150 ms: si la página llega antes, no hay parpadeo.
 * - Para lectores de pantalla es un "Cargando…" (role="status"); los bloques se ocultan.
 * - Con "reducir movimiento", los bloques quedan quietos.
 */
export function PageSkeleton({
  width = "max-w-6xl",
  layout = "grid",
  count = 6,
  heading = true,
  className,
}: {
  /** El mismo ancho que la página, para que no salte al llegar. */
  width?: "max-w-3xl" | "max-w-4xl" | "max-w-5xl" | "max-w-6xl";
  /** grid: tarjetas en columnas; list: filas una debajo de otra; jobs: tarjetas de empleo, todas iguales. */
  layout?: "grid" | "list" | "jobs";
  count?: number;
  /** Título y bajada de la página (Empleos no los muestra). */
  heading?: boolean;
  className?: string;
}) {
  const t = useTranslations("Layout");
  return (
    <div role="status" className={cn("skeleton-appear mx-auto flex w-full flex-col gap-6 px-4 py-8", width, className)}>
      <span className="sr-only">{t("loading")}</span>
      {heading && (
        <div aria-hidden="true" className="flex flex-col gap-3">
          <Skeleton className="h-8 w-56 max-w-full rounded-lg" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
      )}
      <div aria-hidden="true">
        <Skeleton className="h-4 w-36" />
      </div>
      <ul aria-hidden="true" className={{ list: "flex flex-col gap-3", grid: "columns-1 gap-4 sm:columns-2 lg:columns-3", jobs: "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" }[layout]}>
        {Array.from({ length: count }, (_, index) => (layout === "jobs" ? <JobSkeleton key={index} /> : <CardSkeleton key={index} index={index} list={layout === "list"} />))}
      </ul>
    </div>
  );
}

