import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { BackLink } from "@/components/back-link";
import { CalendarView } from "@/components/calendar/calendar-view";
import { PendingInvitations } from "@/components/calendar/pending-invitations";
import { Emoji } from "@/components/emoji";
import { requireProfilePage } from "@/lib/auth/guards";
import { fetchWindow, parseDayKey, utcTodayKey, viewFromParam, visibleRange, weekStartFor } from "@/lib/calendar/dates";
import { CALENDAR_ENABLED } from "@/lib/calendar/enabled";
import { EVENT_WITH_GUEST_COLUMNS, toEvent } from "@/lib/calendar/events";
import { toInvitedEvent } from "@/lib/calendar/invitations";
import { createClient } from "@/lib/supabase/server";
import type { AppLocale } from "@/i18n/routing";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Calendar");
  return { title: t("metaTitle"), robots: { index: false } };
}

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * El calendario personal. Con la vista y la fecha de la dirección, trae los eventos de ese período (con un día de
 * margen de cada lado, porque el servidor no sabe en qué zona horaria está la persona) y la pantalla los ubica.
 */
export default async function CalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // Se lee la dirección antes de nada: la página es de pedido (no se prearma), también cuando está oculta.
  const params = await searchParams;
  // Oculto hasta que se habilite: ni siquiera lleva al ingreso, como si la página no existiera.
  if (!CALENDAR_ENABLED) notFound();
  const locale = (await getLocale()) as AppLocale;
  // Sin sesión, el ingreso vuelve a esta misma vista y fecha (la de la invitación: «?vista=agenda»), no a la de siempre.
  const back = { vista: first(params.vista), fecha: first(params.fecha), nuevo: first(params.nuevo) };
  await requireProfilePage(locale, { pathname: "/calendar", query: Object.fromEntries(Object.entries(back).filter(([, value]) => value)) });
  const t = await getTranslations("Calendar");

  const view = viewFromParam(first(params.vista));
  const dateParam = parseDayKey(first(params.fecha));
  const anchor = dateParam ?? utcTodayKey();
  const weekStart = weekStartFor(locale);
  const bounds = fetchWindow(visibleRange(view, anchor, weekStart));

  const supabase = await createClient();
  // Mis eventos (con a quién invité), las reuniones a las que me invitaron en este período y todas mis invitaciones
  // pendientes (aunque caigan fuera del período que miro: hay que responderlas).
  const [own, invited, pending] = await Promise.all([
    supabase
      .from("calendar_events")
      .select(EVENT_WITH_GUEST_COLUMNS)
      .lt("starts_at", bounds.to)
      .gte("ends_at", bounds.from)
      // Ningún evento dura más de 31 días: así la base usa el índice por fecha de inicio.
      .gte("starts_at", new Date(Date.parse(bounds.from) - 32 * 86_400_000).toISOString())
      .order("starts_at")
      .limit(1000),
    supabase.rpc("my_invited_events", { p_from: bounds.from, p_to: bounds.to }),
    supabase.rpc("my_invited_events", { p_from: new Date().toISOString(), p_to: "2101-01-01T00:00:00Z", p_pending_only: true }),
  ]);
  const error = own.error ?? invited.error ?? pending.error;
  const events = [...(own.data ?? []).map(toEvent), ...(invited.data ?? []).map(toInvitedEvent)];

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 pt-3 pb-8">
      <BackLink fallback="/" leave="/calendar" />
      <h1 id="calendar-title" tabIndex={-1} className="text-3xl font-semibold tracking-tight">
        {t("title")} <Emoji symbol="📅" />
      </h1>
      {/* Si la consulta falla, un calendario vacío parecería que se perdieron los eventos: se avisa. */}
      {error && (
        <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {t("loadError")}
        </p>
      )}
      <PendingInvitations invitations={(pending.data ?? []).map(toInvitedEvent)} />
      <CalendarView events={events} view={view} anchor={anchor} hasDateParam={dateParam !== null} weekStart={weekStart} openNew={first(params.nuevo) === "1"} />
    </div>
  );
}
