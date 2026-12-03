"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Cartelito con la descripción de una imagen, al pasar el mouse o al llegar con el teclado (si la
 * imagen se puede enfocar). Cumple WCAG 1.4.13 (contenido al pasar el puntero o al enfocar):
 * - se puede cerrar con Esc sin mover el mouse ni el foco;
 * - se puede pasar el mouse por encima del cartel sin que desaparezca (está pegado a la imagen);
 * - queda hasta que el mouse o el foco se van, o hasta Esc.
 * Repite lo que ya dice la imagen (su alt) o el texto de al lado, así que es solo visual
 * (aria-hidden): los lectores de pantalla no lo leen dos veces.
 *
 * En las tarjetas que se abren enteras (un enlace con ::after encima de todo), la imagen tiene que
 * quedar por encima de ese enlace para recibir el mouse: con `inCard` sube y el clic sigue abriendo
 * la tarjeta (el enlace marcado con data-card-link).
 */
export function ImageTooltip({
  label,
  children,
  className,
  inCard = false,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
  inCard?: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const open = (hovered || focused) && !dismissed;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDismissed(true);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const openCard = (event: React.MouseEvent<HTMLSpanElement>) => {
    const link = event.currentTarget.closest("article")?.querySelector<HTMLAnchorElement>("a[data-card-link]");
    link?.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey, altKey: event.altKey })
    );
  };

  return (
    <span
      data-image-tooltip=""
      className={cn("relative inline-flex shrink-0", inCard && "z-10 cursor-pointer", className)}
      // Cada vez que el mouse entra o la imagen recibe el foco vuelve a aparecer (aunque antes se cerró con Esc).
      onPointerEnter={() => {
        setHovered(true);
        setDismissed(false);
      }}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => {
        setFocused(true);
        setDismissed(false);
      }}
      onBlur={() => setFocused(false)}
      onClick={inCard ? openCard : undefined}
    >
      {children}
      {open && (
        // El padding de arriba es parte del cartel: el mouse pasa de la imagen al cartel sin hueco.
        // Alineado a la izquierda de la imagen: las fotos chicas suelen estar sobre el borde izquierdo.
        <span aria-hidden="true" className="pointer-events-auto absolute top-full left-0 z-50 pt-1.5">
          <span className="block w-max max-w-60 rounded-lg bg-foreground px-2.5 py-1.5 text-center text-xs leading-snug font-medium text-background shadow-soft-lg">
            {label}
          </span>
        </span>
      )}
    </span>
  );
}
