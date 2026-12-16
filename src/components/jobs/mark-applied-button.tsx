"use client";

import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { notify } from "@/components/toaster";
import { Button } from "@/components/ui/button";
import { recordExternalApplication } from "@/lib/applications/actions";
import { writePendingExternal } from "@/lib/applications/external";

/**
 * "Ya me postulé", para anotar a mano una postulación hecha en otro sitio: por si no llegó la pregunta
 * (otro dispositivo, "abrir en otra pestaña" desde el menú) o se contestó "Todavía no".
 */
export function MarkAppliedButton({ jobId }: { jobId: string }) {
  const t = useTranslations("ExternalApply");
  const [pending, startTransition] = useTransition();
  const mark = () =>
    startTransition(async () => {
      const result = await recordExternalApplication(jobId);
      if (result.ok) writePendingExternal(null);
      notify(result.ok ? t("recorded") : t("error"), result.ok ? "success" : "error");
    });
  return (
    <Button type="button" variant="ghost" onClick={mark} disabled={pending} className="self-start">
      {t("mark")}
    </Button>
  );
}
