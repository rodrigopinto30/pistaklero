"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "@/i18n/navigation";
import type { SurveyAudience } from "@/lib/surveys/questions";
import { isSurveyOpen, SurveyDialog } from "./survey-dialog";

/** El parámetro con el que la notificación abre el cuestionario (?cuestionario=1). */
export const SURVEY_PARAM = "cuestionario";

/** Lo dispara el perfil ya armado: al terminar el alta, la dirección no cambia y hay que volver a preguntar. */
export const SURVEY_CHECK_EVENT = "pistaklero:survey-check";

type Status = "show" | "wait" | "done" | "off";

/**
 * Abre solo el cuestionario cuando corresponde: al terminar el alta, 2 días después de "Más tarde", o
 * al llegar desde la notificación (?cuestionario), aunque lo haya cerrado antes (si todavía no respondió).
 * Pregunta al servidor al cargar y, mientras el alta no esté terminada, otra vez en cada navegación
 * (y cuando el perfil avisa que ya está armado). Con una respuesta definitiva no vuelve a preguntar
 * hasta la próxima visita. Vive en el layout: sigue abierto aunque la página se vuelva a armar.
 */
export function SurveyPrompt({ audience }: { audience: SurveyAudience }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [checks, setChecks] = useState(0);
  const settled = useRef(false);

  useEffect(() => {
    const recheck = () => setChecks((n) => n + 1);
    window.addEventListener(SURVEY_CHECK_EVENT, recheck);
    return () => window.removeEventListener(SURVEY_CHECK_EVENT, recheck);
  }, []);

  useEffect(() => {
    if (open) return;
    const url = new URL(window.location.href);
    const requested = url.searchParams.has(SURVEY_PARAM);
    if (settled.current && !requested) return;
    let alive = true;
    void (async () => {
      try {
        const response = await fetch("/api/me/survey", { cache: "no-store" });
        const { status } = (await response.json()) as { status: Status };
        if (!alive) return;
        if (requested) {
          // Que recargar la página no lo vuelva a abrir.
          url.searchParams.delete(SURVEY_PARAM);
          window.history.replaceState(window.history.state, "", url);
        }
        if (status !== "wait") settled.current = true;
        if ((status === "show" || (requested && status !== "done")) && !isSurveyOpen()) setOpen(true);
      } catch {
        // Sin conexión: se vuelve a intentar al navegar.
      }
    })();
    return () => {
      alive = false;
    };
  }, [pathname, open, checks]);

  if (!open) return null;
  return <SurveyDialog audience={audience} initial={{}} answered={false} onClose={() => setOpen(false)} />;
}
