"use client";

import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Para lo más grave (eliminar la cuenta): como en GitHub, hay que escribir una palabra para habilitar
 * el botón. Va dentro del <form> de la acción, que recibe lo escrito en `name` y lo vuelve a verificar.
 * - El foco arranca en el campo; "Cancelar" y Esc cierran sin hacer nada.
 * - El botón queda deshabilitado (y lo dice) hasta que la palabra coincide exactamente.
 */
export function TypeToConfirmButton({
  children,
  title,
  description,
  word,
  confirmLabel,
  name,
}: {
  children: React.ReactNode;
  title: string;
  description: string;
  /** La palabra a escribir ("ELIMINAR" o "DELETE"). */
  word: string;
  confirmLabel: string;
  name: string;
}) {
  const t = useTranslations("Confirm");
  const dialog = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState("");
  const id = useId();
  const matches = typed.trim() === word;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setTyped("");
          dialog.current?.showModal();
        }}
        aria-haspopup="dialog"
        className={cn(buttonVariants({ variant: "destructive" }), "self-start bg-destructive text-white hover:bg-destructive/90")}
      >
        {children}
      </button>
      <dialog
        ref={dialog}
        role="alertdialog"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-description`}
        className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-2xl bg-card p-6 text-foreground shadow-soft-lg backdrop:bg-black/50"
      >
        <h2 id={`${id}-title`} className="text-lg font-semibold">
          {title}
        </h2>
        <p id={`${id}-description`} className="mt-2 text-sm text-muted-foreground">
          {description}
        </p>
        <label htmlFor={`${id}-input`} className="mt-5 block text-sm font-medium">
          {t.rich("typeToConfirm", { word, strong: (chunks) => <strong className="font-mono text-destructive">{chunks}</strong> })}
        </label>
        <input
          id={`${id}-input`}
          name={name}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          autoFocus
          className="mt-2 h-10 w-full rounded-lg border border-input bg-field px-3 font-mono focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        />
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={() => dialog.current?.close()} className={buttonVariants({ variant: "ghost" })}>
            {t("cancel")}
          </button>
          <button
            type="submit"
            disabled={!matches}
            onClick={() => dialog.current?.close()}
            className={cn(buttonVariants({ variant: "destructive" }), "bg-destructive text-white hover:bg-destructive/90")}
          >
            {confirmLabel}
          </button>
        </div>
      </dialog>
    </>
  );
}
