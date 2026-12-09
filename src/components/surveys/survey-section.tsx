"use client";

import { ClipboardList } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { SurveyAudience } from "@/lib/surveys/questions";
import { SurveyDialog } from "./survey-dialog";

/**
 * El cuestionario en el perfil (o en la página de la empresa), mientras no se haya respondido: se
 * puede completar desde acá aunque se haya cerrado el aviso. Una vez enviado, la sección no se muestra.
 */
export function SurveySection({ audience }: { audience: SurveyAudience }) {
  const t = useTranslations("Surveys");
  const tq = useTranslations(`Surveys.${audience}`);
  const [open, setOpen] = useState(false);

  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-sm text-muted-foreground">{tq("sectionHint")}</p>
      <Button type="button" onClick={() => setOpen(true)}>
        <ClipboardList aria-hidden="true" />
        {t("start")}
      </Button>
      {open && <SurveyDialog audience={audience} onClose={() => setOpen(false)} />}
    </div>
  );
}
