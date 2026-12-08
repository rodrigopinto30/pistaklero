"use client";

import { useTranslations } from "next-intl";
import { useActionState, useEffect, useId, useRef, useTransition } from "react";
import { FeedbackFields, type FeedbackJob } from "@/components/applications/feedback-fields";
import { FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { idleState } from "@/lib/forms";
import { changeApplicationStatus, rejectApplication } from "../actions";

export type OpenStatus = "received" | "viewed" | "in_review" | "shortlisted" | "interview";
type NextStatus = "shortlisted" | "interview" | "hired";

// Avanza a la etapa siguiente, o saltea: contratar se puede desde cualquier etapa abierta.
const NEXT: Record<OpenStatus, NextStatus[]> = {
  received: ["shortlisted", "interview", "hired"],
  viewed: ["shortlisted", "interview", "hired"],
  in_review: ["shortlisted", "interview", "hired"],
  shortlisted: ["interview", "hired"],
  interview: ["hired"],
};

/**
 * Avanzar de estado o descartar. Descartar abre un diálogo que pide qué se priorizó para el puesto
 * (obligatorio: es la devolución que recibe la persona) y arma con eso un mensaje amable y editable.
 */
export function StatusForm({
  applicationId,
  status,
  candidateName,
  job,
}: {
  applicationId: string;
  status: OpenStatus;
  candidateName: string;
  job: FeedbackJob;
}) {
  const t = useTranslations("Applicants");
  const tStatus = useTranslations("Applicants.actions");
  const [advance, advanceAction] = useActionState(changeApplicationStatus, idleState);
  const idPrefix = `app-${applicationId}`;

  return (
    <div className="flex flex-col gap-3">
      <form action={advanceAction} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="applicationId" value={applicationId} />
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${idPrefix}-to`}>{t("moveTo", { name: candidateName })}</Label>
          <NativeSelect id={`${idPrefix}-to`} name="to" defaultValue={NEXT[status][0]} className="w-48">
            {NEXT[status].map((next) => (
              <option key={next} value={next}>
                {tStatus(next)}
              </option>
            ))}
          </NativeSelect>
        </div>
        <SubmitButton label={t("move")} variant="secondary" requireChanges={false} />
        <FormMessage state={advance} success="statusUpdated" />
      </form>

      <RejectDialog applicationId={applicationId} candidateName={candidateName} job={job} />
    </div>
  );
}

/** "Descartar a …": diálogo con la devolución. Esc o Cancelar cierran sin hacer nada. */
function RejectDialog({ applicationId, candidateName, job }: { applicationId: string; candidateName: string; job: FeedbackJob }) {
  const t = useTranslations("Applicants");
  const tConfirm = useTranslations("Confirm");
  const [state, action] = useActionState(rejectApplication, idleState);
  const [pending, startTransition] = useTransition();
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();

  // Listo: se cierra (la persona pasa a Cerradas y el aviso sale como toast).
  useEffect(() => {
    if (state.status === "success") dialog.current?.close();
  }, [state]);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
        className="inline-flex min-h-9 w-fit cursor-pointer items-center text-sm text-destructive underline-offset-4 hover:underline"
      >
        {t("rejectToggle", { name: candidateName })}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-description`}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[min(40rem,calc(100%-2rem))] overflow-y-auto overscroll-contain rounded-2xl bg-card p-6 text-foreground shadow-soft-lg backdrop:bg-black/50"
      >
        {/* Se envía a mano (sin el reinicio automático de React): después de un error no se pierde lo tildado. */}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            startTransition(() => action(data));
          }}
          className="flex flex-col gap-5"
        >
          <input type="hidden" name="applicationId" value={applicationId} />
          <div>
            <h2 id={`${id}-title`} className="text-lg font-semibold">
              {t("rejectTitle", { name: candidateName })}
            </h2>
            <p id={`${id}-description`} className="mt-1 text-sm text-muted-foreground">
              {t("rejectDescription")}
            </p>
          </div>
          <FeedbackFields idPrefix={`${id}-fb`} mode="reject" job={job} invalid={state.status === "error" && Boolean(state.fieldErrors.feedback)} />
          <FormMessage state={state} success="statusUpdated" />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => dialog.current?.close()} className={buttonVariants({ variant: "ghost" })}>
              {tConfirm("cancel")}
            </button>
            <Button type="submit" disabled={pending}>
              {t("reject")}
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
