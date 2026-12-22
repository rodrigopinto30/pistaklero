"use client";

import { Popover } from "@base-ui/react/popover";
import { CalendarDays, Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { eventsBetween } from "@/app/[locale]/calendar/actions";
import { formatSpan } from "@/components/calendar/format";
import { KIND_STYLES } from "@/components/calendar/kinds";
import { Tip } from "@/components/tip";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { addDays, type DayKey, formatDay, localDayKey } from "@/lib/calendar/dates";
import { type CalendarEvent, groupByDay, isPendingInvitation } from "@/lib/calendar/events";
import { cn } from "@/lib/utils";

type Loaded = { status: "loading" } | { status: "error" } | { status: "ok"; events: CalendarEvent[] };

/** Cuántos días hacia adelante muestra el panel (además de hoy). */
const UPCOMING_DAYS = 7;

/**
 * El ícono del calendario en el encabezado (solo con sesión). Al tocarlo se abre un panel rápido con lo de hoy y lo
 * de los próximos días, y los accesos a abrir el calendario completo o crear un evento. Los eventos se piden recién al
 * abrirlo, con las fechas del reloj del navegador.
 */
export function CalendarButton() {
  const t = useTranslations("Calendar");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const request = useRef(0);

  function load() {
    const id = ++request.current;
    setLoaded({ status: "loading" });
    const from = new Date();
    from.setHours(0, 0, 0, 0);
    const to = new Date(from);
    to.setDate(to.getDate() + UPCOMING_DAYS + 1);
    eventsBetween(from.toISOString(), to.toISOString())
      .then((result) => {
        if (id === request.current) setLoaded(result.status === "ok" ? result : { status: "error" });
      })
      .catch(() => {
        if (id === request.current) setLoaded({ status: "error" });
      });
  }

  const today = localDayKey(new Date());
  const byDay = loaded.status === "ok" ? groupByDay(loaded.events) : null;
  const days = Array.from({ length: UPCOMING_DAYS + 1 }, (_, i) => addDays(today, i)).filter((day) => byDay?.has(day));

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) load();
      }}
    >
      <Tip label={t("peek.open")} side="bottom">
        <Popover.Trigger aria-label={t("peek.open")} className="flex size-11 shrink-0 items-center justify-center rounded-full text-foreground transition-colors hover:bg-muted data-popup-open:bg-muted max-sm:size-10">
          <CalendarDays aria-hidden="true" className="size-5" />
        </Popover.Trigger>
      </Tip>
      <Popover.Portal>
        <Popover.Positioner sideOffset={8} align="end" collisionPadding={8} className="z-50">
          <Popover.Popup className="flex max-h-[min(32rem,80dvh)] w-[min(22rem,calc(100vw-1rem))] origin-[var(--transform-origin)] flex-col rounded-2xl bg-popover text-popover-foreground shadow-soft-lg outline-none transition-[scale,opacity] duration-200 ease-out data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 motion-reduce:transition-none">
            <Popover.Title className="px-4 pt-4 pb-2 text-base font-semibold">{t("peek.title")}</Popover.Title>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-2">
              {loaded.status === "loading" && (
                <p role="status" className="py-4 text-sm text-muted-foreground">
                  {t("peek.loading")}
                </p>
              )}
              {loaded.status === "error" && (
                <p role="alert" className="py-4 text-sm text-destructive">
                  {t("peek.error")}
                </p>
              )}
              {byDay && days.length === 0 && <p className="py-4 text-sm text-muted-foreground">{t("peek.empty")}</p>}
              {byDay &&
                days.map((day) => (
                  <PeekDay key={day} day={day} label={day === today ? t("peek.today") : formatDay(day, locale, { weekday: "long", day: "numeric", month: "long" })} events={byDay.get(day) ?? []} onNavigate={() => setOpen(false)} />
                ))}
            </div>
            <div className="flex flex-wrap gap-2 border-t border-border p-3">
              <Link href={{ pathname: "/calendar", query: { fecha: today } }} onClick={() => setOpen(false)} className={cn(buttonVariants({ size: "sm" }), "flex-1")}>
                {t("peek.openCalendar")}
              </Link>
              <Link href={{ pathname: "/calendar", query: { fecha: today, nuevo: "1" } }} onClick={() => setOpen(false)} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "flex-1")}>
                <Plus aria-hidden="true" />
                {t("peek.newEvent")}
              </Link>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function PeekDay({ day, label, events, onNavigate }: { day: DayKey; label: string; events: CalendarEvent[]; onNavigate: () => void }) {
  const t = useTranslations("Calendar");
  const locale = useLocale();
  return (
    <section aria-label={label} className="flex flex-col gap-1 py-2">
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{label}</h3>
      <ul className="flex flex-col gap-0.5">
        {events.map((event) => {
          const { icon: Icon, chip } = KIND_STYLES[event.kind];
          return (
            <li key={event.id}>
              <Link
                href={{ pathname: "/calendar", query: { vista: "dia", fecha: day } }}
                onClick={onNavigate}
                className="flex items-start gap-2.5 rounded-xl px-2 py-1.5 hover:bg-muted"
              >
                <span aria-hidden="true" className={cn("mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full", chip)}>
                  <Icon className="size-3.5" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium">
                    <span className="sr-only">{t(`kinds.${event.kind}`)}: </span>
                    {event.title}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {formatSpan(event, locale, t("allDay"))}
                    {isPendingInvitation(event) && ` · ${t("invitations.pendingLabel")}`}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
