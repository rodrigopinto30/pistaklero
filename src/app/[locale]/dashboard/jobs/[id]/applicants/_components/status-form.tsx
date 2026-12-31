"use client";

import { useTranslations } from "next-intl";
import { useActionState, useEffect, useId, useMemo, useRef, useTransition } from "react";
import { FeedbackFields, type FeedbackJob } from "@/components/applications/feedback-fields";
import { FailureAlert, focusUnlessTyping, isNoResponse } from "@/components/forms/failure-alert";
import { FormMessage, valueOf } from "@/components/forms/field";
import { keepOnFailure, recoverFromFailure } from "@/components/forms/keep-on-failure";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { notify } from "@/components/toaster";
import { type FormState, formValues, idleState } from "@/lib/forms";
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
  const tForm = useTranslations("Form");
  const tToasts = useTranslations("Toasts");
  const stageChanged = tForm("errors.stage_changed");
  const updated = tToasts("statusUpdated");
  // Sin respuesta no sale la pantalla de error de Next ni se pierde la etapa elegida. Al mover, la tarjeta cambia de pestaña y se
  // va con este formulario: el aviso de éxito (que antes no se llegaba a ver) y el de «ya cambió» salen como toast desde la
  // acción, antes del desmontaje. Repetir un movimiento es inofensivo (si ya estaba hecho, la base lo rechaza), pero sin respuesta
  // no se sabe si se movió: el aviso no afirma que no se guardó (contratar no se deshace desde la app).
  const moveKeepingChoice = useMemo(
    () =>
      keepOnFailure<FormState>(async (previous, formData) => {
        const result = await changeApplicationStatus(previous, formData);
        if (result.status === "success") notify(updated);
        if (result.status === "error" && result.formError === "stage_changed") notify(stageChanged, "error");
        return result;
      }, formValues, "unconfirmed_retry"),
    [stageChanged, updated]
  );
  const [advance, advanceAction] = useActionState(moveKeepingChoice, idleState);
  const idPrefix = `app-${applicationId}`;
  // Tras un fallo el formulario se reinicia: la etapa elegida se vuelve a ofrecer como la elegida.
  const chosen = valueOf(advance, "to", NEXT[status][0]);

  return (
    <div className="flex flex-col gap-3">
      <form action={advanceAction} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="applicationId" value={applicationId} />
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${idPrefix}-to`}>{t("moveTo", { name: candidateName })}</Label>
          <NativeSelect id={`${idPrefix}-to`} name="to" defaultValue={NEXT[status].includes(chosen as NextStatus) ? chosen : NEXT[status][0]} className="w-48">
            {NEXT[status].map((next) => (
              <option key={next} value={next}>
                {tStatus(next)}
              </option>
            ))}
          </NativeSelect>
        </div>
        <SubmitButton label={t("move")} variant="secondary" requireChanges={false} />
        <FailureAlert state={advance} className="basis-full" />
        {/* El éxito, «ya cambió de etapa» y el fallo sin respuesta se avisan aparte (toast desde la acción y aviso con foco): acá solo los errores de siempre. */}
        <FormMessage state={advance.status === "success" || isNoResponse(advance) || (advance.status === "error" && advance.formError === "stage_changed") ? idleState : advance} success="statusUpdated" />
      </form>

      <RejectDialog applicationId={applicationId} candidateName={candidateName} job={job} />
    </div>
  );
}

/**
 * Lo que arma el navegador cuando el pedido no tuvo respuesta (red cortada o servidor caído): el diálogo sigue abierto con lo
 * tildado y el mensaje. `run` hace que cada fallo sea uno nuevo para el aviso (se vuelve a anunciar y a enfocar).
 */
type RejectState = FormState | { status: "no_response"; run: number };

const noResponseState = (): RejectState => ({ status: "no_response", run: Date.now() });

/**
 * "Descartar a …": diálogo con la devolución. Esc o Cancelar cierran sin hacer nada (mientras envía no se puede cerrar:
 * cerrar no frena el pedido, que puede llegar igual y descartar a la persona sin que se vea).
 */
function RejectDialog({ applicationId, candidateName, job }: { applicationId: string; candidateName: string; job: FeedbackJob }) {
  const t = useTranslations("Applicants");
  const tConfirm = useTranslations("Confirm");
  const tForm = useTranslations("Form");
  const tToasts = useTranslations("Toasts");
  const notOpen = tForm("errors.not_open");
  const updated = tToasts("statusUpdated");
  // Sin respuesta no se sabe si el servidor descartó o no (pudo hacerlo y perderse solo la respuesta): por eso el aviso no
  // afirma que falló. Reintentar es seguro (si ya estaba descartada, la base lo rechaza y la acción actualiza la lista),
  // pero conviene mirar antes. El enlace abre «Cerradas» en otra pestaña: el diálogo es modal y cerrarlo para ir a mirar
  // (la pestaña es otra lista) descartaría lo tildado y el mensaje.
  const rejectOrRecover = useMemo(
    () =>
      recoverFromFailure<RejectState>(
        async (_previous, formData) => {
          const result = await rejectApplication(idleState, formData);
          // Al descartar la lista se actualiza y la tarjeta se va con este diálogo: ni el aviso de éxito (que antes no se
          // llegaba a ver) ni el de «ya no está abierta» pueden depender de que el diálogo siga montado. El toast sale del
          // layout y sobrevive.
          if (result.status === "success") notify(updated);
          if (result.status === "error" && result.formError === "not_open") notify(notOpen, "error");
          return result;
        },
        noResponseState
      ),
    [notOpen, updated]
  );
  const [state, action] = useActionState<RejectState, FormData>(rejectOrRecover, idleState);
  const [pending, startTransition] = useTransition();
  const dialog = useRef<HTMLDialogElement>(null);
  const noResponse = useRef<HTMLParagraphElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const id = useId();

  // Listo: se cierra (la persona pasa a Cerradas y el aviso sale como toast).
  useEffect(() => {
    if (state.status === "success") dialog.current?.close();
  }, [state]);

  // El botón se deshabilita mientras envía y el foco se pierde: al fallar, pasa al aviso. El aviso va justo encima de los
  // botones: se muestran juntos para poder reintentar sin desplazarse dentro del diálogo.
  useEffect(() => {
    if (state.status !== "no_response") return;
    focusUnlessTyping(noResponse.current, { preventScroll: true });
    actions.current?.scrollIntoView({ block: "nearest" });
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
        onCancel={(event) => {
          if (pending) event.preventDefault();
        }}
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
          {/* El éxito y «no_response» se avisan aparte (toast desde la acción y aviso con enlace): acá solo los errores de siempre. */}
          <FormMessage state={state.status === "no_response" || state.status === "success" ? idleState : state} success="statusUpdated" />
          {state.status === "no_response" && (
            <p key={state.run} ref={noResponse} role="alert" tabIndex={-1} className="text-sm text-destructive focus:outline-none">
              {t.rich("rejectNoResponse", {
                link: (chunks) => (
                  <a href="?estado=closed" target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-4">
                    {chunks}
                  </a>
                ),
              })}
            </p>
          )}
          <div ref={actions} className="flex scroll-mb-6 flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" disabled={pending} onClick={() => dialog.current?.close()} className={buttonVariants({ variant: "ghost" })}>
              {tConfirm("cancel")}
            </button>
            <Button type="submit" disabled={pending}>
              {pending ? t("bulk.sending") : t("reject")}
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
