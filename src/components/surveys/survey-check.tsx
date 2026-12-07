"use client";

import { useEffect } from "react";
import { SURVEY_CHECK_EVENT } from "./survey-prompt";

/** Avisa que el alta ya está terminada (el perfil armado): el cuestionario vuelve a preguntar si se abre. */
export function SurveyCheck() {
  useEffect(() => {
    window.dispatchEvent(new Event(SURVEY_CHECK_EVENT));
  }, []);
  return null;
}
