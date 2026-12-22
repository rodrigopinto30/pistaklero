"use client";

import { CalendarClock } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";
import { GUEST_TONES } from "@/components/calendar/guest-status";
import { Skeleton } from "@/components/page-skeleton";
import { cn } from "@/lib/utils";

const noSubscription = () => () => {};

/**
 * La próxima reunión agendada con quien se postuló y qué respondió (en texto, no solo por color; los mismos tonos que la píldora de la agenda). La fecha se ubica en
 * el navegador: el servidor no sabe en qué zona está la persona.
 */
export function MeetingBadge({ status, startsAt }: { status: "pending" | "accepted" | "declined"; startsAt: string }) {
  const t = useTranslations("Applicants.meeting.badge");
  const locale = useLocale();
  const mounted = useSyncExternalStore(noSubscription, () => true, () => false);
  const when = mounted ? new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(startsAt)) : "";
  return (
    <div className={cn("inline-flex min-h-8 w-fit max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium", GUEST_TONES[status])}>
      <CalendarClock aria-hidden="true" className="size-3.5 shrink-0" />
      {mounted ? <span className="break-words">{t(status, { when })}</span> : <Skeleton className="h-5 w-44" />}
    </div>
  );
}
