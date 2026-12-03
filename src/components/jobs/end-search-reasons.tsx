"use client";

import { useTranslations } from "next-intl";

/** "¿Cómo terminó la búsqueda?": cubrimos el puesto o la cancelamos (obligatorio). Va dentro del formulario. */
export function EndSearchReasons() {
  const t = useTranslations("Jobs.endSearch");
  return (
    <fieldset className="mt-4 flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">{t("reasonLegend")}</legend>
      {(["filled", "cancelled"] as const).map((reason) => (
        <label key={reason} className="flex min-h-10 items-center gap-2.5 rounded-lg px-1 text-sm">
          <input type="radio" name="reason" value={reason} required className="size-4 shrink-0 accent-primary" />
          {t(`reasons.${reason}`)}
        </label>
      ))}
    </fieldset>
  );
}
