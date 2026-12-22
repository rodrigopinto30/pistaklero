"use client";

import { useLocale, useTranslations } from "next-intl";
import { Skeleton } from "@/components/page-skeleton";
import { Button } from "@/components/ui/button";
import { formatDay, type DayKey } from "@/lib/calendar/dates";
import { type CalendarEvent, isGuestOut, isPendingInvitation } from "@/lib/calendar/events";
import { cn } from "@/lib/utils";
import { formatSpan, formatTime } from "./format";
import { GuestStatusPill } from "./guest-status";
import { GUEST_OUT_TITLE, KIND_STYLES, PENDING_CHIP } from "./kinds";

/** Un evento en una celda del mes o de la grilla: una línea con su hora y su título, del color de su tipo. */
export function EventChip({ event, onOpen, className }: { event: CalendarEvent; onOpen: (event: CalendarEvent) => void; className?: string }) {
  const t = useTranslations("Calendar");
  const locale = useLocale();
  const { icon: Icon } = KIND_STYLES[event.kind];
  const pending = isPendingInvitation(event);
  return (
    <button
      type="button"
      onClick={() => onOpen(event)}
      className={cn("flex h-6 w-full min-w-0 items-center gap-1 rounded-md border-l-4 px-1.5 text-left text-xs font-medium hover:brightness-95", KIND_STYLES[event.kind].chip, pending && PENDING_CHIP, className)}
    >
      <span className="sr-only">
        {pending && `${t("invitations.pendingLabel")}. `}
        {event.guest && `${event.guest.name}: ${t(`invitations.guestPill.${event.guest.status}`)}. `}
        {t(`kinds.${event.kind}`)}:{" "}
      </span>
      <Icon aria-hidden="true" className="size-3 shrink-0" />
      {!event.allDay && <span className="shrink-0 tabular-nums">{formatTime(event.startsAt, locale)}</span>}
      <span className={cn("truncate", isGuestOut(event) && GUEST_OUT_TITLE)}>{event.title}</span>
    </button>
  );
}

/** Un evento como fila de una lista (el día elegido en el celular y la agenda): ícono de su tipo, título, hora y lugar. */
export function EventRow({ event, onOpen }: { event: CalendarEvent; onOpen: (event: CalendarEvent) => void }) {
  const t = useTranslations("Calendar");
  const locale = useLocale();
  const { icon: Icon, chip } = KIND_STYLES[event.kind];
  const pending = isPendingInvitation(event);
  return (
    <button
      type="button"
      onClick={() => onOpen(event)}
      className={cn("flex w-full items-start gap-3 rounded-xl border bg-card p-3 text-left transition-colors hover:bg-muted/60", pending ? "border-2 border-dashed border-primary" : "border-border")}
    >
      <span aria-hidden="true" className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full", chip)}>
        <Icon className="size-4" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={cn("font-medium break-words", isGuestOut(event) && GUEST_OUT_TITLE)}>{event.title}</span>
        <span className="text-sm text-muted-foreground">
          <span className="sr-only">{t(`kinds.${event.kind}`)}. </span>
          {formatSpan(event, locale, t("allDay"))}
          {event.location && ` · ${event.location}`}
        </span>
        {/* A quién se invitó y qué respondió: pendiente, aceptada, rechazada o cancelada. */}
        {event.guest && (
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <span className="break-words text-muted-foreground">
              <span className="sr-only">{t("invitations.guestLabel")}: </span>
              {event.guest.name}
            </span>
            <GuestStatusPill status={event.guest.status} />
          </span>
        )}
        {/* Lo que dejó escrito al rechazar: una vista previa de dos renglones, sin saltos (entero en el detalle). Se oculta a
            los lectores de pantalla: hasta 500 letras no caben en el nombre de un botón; lo leen en el detalle. */}
        {event.guest?.reply && (
          <span aria-hidden="true" className="mt-1 line-clamp-2 text-sm break-words text-muted-foreground">
            {t("invitations.replyQuote", { text: event.guest.reply })}
          </span>
        )}
        {pending && <span className="text-sm font-medium text-foreground">{t("invitations.pendingLabel")}</span>}
      </span>
    </button>
  );
}

/** Los eventos de un solo día, con un mensaje y un atajo para crear si no hay ninguno. */
export function DayEvents({
  day,
  events,
  loading,
  onOpen,
  onCreate,
}: {
  day: DayKey;
  events: CalendarEvent[] | undefined;
  /** Antes de que el navegador ubique los eventos no se sabe qué hay: se reserva el lugar en vez de decir "no hay nada". */
  loading: boolean;
  onOpen: (event: CalendarEvent) => void;
  onCreate: () => void;
}) {
  const t = useTranslations("Calendar");
  const locale = useLocale();
  return (
    <section aria-labelledby={`day-${day}`} className="flex flex-col gap-3">
      <h3 id={`day-${day}`} className="text-base font-semibold first-letter:uppercase">
        {formatDay(day, locale, { weekday: "long", day: "numeric", month: "long" })}
      </h3>
      {loading ? (
        <div role="status">
          <span className="sr-only">{t("loading")}</span>
          <Skeleton className="h-[4.25rem] w-full rounded-xl" />
        </div>
      ) : events && events.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {events.map((event) => (
            <li key={event.id}>
              <EventRow event={event} onOpen={onOpen} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-start gap-2 rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
          <p>{t("emptyDay")}</p>
          <Button type="button" variant="outline" size="sm" onClick={onCreate}>
            {t("createOnDay")}
          </Button>
        </div>
      )}
    </section>
  );
}

/** La agenda: los próximos días con eventos, uno debajo del otro. */
export function AgendaList({
  days,
  byDay,
  today,
  onOpen,
  onCreate,
}: {
  days: DayKey[];
  byDay: Map<DayKey, CalendarEvent[]> | null;
  today: DayKey | null;
  onOpen: (event: CalendarEvent) => void;
  onCreate: () => void;
}) {
  const t = useTranslations("Calendar");
  const locale = useLocale();
  if (!byDay) {
    return (
      <div role="status" className="flex flex-col gap-2">
        <span className="sr-only">{t("loading")}</span>
        <Skeleton className="h-[4.25rem] w-full rounded-xl" />
        <Skeleton className="h-[4.25rem] w-full rounded-xl" />
        <Skeleton className="h-[4.25rem] w-full rounded-xl" />
      </div>
    );
  }
  const withEvents = days.filter((day) => byDay.has(day));
  if (withEvents.length === 0) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">
        <p>{t("emptyAgenda")}</p>
        <Button type="button" variant="outline" size="sm" onClick={onCreate}>
          {t("createOnDay")}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      {withEvents.map((day) => (
        <section key={day} aria-labelledby={`agenda-${day}`} className="flex flex-col gap-2">
          <h3 id={`agenda-${day}`} className="text-base font-semibold first-letter:uppercase">
            {formatDay(day, locale, { weekday: "long", day: "numeric", month: "long" })}
            {day === today && <span className="ml-2 rounded-full bg-primary px-2 py-0.5 align-middle text-xs font-medium text-primary-foreground normal-case">{t("today")}</span>}
          </h3>
          <ul className="flex flex-col gap-2">
            {byDay.get(day)?.map((event) => (
              <li key={event.id}>
                <EventRow event={event} onOpen={onOpen} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
