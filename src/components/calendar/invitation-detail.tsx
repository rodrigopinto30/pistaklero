"use client";

import { Check, ExternalLink, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { respondToInvitation } from "@/app/[locale]/calendar/invitation-actions";
import { notify } from "@/components/toaster";
import { Button } from "@/components/ui/button";
import type { CalendarEvent } from "@/lib/calendar/events";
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

  function answer(accept: boolean) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await respondToInvitation(invitationId, accept);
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

      <div className="flex flex-wrap gap-2">
        {invitation.status === "pending" && (
          <Button type="button" onClick={() => answer(true)} disabled={pending}>
            <Check aria-hidden="true" />
            {t("invitations.accept")}
          </Button>
        )}
        <Button type="button" variant="outline" onClick={() => answer(false)} disabled={pending}>
          <X aria-hidden="true" />
          {invitation.status === "pending" ? t("invitations.decline") : t("invitations.cantGo")}
        </Button>
      </div>
    </div>
  );
}
