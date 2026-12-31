"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef } from "react";
import type { FormState } from "@/lib/forms";
import { cn } from "@/lib/utils";

/**
 * ¿Es un fallo sin respuesta (red cortada, servidor caído)? Esos los arma `keepOnFailure` y llevan `at`. Se avisan con
 * `FailureAlert`; los errores de siempre (campos, límites, permisos) siguen con `FormMessage`.
 */
export const isNoResponse = (state: FormState) => state.status === "error" && state.at !== undefined;

// Orden de los últimos envíos y de la última edición de texto: «escribiendo» es haber modificado un campo DESPUÉS de enviar. Se
// escucha `input` (y no `keydown`) porque también lo dispara el teclado virtual, el dictado, pegar y los teclados de composición.
// Enviar con Enter deja el foco en un campo sin que la persona haya escrito nada (no dispara `input`): ahí el aviso sí recibe el foco.
let lastEvent = 0;
let submittedAt = 0;
let typedAt = 0;
if (typeof document !== "undefined") {
  document.addEventListener("submit", () => void (submittedAt = ++lastEvent), true);
  document.addEventListener("input", () => void (typedAt = ++lastEvent), true);
}

/**
 * Pasa el foco al aviso, salvo que la persona haya seguido escribiendo en un campo después de enviar: con una red lenta el
 * fallo puede llegar cuando ya siguió con otra cosa, y quitarle el foco le haría perder las teclas siguientes (WCAG 3.2.2).
 * Si no se enfoca, el aviso igual se anuncia (`role="alert"`).
 */
export function focusUnlessTyping(element: HTMLElement | null, options?: FocusOptions) {
  const active = document.activeElement;
  const inField =
    active instanceof HTMLElement &&
    active !== document.body &&
    (active.isContentEditable ||
      (active instanceof HTMLInputElement && !["checkbox", "radio", "file", "button", "submit", "reset", "range", "color", "image"].includes(active.type)) ||
      active instanceof HTMLTextAreaElement);
  if (!(inField && typedAt > submittedAt)) element?.focus(options);
}

/**
 * Aviso de un fallo sin respuesta: se anuncia a los lectores de pantalla y recibe el foco, porque el botón de enviar se
 * deshabilita mientras envía y el foco se perdía. Cada fallo es uno nuevo (`at`): el aviso se reinserta, así que un segundo
 * fallo igual se vuelve a anunciar y a enfocar.
 */
export function FailureAlert({ state, className, message }: { state: FormState; className?: string; message?: ReactNode }) {
  const t = useTranslations("Form");
  const note = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (isNoResponse(state)) focusUnlessTyping(note.current);
  }, [state]);

  if (state.status !== "error" || state.at === undefined) return null;
  return (
    <p key={state.at} ref={note} role="alert" tabIndex={-1} className={cn("text-sm text-destructive focus:outline-none", className)}>
      {message ?? t(`errors.${state.formError ?? "unknown"}`)}
    </p>
  );
}
