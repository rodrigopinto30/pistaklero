"use client";

import { useTranslations } from "next-intl";
import { useLinkStatus } from "next/link";
import { type ComponentProps, type MouseEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { Link } from "@/i18n/navigation";

/** Las listas de resultados que crecen con «Ver más» llevan `data-results` (ver `MasonryBatches`). */
const RESULTS = "[data-results]";
const ITEMS = `${RESULTS} > li`;
const GIVE_UP_MS = 15_000;
/** El aviso dura lo justo: no queda un «Se agregaron 24 resultados» suelto en el texto de la página. */
const MESSAGE_MS = 8_000;


/** Dentro del enlace: mientras llega lo nuevo dice «Cargando…» sin cambiar el ancho del botón. */
function Label({ children }: { children: ReactNode }) {
  const t = useTranslations("LoadMore");
  const { pending } = useLinkStatus();
  return (
    <span className="inline-grid justify-items-center *:col-start-1 *:row-start-1">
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
 *   hay que volver hacia atrás desde el pie de página. Si en la espera la persona ya fue a otra cosa (escribió en
 *   un campo, abrió un menú), no se le saca el foco;
 * - un aviso con la cantidad agregada (lo lee el lector de pantalla), que se borra solo. Sigue montado aunque ya
 *   no haya más.
 * Solo mira el contenedor del propio botón, que tiene que ser el mismo de la lista (hermanos): con `cacheComponents`
 * Next deja las pantallas ya visitadas ocultas en el documento y no deben contar ni recibir el foco. Next conserva este componente al pedir más, así que su estado dura toda
 * la secuencia.
 */
export function LoadMore({ href, hasMore = true, className, children }: { href: ComponentProps<typeof Link>["href"]; hasMore?: boolean; className?: string; children: ReactNode }) {
  const t = useTranslations("LoadMore");
  const [message, setMessage] = useState("");
  const stopWatching = useRef<(() => void) | null>(null);
  const clearMessage = useRef<number | undefined>(undefined);
  useEffect(
    () => () => {
      stopWatching.current?.();
      window.clearTimeout(clearMessage.current);
      // Con la pantalla oculta (Next la conserva) el aviso no tiene que quedar para cuando se vuelva.
      setMessage("");
    },
    [],
  );

  function watchNewResults(event: MouseEvent<HTMLAnchorElement>) {
    // Ctrl, Cmd, Mayús o botón del medio abren otra pestaña o ventana: acá no cambia nada.
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
    stopWatching.current?.();
    window.clearTimeout(clearMessage.current);
    setMessage("");
    const link = event.currentTarget;
    const page = link.parentElement;
    if (!page?.querySelector(RESULTS)) return;
    const before = page.querySelectorAll(ITEMS).length;
    const origin = window.location.search;
    const search = new URL(link.href).search;
    const stop = () => {
      observer.disconnect();
      window.clearTimeout(timer);
      stopWatching.current = null;
    };
    const observer = new MutationObserver(() => {
      // Hasta que llega lo pedido la dirección sigue siendo la de origen (y cualquier otro cambio de la pantalla, como
      // borrar el aviso anterior, también dispara esto): solo se abandona si pasó a otra distinta (filtro, Atrás).
      const now = window.location.search;
      if (now !== search) return now === origin ? undefined : stop();
      const items = page.querySelectorAll<HTMLElement>(ITEMS);
      if (items.length <= before) return;
      stop();
      const active = document.activeElement;
      // El foco se mueve solo si estaba en este botón (o en ningún lado: ya se desmontó).
      if (!active || active === document.body || active === link || !document.contains(active)) {
        const first = items[before]!;
        let target = first.querySelector<HTMLElement>("a[href]");
        if (!target) {
          first.tabIndex = -1;
          target = first;
        }
        target.focus({ preventScroll: true });
      }
      setMessage(t("added", { count: items.length - before }));
      clearMessage.current = window.setTimeout(() => setMessage(""), MESSAGE_MS);
    });
    const timer = window.setTimeout(stop, GIVE_UP_MS);
    observer.observe(page, { childList: true, subtree: true });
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
