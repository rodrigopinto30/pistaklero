"use client";

import { ClipboardList, Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { Answers, SurveyAudience } from "@/lib/surveys/questions";
import { SurveyDialog } from "./survey-dialog";

/**
 * El cuestionario en el perfil (o en la página de la empresa): siempre se puede completar o cambiar
 * desde acá, aunque se haya cerrado el aviso.
 */
export function SurveySection({ audience, answers }: { audience: SurveyAudience; answers: Answers | null }) {
  const t = useTranslations("Surveys");
  const tq = useTranslations(`Surveys.${audience}`);
  const [open, setOpen] = useState(false);

  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-sm text-muted-foreground">{answers ? t("answeredNote") : tq("sectionHint")}</p>
      <Button type="button" variant={answers ? "outline" : "default"} onClick={() => setOpen(true)}>
        {answers ? <Pencil aria-hidden="true" /> : <ClipboardList aria-hidden="true" />}
        {answers ? t("edit") : t("start")}
      </Button>
      {open && <SurveyDialog audience={audience} initial={answers ?? {}} answered={Boolean(answers)} onClose={() => setOpen(false)} />}
    </div>
  );
}
