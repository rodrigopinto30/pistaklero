"use client";

import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/**
 * Para lo más grave (eliminar la cuenta): un diálogo que pide la contraseña actual. Va dentro del
 * <form> de la acción, que la recibe en `password` y la verifica en el servidor.
 * - El foco arranca en la contraseña; "Cancelar" y Esc cierran sin hacer nada.
 * - El botón queda deshabilitado hasta escribir algo. Si la contraseña no es correcta, el diálogo
 *   sigue abierto con el error (role="alert"), el campo se vacía y recibe el foco para reintentar.
 */
export function PasswordConfirmButton({
  children,
  title,
  description,
  confirmLabel,
  error,
  attempt,
}: {
  children: React.ReactNode;
  title: string;
  description: string;
  confirmLabel: string;
  /** El error del último intento (ya traducido), o nada. */
  error?: React.ReactNode;
  /** Cambia en cada intento: así el mismo error repetido vuelve a enfocar el campo. */
  attempt?: number;
}) {
  const t = useTranslations("Confirm");
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [filled, setFilled] = useState(false);
  const id = useId();

  useEffect(() => {
    if (!attempt || !dialog.current?.open) return;
    if (input.current) input.current.value = "";
    setFilled(false);
    input.current?.focus();
  }, [attempt]);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (input.current) input.current.value = "";
          setFilled(false);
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
        <label htmlFor={`${id}-password`} className="mt-5 block text-sm font-medium">
          {t("passwordToConfirm")}
        </label>
        <input
          ref={input}
          id={`${id}-password`}
          name="password"
          type="password"
          autoComplete="current-password"
          required
          autoFocus
          onInput={(event) => setFilled(event.currentTarget.value.length > 0)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className="mt-2 h-10 w-full rounded-lg border border-input bg-field px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-invalid:border-destructive"
        />
        {error && (
          <p id={`${id}-error`} role="alert" className="mt-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <Link href="/forgot-password" className="mt-2 inline-block text-sm text-violet underline-offset-4 hover:underline">
          {t("forgotPassword")}
        </Link>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={() => dialog.current?.close()} className={buttonVariants({ variant: "ghost" })}>
            {t("cancel")}
          </button>
          <Submit disabled={!filled}>{confirmLabel}</Submit>
        </div>
      </dialog>
    </>
  );
}

function Submit({ disabled, children }: { disabled: boolean; children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      className={cn(buttonVariants({ variant: "destructive" }), "bg-destructive text-white hover:bg-destructive/90")}
    >
      {pending && <Loader2 aria-hidden="true" className="animate-spin" />}
      {children}
    </button>
  );
}
