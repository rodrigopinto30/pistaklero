"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { ImageTooltip } from "@/components/image-tooltip";
import { cn } from "@/lib/utils";

const SHAPES = {
  // Foto de perfil: redonda y grande (la guardamos de 256 px; más grande se vería borrosa).
  round: "size-[min(80vw,18rem)] rounded-full object-cover",
  // Logo: sobre blanco, entero.
  logo: "size-[min(80vw,16rem)] rounded-3xl bg-white object-contain p-4",
  // Portadas y vistas previas: enteras, lo más grandes que entren.
  wide: "h-auto max-h-[85dvh] w-auto max-w-[92vw] rounded-2xl object-contain",
} as const;

/**
 * Una imagen que se amplía al hacer clic (como en las redes sociales): se abre encima de todo, con el
 * fondo oscuro, y se cierra con Esc, con la ✕ o tocando afuera.
 * - Es un <dialog> modal nativo: el foco queda adentro y vuelve a la imagen al cerrar.
 * - La miniatura es un botón ("Ver en grande: …"), así que también se abre con el teclado.
 * - Al pasar el mouse sigue diciendo qué es (ImageTooltip).
 * - La imagen grande se dibuja solo mientras está abierto (no se duplica en la página ni se descarga antes).
 */
export function ExpandableImage({
  src,
  label,
  shape,
  className,
  children,
}: {
  src: string;
  /** Qué es ("Foto de perfil de Ana"): el cartel, el nombre del botón y el texto de la imagen grande. */
  label: string;
  shape: keyof typeof SHAPES;
  /** Tamaño y posición de la miniatura. */
  className?: string;
  /** La miniatura. */
  children: React.ReactNode;
}) {
  const t = useTranslations("Images");
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const close = () => dialog.current?.close();

  // Se abre recién cuando su contenido ya está dibujado (así el foco va a "Cerrar").
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
  }, [open]);

  return (
    <>
      <ImageTooltip label={label} className={className}>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className={cn(
            "flex size-full cursor-zoom-in focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
            shape === "round" ? "rounded-full" : shape === "logo" ? "rounded-2xl" : "rounded-[inherit]"
          )}
        >
          <span className="sr-only">{t("expand", { label })}</span>
          {children}
        </button>
      </ImageTooltip>
      <dialog
        ref={dialog}
        aria-label={label}
        onClose={() => setOpen(false)}
        // Tocar afuera de la imagen (el fondo oscuro es parte del <dialog>) la cierra.
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
        className="m-auto max-h-none max-w-none overflow-visible bg-transparent p-0 backdrop:bg-black/80"
      >
        {open && (
          <div className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element -- La misma imagen ya optimizada, desde nuestro Storage. */}
            <img src={src} alt={label} className={cn("block shadow-soft-lg", SHAPES[shape])} />
            <button
              type="button"
              autoFocus
              onClick={close}
              aria-label={t("close")}
              className="absolute -top-3 -right-3 inline-flex size-10 items-center justify-center rounded-full bg-card text-foreground shadow-soft-lg transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          </div>
        )}
      </dialog>
    </>
  );
}
