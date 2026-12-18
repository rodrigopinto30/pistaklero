"use client";

import { MapPin } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type { Place } from "@/lib/jobs/format";
import { PlaceLabel } from "./places";

/** Lo que ocupa el "+N" (con su espacio), para dejarle lugar al final del renglón. */
const MORE_WIDTH = 36;

/**
 * El lugar de la oferta en un solo renglón de la tarjeta: ciudad y países con su bandera, los que
 * entren, y "+N" con los demás (la lista completa, al pasar el mouse y para lectores de pantalla).
 *
 * Los lugares se acomodan en renglones y solo se ve el primero: los que no entran quedan tapados
 * enteros (sin cortarse a la mitad), también antes de que cargue el JavaScript. Ya cargado, se mide
 * cuántos entran y se agrega "+N" al lado del último que se ve.
 */
export function LocationLine({ places, city, full }: { places: Place[]; city: string | null; full: string }) {
  const list = useRef<HTMLUListElement>(null);
  const [fit, setFit] = useState<{ shown: number; left: number } | null>(null);
  // La ciudad va primero y siempre se ve; cuenta como un lugar más al medir.
  const count = places.length + (city ? 1 : 0);

  useEffect(() => {
    const element = list.current;
    if (!element) return;
    const measure = () => {
      const items = [...element.querySelectorAll<HTMLElement>("[data-place]")];
      if (items.length === 0) return;
      const firstLine = items.filter((item) => item.offsetTop === items[0].offsetTop).length;
      if (firstLine === items.length) {
        setFit({ shown: items.length, left: 0 });
        return;
      }
      // Entran los que terminan antes de donde empieza el "+N" (por lo menos uno).
      const room = element.clientWidth - MORE_WIDTH;
      let shown = 1;
      while (shown < firstLine && items[shown].offsetLeft + items[shown].offsetWidth <= room) shown++;
      setFit({ shown, left: items[shown - 1].offsetLeft + items[shown - 1].offsetWidth });
    };
    // Mide al cargar y cada vez que cambia el ancho (otro tamaño de pantalla, otra tipografía).
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [places, city]);

  const hidden = fit ? count - fit.shown : 0;
  const item = "inline-flex h-5 min-w-0 items-center gap-1.5 whitespace-nowrap";
  return (
    <div className="flex h-5 min-w-0 items-center gap-1 text-sm text-muted-foreground">
      <MapPin aria-hidden="true" className="size-4 shrink-0" />
      {/* relative: por encima del enlace que cubre la tarjeta, para que el mouse llegue al title. */}
      <div title={count > 1 ? full : undefined} className={cn("relative h-5 min-w-0 flex-1 overflow-hidden", count > 1 && "cursor-help")}>
        <ul ref={list} aria-hidden="true" className="flex flex-wrap gap-x-2.5">
          {city && (
            // Una ciudad larga se corta con "…" antes de tapar el país (que es lo que lleva la bandera).
            <li data-place className={cn(item, places.length > 0 ? "max-w-[45%]" : "max-w-[calc(100%-2.25rem)]")}>
              <span className="truncate">{places.length > 0 ? `${city},` : city}</span>
            </li>
          )}
          {places.map((place, index) => (
            <li
              key={place.key}
              data-place
              // Sin lugar para el "+N" en el último, si hay más; los que no se ven siguen ocupando su sitio (tapados).
              className={cn(item, count > 1 && "max-w-[calc(100%-2.25rem)]", fit && index + (city ? 1 : 0) >= fit.shown && "invisible")}
            >
              <PlaceLabel place={place} />
            </li>
          ))}
        </ul>
        {hidden > 0 && fit && (
          <span aria-hidden="true" style={{ left: fit.left }} className="absolute top-0 flex h-5 items-center pl-2.5 whitespace-nowrap">
            +{hidden}
          </span>
        )}
      </div>
      <span className="sr-only">{full}</span>
    </div>
  );
}
