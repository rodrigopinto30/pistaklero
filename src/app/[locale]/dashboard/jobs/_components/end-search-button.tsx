"use client";

import { Flag } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useRef } from "react";
import { EndSearchReasons } from "@/components/jobs/end-search-reasons";
import { buttonVariants } from "@/components/ui/button";
import { endJobSearch } from "../actions";

/**
 * "Finalizar búsqueda" (definitivo, distinto de pausar): pide cómo terminó y cierra las postulaciones
 * abiertas con aviso a cada persona. Diálogo modal: el foco arranca en la primera opción; Esc cancela.
 */
export function EndSearchButton({ jobId, title }: { jobId: string; title: string }) {
  const t = useTranslations("Jobs.endSearch");
  const tConfirm = useTranslations("Confirm");
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()} className={buttonVariants({ variant: "outline" })}>
        <Flag aria-hidden="true" />
        {t("button")}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-description`}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[min(40rem,calc(100%-2rem))] overflow-y-auto overscroll-contain rounded-2xl bg-card p-6 text-foreground shadow-soft-lg backdrop:bg-black/50"
      >
        <form action={endJobSearch}>
          <input type="hidden" name="jobId" value={jobId} />
          <h2 id={`${id}-title`} className="text-lg font-semibold">
            {t("title", { title })}
          </h2>
          <p id={`${id}-description`} className="mt-2 text-sm text-muted-foreground">
            {t("description")}
          </p>
          <EndSearchReasons jobId={jobId} />
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => dialog.current?.close()} className={buttonVariants({ variant: "ghost" })}>
              {tConfirm("cancel")}
            </button>
            <button type="submit" className={buttonVariants()}>
              {t("confirm")}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
