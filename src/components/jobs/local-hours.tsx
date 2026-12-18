"use client";

import { useLocale, useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";
import { convertClock, formatHours } from "@/lib/jobs/schedule";
import { canonicalTimeZone, timeZoneLabel } from "@/lib/timezones";

const subscribe = () => () => {};
// La zona horaria de quien mira (la del dispositivo). En el servidor no se conoce: ahí se reserva el lugar y nada más.
const deviceZone = () => canonicalTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);

/**
 * El horario de la oferta en la hora de quien la mira: "En tu zona horaria, Montevideo (GMT-3): 08:00 – 17:00".
 * Si es la misma hora, lo dice. La zona de la oferta se validó en el servidor, pero este navegador puede no
 * conocerla: en ese caso no se muestra nada, nunca se rompe la página.
 */
export function LocalHours({ start, end, zone }: { start: string; end: string; zone: string }) {
  const t = useTranslations("Jobs.detail.schedule");
  const locale = useLocale();
  const mine = useSyncExternalStore(subscribe, deviceZone, () => null);

  const known = Boolean(canonicalTimeZone(zone));
  const text = (() => {
    if (!mine || !known) return null;
    try {
      const now = new Date();
      const from = convertClock(start, zone, mine, now);
      const to = convertClock(end, zone, mine, now);
      if (from.clock === start && to.clock === end && from.dayShift === 0) return t("sameZone");
      const day = from.dayShift < 0 ? ` ${t("dayBefore")}` : from.dayShift > 0 ? ` ${t("dayAfter")}` : "";
      return t("inYourZone", { zone: timeZoneLabel(mine, locale, now), hours: `${formatHours(from.clock, to.clock, locale)}${day}` });
    } catch {
      return null;
    }
  })();
  if (text) return <p className="min-h-5 text-sm text-muted-foreground">{text}</p>;

  // Antes de saber la zona de quien mira se reserva el lugar con una frase del mismo largo, invisible: en el celular
  // suele partirse en dos renglones y así nada salta cuando aparece la definitiva.
  let reserved = "";
  try {
    if (known) reserved = t("inYourZone", { zone: timeZoneLabel(zone, locale), hours: formatHours(start, end, locale) });
  } catch {
    // sin lugar reservado
  }
  return (
    <p aria-hidden="true" className="invisible min-h-5 text-sm">
      {reserved}
    </p>
  );
}
