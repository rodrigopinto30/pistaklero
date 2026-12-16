"use client";

import { CircleCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useTransition } from "react";
import { useAccountId } from "@/components/account/account-context";
import { notify } from "@/components/toaster";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { recordExternalApplication } from "@/lib/applications/actions";
import { readPendingExternal, writePendingExternal } from "@/lib/applications/external";

/**
 * En una oferta que se postula en otro sitio: "Ya me postulé", para anotarla a mano (por si no llegó la
 * pregunta o se contestó "Todavía no"), o "Te postulaste" si ya está anotada.
 */
export function ExternalApplied({ jobId, applied }: { jobId: string; applied: boolean }) {
  const t = useTranslations("ExternalApply");
  const tActions = useTranslations("Jobs.actions");
  const [pending, startTransition] = useTransition();
  const userId = useAccountId();
  const link = useRef<HTMLAnchorElement>(null);
  const marked = useRef(false);

  // El botón desaparece al anotarla: el foco pasa al enlace que lo reemplaza.
  useEffect(() => {
    if (applied && marked.current) link.current?.focus();
  }, [applied]);

  if (applied) {
    return (
      <p className="flex flex-wrap items-center gap-1.5 text-sm">
        <CircleCheck aria-hidden="true" className="size-4 text-info" />
        {tActions("applied")}.
        <Link ref={link} href="/my-applications" className="font-medium text-violet underline underline-offset-4">
          {tActions("track")}
        </Link>
      </p>
    );
  }
  const mark = () =>
    startTransition(async () => {
      marked.current = true;
      const result = await recordExternalApplication(jobId);
      // Solo se olvida la pregunta si era de esta oferta.
      if (result.ok && userId && readPendingExternal(userId)?.jobId === jobId) writePendingExternal(null);
      notify(result.ok ? t("recorded") : t("error"), result.ok ? "success" : "error");
    });
  return (
    <Button type="button" variant="outline" onClick={mark} disabled={pending} className="w-full">
      {t("mark")}
    </Button>
  );
}
