"use client";

import { Check, ExternalLink, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { respondToInvitation } from "@/app/[locale]/calendar/invitation-actions";
import { Field } from "@/components/forms/field";
import { notify } from "@/components/toaster";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { CalendarEvent } from "@/lib/calendar/events";
import { hasStarted } from "@/lib/calendar/invitations";
import type { FormErrorCode } from "@/lib/forms";
import { cn } from "@/lib/utils";
import { formatWhen } from "./format";
import { KIND_STYLES } from "./kinds";
import { DialogCloseButton } from "./modal-dialog";

/** Quién invita: «Rita · Acme», o solo la empresa cuando no hay un nombre aparte. */
export function inviterLabel(organizerName: string, companyName: string): string {
  return organizerName && organizerName !== companyName ? `${organizerName} · ${companyName}` : companyName;
}

/**
 * Responde una invitación (la usan el detalle y el bloque de pendientes). Devuelve el estado para mostrar los botones
 * y el error, y avisa con un mensaje cuando salió bien.
 */
export function useInvitationResponse(invitationId: string, onAnswered: () => void) {
  const t = useTranslations("Calendar");
  const [error, setError] = useState<FormErrorCode | null>(null);
  const [pending, startTransition] = useTransition();

  function answer(accept: boolean, message?: string) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await respondToInvitation(invitationId, accept, message);
        if (result.status === "answered") {
          notify(t(accept ? "invitations.accepted" : "invitations.declined"));
          onAnswered();
        } else setError(result.formError);
      } catch {
        // Sin conexión: la acción ni llega al servidor.
        setError("unknown");
      }
    });
  }
  return { answer, pending, error };
}

/**
 * Aceptar y rechazar. Rechazar pide confirmar: desde la pantalla no hay forma de deshacerlo (la empresa tendría que volver a
 * invitar) y un toque equivocado puede costar una entrevista. En esa confirmación se puede dejar, si se quiere, un mensaje
 * para la empresa (por qué no se puede, o qué otro horario sirve). Los botones de las tarjetas llevan el título para
 * lectores de pantalla.
 */
