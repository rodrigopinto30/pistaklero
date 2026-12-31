"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import type { FormState } from "@/lib/forms";
import { cn } from "@/lib/utils";

/**
 * ¿Es un fallo sin respuesta (red cortada, servidor caído)? Esos los arma `keepOnFailure` y llevan `at`. Se avisan con
 * `FailureAlert`; los errores de siempre (campos, límites, permisos) siguen con `FormMessage`.
 */
export const isNoResponse = (state: FormState) => state.status === "error" && state.at !== undefined;

/**
 * Aviso de un fallo sin respuesta: se anuncia a los lectores de pantalla y recibe el foco, porque el botón de enviar se
 * deshabilita mientras envía y el foco se perdía. Cada fallo es uno nuevo (`at`): el aviso se reinserta, así que un segundo
 * fallo igual se vuelve a anunciar y a enfocar.
 */
export function FailureAlert({ state, className }: { state: FormState; className?: string }) {
  const t = useTranslations("Form");
  const note = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (isNoResponse(state)) note.current?.focus();
  }, [state]);

  if (state.status !== "error" || state.at === undefined) return null;
  return (
    <p key={state.at} ref={note} role="alert" tabIndex={-1} className={cn("text-sm text-destructive focus:outline-none", className)}>
      {t(`errors.${state.formError ?? "unknown"}`)}
    </p>
  );
}
