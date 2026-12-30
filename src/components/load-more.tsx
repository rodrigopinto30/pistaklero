"use client";

import { useTranslations } from "next-intl";
import { useLinkStatus } from "next/link";
import { type ComponentProps, type ReactNode, useEffect, useRef, useState } from "react";
import { Link } from "@/i18n/navigation";

/** Las listas de resultados que crecen con «Ver más» llevan `data-results` (ver `MasonryBatches`). */
const ITEMS = "[data-results] > li";
const GIVE_UP_MS = 15_000;

/** Dentro del enlace: mientras llega lo nuevo dice «Cargando…» sin cambiar el ancho del botón. */
function Label({ children }: { children: ReactNode }) {
  const t = useTranslations("LoadMore");
  const { pending } = useLinkStatus();
  return (
    <span className="inline-grid *:col-start-1 *:row-start-1">
      <span className={pending ? "invisible" : undefined}>{children}</span>
      <span className={pending ? undefined : "invisible"}>{t("loading")}</span>
    </span>
  );
}

/**
 * El botón «Ver más» de un listado que crece. Sin mover la pantalla (`scroll={false}`), quien no ve la lista
 * necesita que algo avise y lleve el foco a lo nuevo:
 * - mientras llega lo nuevo, el botón dice «Cargando…» (en la misma ruta no hay esqueleto);
 * - cuando llega, el foco pasa al primer elemento nuevo, sin desplazar la pantalla: Tab sigue desde ahí y no
 *   hay que volver hacia atrás desde el pie de página;
 * - un aviso con la cantidad agregada (lo lee el lector de pantalla). Sigue montado aunque ya no haya más.
 * Next conserva este componente al pedir más, así que su estado dura toda la secuencia.
 */
export function LoadMore({ href, hasMore = true, className, children }: { href: ComponentProps<typeof Link>["href"]; hasMore?: boolean; className?: string; children: ReactNode }) {
  const t = useTranslations("LoadMore");
  const [message, setMessage] = useState("");
  const stopWatching = useRef<(() => void) | null>(null);
  useEffect(() => () => stopWatching.current?.(), []);

  function watchNewResults() {
    stopWatching.current?.();
    setMessage("");
    const before = document.querySelectorAll(ITEMS).length;
    const stop = () => {
      observer.disconnect();
      window.clearTimeout(timer);
      stopWatching.current = null;
    };
    const observer = new MutationObserver(() => {
      const items = document.querySelectorAll<HTMLElement>(ITEMS);
      if (items.length <= before) return;
      stop();
      const first = items[before]!;
      let target = first.querySelector<HTMLElement>("a[href]");
      if (!target) {
        first.tabIndex = -1;
        target = first;
      }
      target.focus({ preventScroll: true });
      setMessage(t("added", { count: items.length - before }));
    });
    const timer = window.setTimeout(stop, GIVE_UP_MS);
    observer.observe(document.querySelector("main") ?? document.body, { childList: true, subtree: true });
    stopWatching.current = stop;
  }

  return (
    <>
      {hasMore && (
        <Link href={href} scroll={false} onClick={watchNewResults} className={className}>
          <Label>{children}</Label>
        </Link>
      )}
      {/* `aria-live` y no `role="status"`: en estas pantallas ya hay un `status` (el total) y no se confunden. */}
      <p aria-live="polite" className="sr-only">
        {message}
      </p>
    </>
  );
}
