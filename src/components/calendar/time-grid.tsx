"use client";

import { useLocale, useTranslations } from "next-intl";
import { type CSSProperties, type MouseEvent, useEffect, useRef, useState } from "react";
import { type DayKey, formatDay } from "@/lib/calendar/dates";
import { type CalendarEvent, isGuestOut, isPendingInvitation, layoutBlocks, minutesInDay } from "@/lib/calendar/events";
import { cn } from "@/lib/utils";
import { EventChip } from "./event-list";
import { formatHourLabel, formatSpan } from "./format";
import { GUEST_OUT_TITLE, KIND_STYLES, PENDING_CHIP } from "./kinds";

const HOUR_PX = 48;
const PX_PER_MINUTE = HOUR_PX / 60;
/** La primera hora que se ve al abrir un día que no es hoy. */
const FIRST_HOUR = 7;

/** Minutos desde la medianoche, en el reloj del navegador, que se actualizan cada minuto. */
function useMinutesNow(enabled: boolean): number | null {
  const [minutes, setMinutes] = useState<number | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const tick = () => {
      const now = new Date();
      setMinutes(now.getHours() * 60 + now.getMinutes());
    };
    tick();
    const timer = setInterval(tick, 60_000);
    return () => clearInterval(timer);
  }, [enabled]);
  return enabled ? minutes : null;
}

/**
 * La semana o el día: una fila arriba con los eventos de todo el día y, abajo, una grilla de 24 horas con cada evento
 * ubicado por su hora (los que se superponen se reparten el ancho). Hacer clic en un hueco de la grilla crea un evento
 * a esa hora (con teclado, se crea con el botón "Crear"). En pantallas angostas la semana se desplaza de costado.
 */
