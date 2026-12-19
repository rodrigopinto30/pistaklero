"use client";

import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";
import {
  AGENDA_DAYS,
  addDays,
  type CalendarView as ViewName,
  type DayKey,
  localDayKey,
  monthGrid,
  periodTitle,
  shiftAnchor,
  VIEW_PARAM,
  VIEWS,
  visibleRange,
  type WeekStart,
  weekDays,
} from "@/lib/calendar/dates";
import { type CalendarEvent, groupByDay } from "@/lib/calendar/events";
import { cn } from "@/lib/utils";
import { type DialogState, EventDialog } from "./event-dialog";
import { AgendaList, DayEvents } from "./event-list";
import { MonthGrid } from "./month-grid";
import { TimeGrid } from "./time-grid";

const noSubscription = () => () => {};

/** La semana de siete columnas no entra en un celular: por debajo de este ancho (el de Tailwind "sm") se muestra el día. */
const NARROW = "(max-width: 639px)";
const subscribeNarrow = (notify: () => void) => {
  const query = window.matchMedia(NARROW);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
};
const PERIOD_ID = "calendar-period";

/**
 * El calendario completo: barra de herramientas (hoy, anterior, siguiente, título, vistas y "Crear") y la vista elegida.
 * La vista y la fecha viven en la dirección (?vista=mes&fecha=2026-12-19): el servidor trae los eventos de ese período
 * y esta pantalla los ubica con la zona horaria del navegador (que el servidor no conoce). Elegir un día dentro del mes
 * no pide nada al servidor.
 */
