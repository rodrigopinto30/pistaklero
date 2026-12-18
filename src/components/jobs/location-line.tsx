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
 * entren, y "+N" con los demás (la lista completa, al pasar el mouse por el "+N" y para lectores de pantalla).
 *
 * Los lugares se acomodan en renglones y solo se ve el primero: los que no entran quedan tapados
 * enteros (sin cortarse a la mitad), también antes de que cargue el JavaScript. Ya cargado, se mide
 * cuántos entran y se agrega "+N" al lado del último que se ve.
 * La ciudad va junto al primer país y es la que se acorta ("San Fernando del V…, Argentina"): el país
 * es lo que lleva la bandera.
 */
export function LocationLine({ places, city, full }: { places: Place[]; city: string | null; full: string }) {
  const list = useRef<HTMLUListElement>(null);
  const [fit, setFit] = useState<{ shown: number; left: number } | null>(null);
  // Lo que se acomoda en el renglón: la ciudad y el primer país son uno solo; sin ciudad, un país por lugar.
  const items = city ? [{ key: "city", city, place: places[0] }, ...places.slice(1).map((place) => ({ key: place.key, city: null, place }))] : places.map((place) => ({ key: place.key, city: null, place }));
  const hidden = fit ? items.length - fit.shown : 0;
  // Si lo primero ya trae su ícono (un globo), no hace falta el pin al lado.
  const globeFirst = !city && places[0]?.flag === null;

  useEffect(() => {
    const element = list.current;
    if (!element) return;
    let current = true;
    const measure = () => {
      if (!current) return;
      const nodes = [...element.querySelectorAll<HTMLElement>("[data-place]")];
      if (nodes.length === 0) return;
      const firstLine = nodes.filter((node) => node.offsetTop === nodes[0].offsetTop).length;
      if (firstLine === nodes.length) {
        setFit({ shown: nodes.length, left: 0 });
        return;
      }
      // Entran los que terminan antes de donde empieza el "+N" (por lo menos uno).
      const room = element.clientWidth - MORE_WIDTH;
      let shown = 1;
      while (shown < firstLine && nodes[shown].offsetLeft + nodes[shown].offsetWidth <= room) shown++;
      setFit({ shown, left: nodes[shown - 1].offsetLeft + nodes[shown - 1].offsetWidth });
    };
    // Mide al cargar, cada vez que cambia el ancho (otro tamaño de pantalla) y cuando termina de cargar la tipografía.
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    void document.fonts?.ready.then(measure);
    return () => {
      current = false;
      observer.disconnect();
    };
  }, [places, city]);

  return (
    <div className="flex h-5 min-w-0 items-center gap-1 text-sm text-muted-foreground">
      {!globeFirst && <MapPin aria-hidden="true" className="size-4 shrink-0 text-meta-icon" />}
      {/* Sin eventos del mouse: que un clic en este renglón abra la oferta (el enlace cubre la tarjeta). */}
      <div className="pointer-events-none relative h-5 min-w-0 flex-1 overflow-hidden">
        <ul ref={list} aria-hidden="true" className="flex flex-wrap gap-x-2.5">
          {items.map((item, index) => (
            <li
              key={item.key}
              data-place
              // Sin lugar para el "+N" al final si hay más; los que no se ven siguen ocupando su sitio (tapados).
              className={cn(
                "inline-flex h-5 min-w-0 items-center gap-1.5 whitespace-nowrap",
                items.length > 1 && "max-w-[calc(100%-2.25rem)]",
                fit && index >= fit.shown && "invisible"
              )}
            >
              {item.city && <span className="min-w-0 shrink-[20] truncate">{item.place ? `${item.city},` : item.city}</span>}
              {item.place && <PlaceLabel place={item.place} />}
            </li>
          ))}
        </ul>
        {hidden > 0 && fit && (
          // Solo el "+N" recibe el mouse (por encima del enlace de la tarjeta): ahí está la lista completa.
          <span
            aria-hidden="true"
            title={full}
            style={{ left: fit.left }}
            className="pointer-events-auto absolute top-0 flex h-5 cursor-help items-center pl-2.5 whitespace-nowrap"
          >
            +{hidden}
          </span>
        )}
      </div>
      <span className="sr-only">{full}</span>
    </div>
  );
}