export function ResponseActions({
  title,
  canAccept,
  declineLabel,
  pending,
  answer,
  titleForScreenReaders = false,
}: {
  title: string;
  canAccept: boolean;
  declineLabel: string;
  pending: boolean;
  answer: (accept: boolean, message?: string) => void;
  titleForScreenReaders?: boolean;
}) {
  const t = useTranslations("Calendar");
  const [confirming, setConfirming] = useState(false);
  // Lo que se escribe queda mientras el cuadro siga abierto: «Volver» y rechazar de nuevo no lo borra (un clic afuera no cierra
  // el detalle de una invitación, justamente para no perderlo).
  const [message, setMessage] = useState("");
  const declineButton = useRef<HTMLButtonElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const questionId = useId();
  const of = titleForScreenReaders ? <span className="sr-only"> {t("invitations.of", { title })}</span> : null;

  // Al abrir la pregunta el foco va a «Volver» (la opción segura, y no abre el teclado en el celular sin que se lo pida);
  // al cerrarla, vuelve a «Rechazar».
  const opened = useRef(false);
  useEffect(() => {
    if (confirming) backButton.current?.focus();
    else if (opened.current) declineButton.current?.focus();
    opened.current = true;
  }, [confirming]);

  if (confirming) {
    return (
      <div role="group" aria-labelledby={questionId} className="flex flex-col gap-3">
        <p id={questionId} className="text-sm font-medium">
          {t("invitations.declineConfirm")}
          {of}
        </p>
        <Field id={`${questionId}-message`} name="declineMessage" label={t("invitations.declineMessage")} hint={t("invitations.declineMessageHint")}>
          {(p) => <Textarea {...p} value={message} maxLength={500} rows={3} autoComplete="off" onChange={(event) => setMessage(event.target.value)} disabled={pending} />}
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="max-sm:h-11" onClick={() => answer(false, message)} disabled={pending}>
            <X aria-hidden="true" />
            {t("invitations.declineYes")}
            {of}
          </Button>
          <Button ref={backButton} type="button" className="max-sm:h-11" onClick={() => setConfirming(false)} disabled={pending}>
            {t("invitations.declineBack")}
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      {canAccept && (
        <Button type="button" className="max-sm:h-11" onClick={() => answer(true)} disabled={pending}>
          <Check aria-hidden="true" />
          {t("invitations.accept")}
          {of}
        </Button>
      )}
      <Button ref={declineButton} type="button" variant="outline" className="max-sm:h-11" onClick={() => setConfirming(true)} disabled={pending}>
        <X aria-hidden="true" />
        {declineLabel}
        {of}
      </Button>
    </div>
  );
}

/** El detalle de una reunión a la que me invitaron: quién, cuándo, el mensaje y aceptar o rechazar. Sin editar ni borrar. */
export function InvitationDetail({
  event,
  titleId,
  onClose,
  onDone,
}: {
  event: CalendarEvent;
  titleId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("Calendar");
  const tForm = useTranslations("Form");
  const locale = useLocale();
  const invitation = event.invitation;
  const { answer, pending, error } = useInvitationResponse(invitation?.id ?? "", onDone);
  if (!invitation) return null;
  const { icon: Icon, chip } = KIND_STYLES.meeting;
  const safeLink = /^https:\/\//.test(event.meetingUrl) ? event.meetingUrl : "";
  // Una reunión que ya empezó no se puede responder: se dice en vez de ofrecer botones que van a fallar.
  const started = hasStarted(event.startsAt);

  return (
    <div className="flex flex-col gap-4 p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className={cn("flex size-10 shrink-0 items-center justify-center rounded-full", chip)}>
          <Icon className="size-5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id={titleId} className="text-lg leading-snug font-semibold break-words">
            {event.title}
          </h2>
          <p className="text-sm text-muted-foreground">{t("invitations.from", { who: inviterLabel(invitation.organizerName, invitation.companyName) })}</p>
          <p className={cn("text-sm font-medium", invitation.status === "pending" ? "text-foreground" : "text-primary")}>
            {t(`invitations.status.${invitation.status}`)}
          </p>
        </div>
        <DialogCloseButton onClose={onClose} />
      </div>

      <dl className="flex flex-col gap-3 text-sm">
        <div className="flex flex-col gap-0.5">
          <dt className="font-medium">{t("detail.when")}</dt>
          <dd className="text-muted-foreground">{formatWhen(event, locale, t("allDay"))}</dd>
        </div>
        {event.location && (
          <div className="flex flex-col gap-0.5">
            <dt className="font-medium">{t("detail.where")}</dt>
            <dd className="break-words text-muted-foreground">{event.location}</dd>
          </div>
        )}
        {/* El enlace llega recién al aceptar y puede no haber ninguno (reunión presencial): sin enlace aceptada, no hay fila. */}
        {(safeLink || invitation.status === "pending") && (
          <div className="flex flex-col gap-0.5">
            <dt className="font-medium">{t("detail.link")}</dt>
            <dd>
              {safeLink ? (
                <>
                  <a href={safeLink} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex max-w-full items-center gap-1.5 break-all text-primary underline-offset-4 hover:underline">
                    <span>{t("detail.join")}</span>
                    <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
                    <span className="sr-only">{t("detail.newTab")}</span>
                  </a>
                  <span className="mt-0.5 block text-xs break-all text-muted-foreground">{safeLink}</span>
                </>
              ) : (
                <span className="text-muted-foreground">{t("invitations.linkAfterAccept")}</span>
              )}
            </dd>
          </div>
        )}
        {invitation.message && (
          <div className="flex flex-col gap-0.5">
            <dt className="font-medium">{t("invitations.messageFrom", { who: invitation.organizerName })}</dt>
            <dd className="break-words whitespace-pre-wrap text-muted-foreground">{invitation.message}</dd>
          </div>
        )}
      </dl>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {tForm(`errors.${error}`)}
        </p>
      )}

      {started ? (
        <p className="text-sm text-muted-foreground">{t("invitations.started")}</p>
      ) : (
        <ResponseActions
          title={event.title}
          canAccept={invitation.status === "pending"}
          declineLabel={invitation.status === "pending" ? t("invitations.decline") : t("invitations.cantGo")}
          pending={pending}
          answer={answer}
        />
      )}
    </div>
  );
}