export function CalendarView({
  events,
  view: requestedView,
  anchor,
  hasDateParam,
  weekStart,
  openNew,
}: {
  events: CalendarEvent[];
  view: ViewName;
  anchor: DayKey;
  /** La dirección traía la fecha (si no, el servidor usó el "hoy" de su reloj, que puede no ser el de la persona). */
  hasDateParam: boolean;
  weekStart: WeekStart;
  /** Viene del panel rápido del encabezado ("Crear evento"): abre el formulario al llegar. */
  openNew: boolean;
}) {
  const t = useTranslations("Calendar");
  const locale = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Hasta que carga en el navegador no se sabe la zona horaria: la grilla se ve, sin eventos, y recién ahí se ubican.
  const mounted = useSyncExternalStore(noSubscription, () => true, () => false);
  const narrow = useSyncExternalStore(subscribeNarrow, () => window.matchMedia(NARROW).matches, () => false);
  const view: ViewName = narrow && requestedView === "week" ? "day" : requestedView;
  const today = mounted ? localDayKey(new Date()) : null;
  const byDay = useMemo(() => (mounted ? groupByDay(events) : null), [events, mounted]);

  const [selected, setSelected] = useState(anchor);
  const [seenAnchor, setSeenAnchor] = useState(anchor);
  if (anchor !== seenAnchor) {
    setSeenAnchor(anchor);
    setSelected(anchor);
  }
  const [dialog, setDialog] = useState<DialogState | null>(null);
  // "Crear evento" del panel rápido abre el formulario apenas se sabe el "hoy" de la persona (sin guardar nada en un efecto).
  const [wantsNew, setWantsNew] = useState(openNew);
  const shown: DialogState | null = dialog ?? (wantsNew && mounted ? { mode: "form", day: !hasDateParam && today ? today : anchor } : null);
  const closeDialog = () => {
    setDialog(null);
    setWantsNew(false);
  };

  function go(nextView: ViewName, day: DayKey, replace = false) {
    startTransition(() => {
      const href = { pathname: "/calendar", query: { vista: VIEW_PARAM[nextView], fecha: day } } as const;
      if (replace) router.replace(href);
      else router.push(href);
    });
  }

  // Al llegar: si la dirección no traía fecha, se usa el "hoy" de la persona; y si venía "Crear evento", se abre el formulario.
  const arrived = useRef(false);
  useEffect(() => {
    if (!mounted || arrived.current) return;
    arrived.current = true;
    const day = !hasDateParam && today ? today : anchor;
    // Con la fecha corregida y sin "?nuevo=1" en la dirección (el formulario ya está abierto).
    if (openNew || day !== anchor) go(view, day, true);
    // Solo la primera vez que carga.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted]);

  const range = visibleRange(view, anchor, weekStart);
  const days = view === "month" ? monthGrid(anchor, weekStart) : view === "week" ? weekDays(anchor, weekStart) : view === "day" ? [anchor] : Array.from({ length: AGENDA_DAYS }, (_, i) => addDays(anchor, i));

  function goToday() {
    if (!today) return;
    if (view !== "agenda" && today >= range.from && today < range.to) setSelected(today);
    else go(view, today);
  }

  const newEvent = (day: DayKey = selected, minutes?: number) => setDialog({ mode: "form", day, minutes });
  const openEvent = (event: CalendarEvent) => setDialog({ mode: "detail", event });
  const done = () => {
    closeDialog();
    router.refresh();
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-3">
        <div className="order-1 flex items-center gap-1">
          <Button type="button" variant="outline" onClick={goToday} disabled={!today}>
            {t("today")}
          </Button>
          <Button type="button" variant="ghost" size="icon" aria-label={t(`previous.${view}`)} onClick={() => go(view, shiftAnchor(view, anchor, -1))}>
            <ChevronLeft aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" size="icon" aria-label={t(`next.${view}`)} onClick={() => go(view, shiftAnchor(view, anchor, 1))}>
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
        <h2 id={PERIOD_ID} aria-live="polite" className="order-3 w-full min-w-0 text-lg font-semibold first-letter:uppercase sm:text-xl lg:order-2 lg:w-auto lg:flex-1">
          {periodTitle(view, anchor, locale, weekStart, t("since"))}
        </h2>
        <Button type="button" className="order-2 ml-auto lg:order-3 lg:ml-0" onClick={() => newEvent()}>
          <Plus aria-hidden="true" />
          {t("create")}
        </Button>
        <div role="group" aria-label={t("viewLabel")} className="order-4 grid w-full grid-cols-3 gap-1 rounded-full bg-muted p-1 sm:grid-cols-4 lg:inline-grid lg:w-auto">
          {VIEWS.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={name === view}
              onClick={() => go(name, selected)}
              className={cn(
                "h-9 rounded-full px-4 text-sm font-medium transition-colors",
                name === view ? "bg-card text-foreground shadow-soft" : "text-muted-foreground hover:text-foreground",
                // La semana de siete columnas no entra bien en el celular: ahí quedan mes, día y agenda.
                name === "week" && "max-sm:hidden"
              )}
            >
              {t(`views.${name}`)}
            </button>
          ))}
        </div>
      </div>

      <div aria-busy={pending} className={cn("transition-opacity", pending && "opacity-60")}>
        {view === "month" && (
          <div className="flex flex-col gap-6">
            <MonthGrid
              days={days}
              month={anchor}
              weekStart={weekStart}
              selected={selected}
              today={today}
              byDay={byDay}
              onSelect={setSelected}
              onNavigate={(day) => go("month", day)}
              onOpen={openEvent}
              onOpenDay={(day) => go("day", day)}
              periodId={PERIOD_ID}
            />
            {/* En el celular las celdas son chicas: los eventos del día elegido se leen acá. */}
            <div className="sm:hidden">
              <DayEvents day={selected} events={byDay?.get(selected)} loading={byDay === null} onOpen={openEvent} onCreate={() => newEvent()} />
            </div>
          </div>
        )}
        {(view === "week" || view === "day") && <TimeGrid days={days} today={today} byDay={byDay} onOpen={openEvent} onCreateAt={newEvent} onOpenDay={(day) => go("day", day)} />}
        {view === "agenda" && <AgendaList days={days} byDay={byDay} today={today} onOpen={openEvent} onCreate={() => newEvent(anchor)} />}
      </div>

      <EventDialog
        state={shown}
        onClose={closeDialog}
        onEdit={(event) => setDialog({ mode: "form", event, day: selected })}
        onDone={done}
      />
    </div>
  );
}
