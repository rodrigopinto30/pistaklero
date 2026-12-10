"use client";

import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from "react";
import { Skeleton } from "@/components/page-skeleton";
import { NAVIGATION_START } from "@/lib/navigation-events";

/** La pestaña a la que se está yendo (su URL), mientras llega del servidor. */
const PendingTab = createContext<string | null>(null);

export function usePendingTab() {
  return useContext(PendingTab);
}

/** Después de esto, si la página no llegó, se vuelve a mostrar lo que había (algo falló o se canceló). */
const GIVE_UP_MS = 20_000;

/**
 * Al cambiar de pestaña dentro de una oferta (Resumen · Postulantes · Editar), mientras llega la nueva:
 * - la pestaña elegida se marca enseguida (JobTabs lee usePendingTab);
 * - a los 150 ms, si todavía no llegó, el contenido de abajo pasa a un esqueleto (JobTabContent).
 * El encabezado no cambia. Como los esqueletos de las secciones, es solo en el navegador: el HTML del
 * servidor es el mismo y sin JavaScript todo funciona igual.
 */
export function JobTabLoading({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [pending, setPending] = useState<string | null>(null);
  const [shownFor, setShownFor] = useState(pathname);
  const giveUp = useRef<number | undefined>(undefined);

  // Llegó la pestaña nueva (o se fue a otra parte): listo.
  if (shownFor !== pathname) {
    setShownFor(pathname);
    setPending(null);
  }

  useEffect(() => {
    const onStart = (event: Event) => {
      window.clearTimeout(giveUp.current);
      const url = new URL((event as CustomEvent<string>).detail, window.location.href);
      // Solo entre pestañas de esta misma oferta: /…/ofertas/<id>, /…/<id>/postulantes, /…/<id>/editar.
      const base = window.location.pathname.replace(/\/(postulantes|applicants|editar|edit)\/?$/, "");
      const sibling = url.origin === window.location.origin && (url.pathname === base || url.pathname.startsWith(`${base}/`));
      if (!sibling || url.pathname === window.location.pathname) return setPending(null);
      // Next avisa dentro de su transición: un cambio de estado ahí recién se vería al terminar la
      // navegación. Fuera de ella (setTimeout) se ve enseguida; si para entonces ya llegó, nada.
      const from = window.location.pathname;
      window.setTimeout(() => window.location.pathname === from && setPending(url.pathname), 0);
      giveUp.current = window.setTimeout(() => setPending(null), GIVE_UP_MS);
    };
    window.addEventListener(NAVIGATION_START, onStart);
    return () => {
      window.removeEventListener(NAVIGATION_START, onStart);
      window.clearTimeout(giveUp.current);
    };
  }, []);

  return <PendingTab.Provider value={pending}>{children}</PendingTab.Provider>;
}

/** El contenido de la pestaña: mientras llega otra, un esqueleto (a partir de los 150 ms, para no parpadear). */
export function JobTabContent({ children }: { children: ReactNode }) {
  const pending = usePendingTab();
  const [late, setLate] = useState(false);
  const t = useTranslations("Layout");

  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => setLate(true), 150);
    return () => {
      window.clearTimeout(timer);
      setLate(false);
    };
  }, [pending]);

  const loading = Boolean(pending) && late;
  return (
    <>
      {/* Siempre montado y vacío: así el lector de pantalla anuncia "Cargando…" cuando aparece. */}
      <div role="status" className="sr-only">
        {loading ? t("loading") : ""}
      </div>
      {loading && (
        <div className="flex flex-col gap-6">
          <div aria-hidden="true" className="flex flex-col gap-4">
            <Skeleton className="h-5 w-40" />
            <div className="grid gap-4 md:grid-cols-2">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex flex-col gap-3 rounded-2xl bg-card p-5 shadow-soft">
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-3.5 w-full" />
                  <Skeleton className="h-3.5 w-3/4" />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
      {/* Lo anterior queda montado pero oculto: si la navegación se cancela, vuelve tal cual. */}
      <div className={loading ? "hidden" : "contents"}>{children}</div>
    </>
  );
}
