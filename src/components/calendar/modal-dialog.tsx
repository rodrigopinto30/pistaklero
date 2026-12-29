"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef } from "react";

/**
 * Una ventana modal sobre un <dialog> nativo: atrapa el foco, Esc la cierra y el foco vuelve a lo que la abrió.
 * Con `backdropCloses`, un clic en el fondo oscuro también la cierra (solo si empezó y terminó ahí: soltar el mouse
 * afuera después de elegir texto no cierra nada). Los formularios no se cierran así: se perdería lo escrito.
 * Con `locked` (hay algo en curso que no se puede cortar), Esc no la cierra.
 */
export function ModalDialog({
  open,
  onClose,
  labelledBy,
  backdropCloses = false,
  locked = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  backdropCloses?: boolean;
  locked?: boolean;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pressedOnBackdrop = useRef(false);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) {
      element.showModal();
      // El <dialog> nativo no mira el autoFocus de React: el foco va al campo que lo pide (si no, al primer control).
      // En una pantalla táctil no: enfocar el título abriría el teclado y taparía el formulario antes de verlo.
      if (!window.matchMedia("(pointer: coarse)").matches) element.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    }
    if (!open && element.open) element.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={labelledBy}
      onCancel={(event) => {
        if (locked && event.target === event.currentTarget) event.preventDefault();
      }}
      onClose={(event) => {
        // Solo el cierre de esta ventana: el de otra anidada (la confirmación de borrar) también llega acá y no debe cerrarla.
        if (open && event.target === event.currentTarget) onClose();
      }}
      onPointerDown={(event) => {
        pressedOnBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && pressedOnBackdrop.current && backdropCloses) onClose();
        pressedOnBackdrop.current = false;
      }}
      className="mx-auto mt-[4dvh] mb-auto max-h-[calc(96dvh-1rem)] w-[min(34rem,calc(100%-2rem))] overflow-y-auto overscroll-contain rounded-2xl bg-card p-0 text-foreground shadow-soft-lg backdrop:bg-black/50"
    >
      {children}
    </dialog>
  );
}

/** La «X» de arriba a la derecha de una ventana (40 px de toque). */
export function DialogCloseButton({ onClose, disabled = false }: { onClose: () => void; disabled?: boolean }) {
  const t = useTranslations("Calendar");
  return (
    <button type="button" onClick={onClose} disabled={disabled} aria-label={t("form.close")} className="disabled:opacity-50 -mt-1 -mr-2 flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
      <X aria-hidden="true" className="size-5" />
    </button>
  );
}