export function TimeGrid({
  days,
  today,
  byDay,
  onOpen,
  onCreateAt,
  onOpenDay,
}: {
  days: DayKey[];
  today: DayKey | null;
  byDay: Map<DayKey, CalendarEvent[]> | null;
  onOpen: (event: CalendarEvent) => void;
  onCreateAt: (day: DayKey, minutes: number) => void;
  /** Con varios días, el encabezado de cada uno lleva a la vista de ese día. */
  onOpenDay?: (day: DayKey) => void;
}) {
  const t = useTranslations("Calendar");
  const locale = useLocale();
  const scroller = useRef<HTMLDivElement>(null);
  const now = useMinutesNow(byDay !== null && today !== null && days.includes(today));
  const columns = { gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(0, 1fr))` } satisfies CSSProperties;
  const single = days.length === 1;

  // Al abrir, la grilla muestra la hora que importa: un poco antes de ahora si el día es hoy, o la primera hora del día.
  const first = days[0];
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const start = now !== null ? Math.max(0, now - 120) : FIRST_HOUR * 60 - 15;
    element.scrollTop = start * PX_PER_MINUTE;
    // Solo al cambiar de días (no cada minuto que corre el reloj).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first, days.length, byDay === null]);

  function createAt(day: DayKey, event: MouseEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const minutes = Math.floor((event.clientY - rect.top) / PX_PER_MINUTE / 30) * 30;
    onCreateAt(day, Math.min(Math.max(minutes, 0), 23 * 60 + 30));
  }

  const gutter = "[scrollbar-gutter:stable] overflow-y-hidden";

  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-card">
      <div className={cn(!single && "min-w-[44rem]")}>
        {/* Encabezado: el día de cada columna. */}
        <div className={cn("grid border-b border-border", gutter)} style={columns}>
          <div />
          {days.map((day) => {
            const isToday = day === today;
            const heading = (
              <>
                <span className="text-xs font-medium text-muted-foreground capitalize">{formatDay(day, locale, { weekday: "short" })}</span>
                <span className={cn("flex size-9 items-center justify-center rounded-full text-lg tabular-nums", isToday && "bg-primary font-semibold text-primary-foreground")}>{Number(day.slice(8))}</span>
              </>
            );
            return (
              <div key={day} className="flex flex-col items-center gap-0.5 border-l border-border py-2">
                {onOpenDay && !single ? (
                  <button type="button" onClick={() => onOpenDay(day)} aria-label={`${formatDay(day, locale, { weekday: "short" })} ${Number(day.slice(8))}, ${formatDay(day, locale, { dateStyle: "full" })}`} aria-current={isToday ? "date" : undefined} className="flex flex-col items-center gap-0.5 rounded-xl px-2 hover:bg-muted">
                    {heading}
                  </button>
                ) : (
                  <div aria-current={isToday ? "date" : undefined} className="flex flex-col items-center gap-0.5">
                    {heading}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Eventos de todo el día. */}
        <div className={cn("grid border-b border-border", gutter)} style={columns}>
          <div className="flex items-start justify-end px-1.5 py-1.5 text-[0.6875rem] leading-tight text-muted-foreground">{t("allDay")}</div>
          {days.map((day) => (
            <ul key={day} className="flex min-h-9 flex-col gap-0.5 border-l border-border p-1">
              {byDay
                ?.get(day)
                ?.filter((event) => event.allDay)
                .map((event) => (
                  <li key={event.id}>
                    <EventChip event={event} onOpen={onOpen} />
                  </li>
                ))}
            </ul>
          ))}
        </div>

        {/* Las 24 horas. */}
        <div ref={scroller} role="region" aria-label={t("timeGrid")} tabIndex={0} className="max-h-[60dvh] overflow-y-auto [scrollbar-gutter:stable]">
          <div className="relative grid" style={{ ...columns, height: 24 * HOUR_PX }}>
            <div aria-hidden="true" className="relative">
              {Array.from({ length: 23 }, (_, i) => i + 1).map((hour) => (
                <span key={hour} className="absolute right-2 -translate-y-1/2 text-[0.6875rem] text-muted-foreground tabular-nums" style={{ top: hour * HOUR_PX }}>
                  {formatHourLabel(hour, locale)}
                </span>
              ))}
            </div>
            {days.map((day) => {
              const timed = byDay?.get(day)?.filter((event) => !event.allDay) ?? [];
              const placed = layoutBlocks(
                timed.map((event) => {
                  const { start, end } = minutesInDay(event, day);
                  return { id: event.id, start, end };
                })
              );
              return (
                <div
                  key={day}
                  role="group"
                  aria-label={formatDay(day, locale, { dateStyle: "full" })}
                  onClick={(event) => createAt(day, event)}
                  className={cn("relative border-l border-border", day === today && "bg-action/20")}
                  style={{ backgroundImage: "repeating-linear-gradient(to bottom, transparent 0, transparent 47px, var(--border) 47px, var(--border) 48px)" }}
                >
                  {placed.map((block) => {
                    const event = timed.find((item) => item.id === block.id);
                    if (!event) return null;
                    const { icon: Icon, chip } = KIND_STYLES[event.kind];
                    const height = Math.max((block.end - block.start) * PX_PER_MINUTE, 22);
                    const pending = isPendingInvitation(event);
                    return (
                      <button
                        key={block.id}
                        type="button"
                        onClick={() => onOpen(event)}
                        className={cn("absolute z-[1] flex flex-col overflow-hidden rounded-md border-l-4 px-1.5 py-0.5 text-left text-xs leading-tight font-medium hover:brightness-95", chip, pending && PENDING_CHIP)}
                        style={{
                          top: block.start * PX_PER_MINUTE,
                          height,
                          left: `calc(${(block.column / block.columns) * 100}% + 1px)`,
                          width: `calc(${100 / block.columns}% - 3px)`,
                        }}
                      >
                        <span className="sr-only">
                          {pending && `${t("invitations.pendingLabel")}. `}
                          {event.guest && `${event.guest.name}: ${t(`invitations.guestPill.${event.guest.status}`)}. `}
                          {t(`kinds.${event.kind}`)}:{" "}
                        </span>
                        <span className="flex min-w-0 items-start gap-1">
                          <Icon aria-hidden="true" className="mt-px size-3 shrink-0" />
                          {/* Si el evento es alto, el título puede ocupar dos renglones. */}
                          <span className={cn(height >= 64 ? "line-clamp-2 break-words" : "truncate", isGuestOut(event) && GUEST_OUT_TITLE)}>{event.title}</span>
                        </span>
                        {/* Quien usa lector de pantalla siempre oye la hora; a la vista, si el bloque es bajo, no entra. */}
                        <span className={cn("tabular-nums opacity-90", height >= 40 ? "truncate" : "sr-only")}>{formatSpan(event, locale, t("allDay"))}</span>
                      </button>
                    );
                  })}
                  {day === today && now !== null && (
                    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-[2] h-0.5 bg-destructive" style={{ top: now * PX_PER_MINUTE }}>
                      <span className="absolute -top-[3px] -left-1 size-2 rounded-full bg-destructive" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
