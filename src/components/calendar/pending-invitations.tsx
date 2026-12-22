"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { Skeleton } from "@/components/page-skeleton";
import { useRouter } from "@/i18n/navigation";
import type { CalendarEvent } from "@/lib/calendar/events";
import { formatWhen } from "./format";
import { inviterLabel, ResponseActions, useInvitationResponse } from "./invitation-detail";

const noSubscription = () => () => {};

/**
 * Las invitaciones a reuniones que esperan respuesta, arriba del calendario (aunque caigan en otro mes). Sin ninguna,
 * no se muestra nada. La fecha y la hora se ubican en el navegador: el servidor no sabe en qué zona está la persona.
 */
export function PendingInvitations({ invitations }: { invitations: CalendarEvent[] }) {
  const t = useTranslations("Calendar");
  // Al responder, la tarjeta con el foco desaparece: el foco pasa al título del bloque (o al del calendario si no queda ninguna).
  const previous = useRef(invitations.length);
  useEffect(() => {
    const lost = !document.activeElement || document.activeElement === document.body;
    if (invitations.length < previous.current && lost) (document.getElementById("pending-invitations") ?? document.getElementById("calendar-title"))?.focus();
    previous.current = invitations.length;
  }, [invitations.length]);
  if (invitations.length === 0) return null;
  return (
    <section aria-labelledby="pending-invitations" className="flex flex-col gap-3 rounded-2xl border-2 border-dashed border-primary bg-card p-4">
      <h2 id="pending-invitations" tabIndex={-1} className="text-lg font-semibold">
        {t("invitations.pendingTitle", { count: invitations.length })}
      </h2>
      <p className="-mt-2 text-sm text-muted-foreground">{t("invitations.pendingHint")}</p>
      <ul className="flex flex-col gap-3">
        {invitations.map((event) => (
          <li key={event.invitation?.id ?? event.id}>
            <PendingCard event={event} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function PendingCard({ event }: { event: CalendarEvent }) {
  const t = useTranslations("Calendar");
  const tForm = useTranslations("Form");
  const locale = useLocale();
  const router = useRouter();
  const mounted = useSyncExternalStore(noSubscription, () => true, () => false);
  const invitation = event.invitation;
  const { answer, pending, error } = useInvitationResponse(invitation?.id ?? "", () => router.refresh());
  if (!invitation) return null;

  return (
    // Al pedir la confirmación de rechazar (con su caja de texto) los botones pasan abajo, a todo el ancho.
    <div className="flex flex-col gap-3 rounded-xl bg-muted/50 p-3 sm:flex-row sm:items-start sm:justify-between sm:has-[[role=group]]:flex-col sm:has-[[role=group]]:items-stretch">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="font-medium break-words">{event.title}</p>
        <p className="text-sm text-muted-foreground">{t("invitations.from", { who: inviterLabel(invitation.organizerName, invitation.companyName) })}</p>
        {mounted ? (
          <p className="text-sm text-muted-foreground">{formatWhen(event, locale, t("allDay"))}</p>
        ) : (
          <Skeleton className="h-10 w-56 max-w-full sm:h-5" />
        )}
        {invitation.message && <p className="text-sm break-words whitespace-pre-wrap">{invitation.message}</p>}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {tForm(`errors.${error}`)}
          </p>
        )}
      </div>
      <div className="shrink-0 sm:max-w-72 sm:has-[[role=group]]:max-w-none">
        <ResponseActions title={event.title} canAccept declineLabel={t("invitations.decline")} pending={pending} answer={answer} titleForScreenReaders />
      </div>
    </div>
  );
}
