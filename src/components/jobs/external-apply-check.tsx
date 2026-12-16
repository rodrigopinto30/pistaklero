"use client";

import { useTranslations } from "next-intl";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useAccountId } from "@/components/account/account-context";
import { notify } from "@/components/toaster";
import { buttonVariants } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";
import { recordExternalApplication } from "@/lib/applications/actions";
import {
  confirmExternal,
  type ConfirmedExternal,
  type PendingExternal,
  readConfirmedExternal,
  readPendingExternal,
  writeConfirmedExternal,
  writePendingExternal,
} from "@/lib/applications/external";

/**
 * Al volver de postularse en otro sitio, pregunta "¿Te postulaste?" (como LinkedIn). Con "Sí",
 * la postulación queda en Mis postulaciones. Se pregunta una sola vez por oferta.
 * Sin sesión también pregunta: con "Sí" lleva a ingresar, y al entrar como candidata se anota sola.
 */
export function ExternalApplyCheck({ candidate }: { candidate: boolean }) {
  const t = useTranslations("ExternalApply");
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState<PendingExternal | null>(null);
  const userId = useAccountId();

  // Lo que confirmó sin sesión: se anota sin volver a preguntar, diciendo cuál.
  const recordConfirmed = useEffectEvent(async (item: ConfirmedExternal) => {
    try {
      const result = await recordExternalApplication(item.jobId);
      notify(t(result.ok ? "recordedNamed" : "errorNamed", { title: item.title }), result.ok ? "success" : "error");
    } catch {
      // Sin conexión (o publicando justo): se intenta de nuevo la próxima vez.
      confirmExternal(item);
    }
  });

  useEffect(() => {
    // Con cuenta pero todavía sin ser candidata (el alta sin terminar): se pregunta después.
    if (userId && !candidate) return;
    let timer: number | undefined;
    const ask = (returning: boolean) => {
      window.clearTimeout(timer);
      if (document.visibilityState !== "visible") return;
      const confirmed = candidate ? readConfirmedExternal() : [];
      if (confirmed.length > 0) {
        // Se olvidan antes de guardar: volver a la pestaña mientras tanto no las manda dos veces.
        writeConfirmedExternal([]);
        confirmed.forEach((item) => void recordConfirmed(item));
      }
      const saved = readPendingExternal(userId);
      if (!saved) return;
      // Unos segundos de margen: recién hecho el clic todavía no tuvo tiempo de postularse. Si ya se fue
      // y volvió enseguida, se pregunta un momento después.
      const wait = saved.at + 3000 - Date.now();
      if (wait > 0) {
        if (returning) timer = window.setTimeout(() => ask(true), wait);
        return;
      }
      setPending(saved);
      if (!dialog.current?.open) dialog.current?.showModal();
    };
    const onReturn = () => ask(true);
    // También al cargar: puede volver abriendo el sitio de nuevo (o el celular recargar la pestaña).
    ask(false);
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    window.addEventListener("pageshow", onReturn);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
      window.removeEventListener("pageshow", onReturn);
    };
  }, [userId, candidate]);

  const answer = async (applied: boolean) => {
    const current = pending;
    dialog.current?.close();
    writePendingExternal(null);
    if (!current || !applied) return;
    if (!candidate) {
      // Sin cuenta todavía no hay dónde anotarla: queda confirmada hasta que entre.
      confirmExternal({ jobId: current.jobId, title: current.title, at: Date.now() });
      return router.push({ pathname: "/sign-in", query: { next: `${window.location.pathname}${window.location.search}` } });
    }
    const result = await recordExternalApplication(current.jobId);
    notify(result.ok ? t("recorded") : t("error"), result.ok ? "success" : "error");
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby="external-apply-title"
      aria-describedby="external-apply-body"
      // Esc es un "ahora no": tampoco se vuelve a preguntar.
      onCancel={() => writePendingExternal(null)}
      className="m-auto w-[min(26rem,calc(100%-2rem))] rounded-2xl bg-card p-6 text-foreground shadow-soft-lg backdrop:bg-black/50"
    >
      <h2 id="external-apply-title" className="text-lg font-semibold">
        {t("title")}
      </h2>
      {pending && <p id="external-apply-body" className="mt-2 text-sm text-muted-foreground">{t(candidate ? "body" : "guestBody", { title: pending.title, company: pending.company })}</p>}
      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" autoFocus onClick={() => answer(false)} className={buttonVariants({ variant: "ghost" })}>
          {t("no")}
        </button>
        <button type="button" onClick={() => answer(true)} className={buttonVariants()}>
          {t("yes")}
        </button>
      </div>
    </dialog>
  );
}
