"use client";

import { Check, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";
import { Skeleton } from "@/components/page-skeleton";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";
import type { CalendarEvent } from "@/lib/calendar/events";
import { formatWhen } from "./format";
import { inviterLabel, useInvitationResponse } from "./invitation-detail";

const noSubscription = () => () => {};

/**
 * Las invitaciones a reuniones que esperan respuesta, arriba del calendario (aunque caigan en otro mes). Sin ninguna,
 * no se muestra nada. La fecha y la hora se ubican en el navegador: el servidor no sabe en qué zona está la persona.
 */
export function PendingInvitations({ invitations }: { invitations: CalendarEvent[] }) {
  const t = useTranslations("Calendar");
  if (invitations.length === 0) return null;
  return (
    <section aria-labelledby="pending-invitations" className="flex flex-col gap-3 rounded-2xl border-2 border-dashed border-primary bg-card p-4">
      <h2 id="pending-invitations" className="text-lg font-semibold">
        {t("invitations.pendingTitle", { count: invitations.length })}
      </h2>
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
    <div className="flex flex-col gap-3 rounded-xl bg-muted/50 p-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="font-medium break-words">{event.title}</p>
        <p className="text-sm text-muted-foreground">{t("invitations.from", { who: inviterLabel(invitation.organizerName, invitation.companyName) })}</p>
        {mounted ? (
          <p className="text-sm text-muted-foreground">{formatWhen(event, locale, t("allDay"))}</p>
        ) : (
          <Skeleton className="h-5 w-56 max-w-full" />
        )}
        {invitation.message && <p className="text-sm break-words whitespace-pre-wrap">{invitation.message}</p>}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {tForm(`errors.${error}`)}
          </p>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        <Button type="button" size="sm" onClick={() => answer(true)} disabled={pending}>
          <Check aria-hidden="true" />
          {t("invitations.accept")}
          <span className="sr-only"> {t("invitations.of", { title: event.title })}</span>
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => answer(false)} disabled={pending}>
          <X aria-hidden="true" />
          {t("invitations.decline")}
          <span className="sr-only"> {t("invitations.of", { title: event.title })}</span>
        </Button>
      </div>
    </div>
  );
}
