"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";
import { FeedbackFields, type FeedbackJob } from "@/components/applications/feedback-fields";

type Loaded = { job: FeedbackJob; open: number };

/**
 * "¿Cómo terminó la búsqueda?": cubrimos el puesto o la cancelamos (obligatorio). Va dentro del formulario.
 * Si había gente en proceso, suma la devolución: con el puesto cubierto, qué se priorizó y el mensaje
 * armado con eso; con la búsqueda cancelada, solo el mensaje. Los datos de la oferta se piden al abrir.
 */
export function EndSearchReasons({ jobId }: { jobId: string }) {
  const t = useTranslations("Jobs.endSearch");
  const [reason, setReason] = useState<"filled" | "cancelled" | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const id = useId();

  useEffect(() => {
    let active = true;
    fetch(`/api/jobs/${jobId}/feedback`)
      .then((response) => (response.ok ? (response.json() as Promise<Loaded>) : null))
      .then((data) => {
        if (active) setLoaded(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [jobId]);

  return (
    <div className="mt-4 flex flex-col gap-5">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">{t("reasonLegend")}</legend>
        {(["filled", "cancelled"] as const).map((option) => (
          <label key={option} className="flex min-h-10 items-center gap-2.5 rounded-lg px-1 text-sm">
            <input
              type="radio"
              name="reason"
              value={option}
              required
              checked={reason === option}
              onChange={() => setReason(option)}
              className="size-4 shrink-0 accent-primary"
            />
            {t(`reasons.${option}`)}
          </label>
        ))}
      </fieldset>
      {reason && loaded && loaded.open > 0 && (
        <div className="flex flex-col gap-3 border-t border-border pt-4">
          <p className="text-sm text-muted-foreground">{t("open", { count: loaded.open })}</p>
          {/* Una clave por motivo: al cambiar de opción, el mensaje vuelve a armarse desde cero. */}
          <FeedbackFields key={reason} idPrefix={`${id}-${reason}`} mode={reason} job={loaded.job} />
        </div>
      )}
    </div>
  );
}
