"use client";

import { useLocale, useTranslations } from "next-intl";
import { type KeyboardEvent, useEffect, useRef } from "react";
import { addDays, addMonths, type DayKey, formatDay, startOfWeek, type WeekStart } from "@/lib/calendar/dates";
import { type CalendarEvent, isPendingInvitation } from "@/lib/calendar/events";
import { cn } from "@/lib/utils";
import { EventChip } from "./event-list";
import { KIND_STYLES } from "./kinds";

/** Cuántos eventos entran en una celda: hasta tres; con más, dos y el "+N más" (así todas las filas miden lo mismo y nada se corre al cargar). */
const CHIPS_PER_DAY = 3;
const CHIPS_WITH_MORE = 2;

/** A qué día lleva cada tecla (como en un calendario de fechas): flechas, inicio y fin de semana, y mes anterior o siguiente. */
function targetOf(key: DayKey, pressed: string, weekStart: WeekStart): DayKey | null {
  switch (pressed) {
    case "ArrowLeft":
      return addDays(key, -1);
    case "ArrowRight":
      return addDays(key, 1);
    case "ArrowUp":
      return addDays(key, -7);
    case "ArrowDown":
      return addDays(key, 7);
    case "Home":
      return startOfWeek(key, weekStart);
    case "End":
      return addDays(startOfWeek(key, weekStart), 6);
    case "PageUp":
      return addMonths(key, -1);
    case "PageDown":
      return addMonths(key, 1);
    default:
      return null;
  }
}

/**
 * El mes: seis semanas en una tabla (encabezado con los días y una celda por fecha). El día elegido es la única parada
 * del teclado de la grilla (flechas para moverse, como en un selector de fecha); los eventos de cada celda son botones
 * aparte. En el celular las celdas muestran puntitos y los eventos del día elegido van en una lista debajo.
 */
export function MonthGrid({
  days,
  month,
  weekStart,
  selected,
  today,
  byDay,
  onSelect,
  onNavigate,
  onOpen,
  onOpenDay,
  periodId,
}: {
  days: DayKey[];
  /** Un día cualquiera del mes que se está mirando (los de otros meses se ven apagados). */
  month: string;
  weekStart: WeekStart;
  selected: DayKey;
  today: DayKey | null;
  /** Null hasta que el navegador sabe su zona horaria: antes de eso la grilla se muestra sin eventos. */
  byDay: Map<DayKey, CalendarEvent[]> | null;
  onSelect: (day: DayKey) => void;
  /** Para las teclas que salen de la grilla (mes anterior o siguiente): la pantalla cambia de mes. */
  onNavigate: (day: DayKey) => void;
  onOpen: (event: CalendarEvent) => void;
  onOpenDay: (day: DayKey) => void;
  /** El título del período (el <h2> de la barra): da nombre a la tabla. */
  periodId: string;
}) {
  const t = useTranslations("Calendar");
  const locale = useLocale();
  const table = useRef<HTMLTableElement>(null);
  // Tras mover el foco con el teclado, se lo lleva al botón del día nuevo apenas se dibuja.
  const focusAfter = useRef<DayKey | null>(null);

  useEffect(() => {
    if (focusAfter.current !== selected) return;
    table.current?.querySelector<HTMLElement>(`[data-day="${selected}"]`)?.focus();
    focusAfter.current = null;
  }, [selected, days]);

  function onKeyDown(event: KeyboardEvent<HTMLTableSectionElement>) {
    const button = event.target as HTMLElement;
    const key = button.dataset.day;
    if (!key) return;
    const target = targetOf(key, event.key, weekStart);
    if (!target) return;
    event.preventDefault();
    focusAfter.current = target;
    if (days.includes(target)) onSelect(target);
    else onNavigate(target);
  }

  const weeks = Array.from({ length: 6 }, (_, i) => days.slice(i * 7, i * 7 + 7));
  const monthKey = month.slice(0, 7);

  return (
    <table ref={table} aria-labelledby={periodId} className="w-full table-fixed border-separate border-spacing-0 overflow-hidden rounded-2xl border border-border bg-card">
      <thead>
        <tr>
          {weeks[0].map((day) => (
            <th key={day} scope="col" abbr={formatDay(day, locale, { weekday: "long" })} className="border-b border-border px-1 py-2 text-xs font-medium text-muted-foreground capitalize">
              {formatDay(day, locale, { weekday: "short" })}
            </th>
          ))}
        </tr>
      </thead>
      <tbody onKeyDown={onKeyDown}>
        {weeks.map((week, row) => (
          <tr key={week[0]}>
            {week.map((day, column) => {
              const events = byDay?.get(day) ?? [];
              const visible = events.length > CHIPS_PER_DAY ? CHIPS_WITH_MORE : CHIPS_PER_DAY;
              const outside = !day.startsWith(monthKey);
              const isToday = day === today;
              const isSelected = day === selected;
              const label = `${formatDay(day, locale, { dateStyle: "full" })}${events.length > 0 ? `, ${t("eventCount", { count: events.length })}` : ""}`;
              return (
                <td
                  key={day}
                  onClick={() => onSelect(day)}
                  className={cn(
                    "h-14 border-border p-1 align-top sm:h-32",
                    column < 6 && "border-r",
                    row < 5 && "border-b",
                    outside && "bg-muted/50",
                    isSelected && "bg-action/40"
                  )}
                >
                  <div className="flex h-full flex-col items-center gap-1 overflow-hidden sm:items-stretch">
                    <button
                      type="button"
                      data-day={day}
                      tabIndex={isSelected ? 0 : -1}
                      aria-label={label}
                      aria-pressed={isSelected}
                      aria-current={isToday ? "date" : undefined}
                      onClick={(event) => {
                        event.stopPropagation();
                        onSelect(day);
                      }}
                      className={cn(
                        "flex size-8 shrink-0 items-center justify-center rounded-full text-sm tabular-nums hover:bg-muted sm:self-start",
                        outside && "text-muted-foreground",
                        isSelected && !isToday && "ring-2 ring-primary",
                        isToday && "bg-primary font-semibold text-primary-foreground hover:bg-primary-hover"
                      )}
                    >
                      {Number(day.slice(8))}
                    </button>
                    {/* Celular: un puntito del color de cada tipo (hasta tres). */}
                    <div aria-hidden="true" className="flex gap-0.5 sm:hidden">
                      {events.slice(0, 3).map((event) => (
                        <span key={event.id} className={cn("size-1.5 rounded-full", isPendingInvitation(event) ? "bg-card ring-1 ring-primary" : KIND_STYLES[event.kind].dot)} />
                      ))}
                    </div>
                    {/* Computadora: los eventos con su hora y título. */}
                    <ul className="hidden min-h-0 w-full flex-col gap-0.5 sm:flex">
                      {events.slice(0, visible).map((event) => (
                        <li key={event.id}>
                          <EventChip event={event} onOpen={onOpen} />
                        </li>
                      ))}
                      {events.length > visible && (
                        <li>
                          <button
                            type="button"
                            onClick={() => onOpenDay(day)}
                            className="h-6 w-full rounded-md px-1.5 text-left text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                          >
                            {t("more", { count: events.length - visible })}
                          </button>
                        </li>
                      )}
                    </ul>
                  </div>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
