"use client";

import { type ComponentProps, type ReactNode, useEffect, useRef, useState } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { usePathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { NAVIGATION_START } from "@/lib/navigation-events";
import { type SkeletonRequest, visibleSkeleton } from "@/lib/skeleton";

type Skeleton = ComponentProps<typeof PageSkeleton>;

/** Las secciones con tarjetas y la forma de su esqueleto (mismo ancho y disposición que la página). */
const SECTIONS = {
  "/": { heading: false, className: "py-6", layout: "jobs" },
  "/companies": {},
  "/posts": {},
  "/talent": {},
  "/saved": {},
  "/dashboard/jobs": { width: "max-w-5xl", layout: "list", count: 4 },
  "/my-applications": { width: "max-w-4xl", layout: "list", count: 4 },
  "/notifications": { width: "max-w-3xl", layout: "list", count: 5 },
  "/calendar": { width: "max-w-6xl", layout: "list", count: 3 },
} satisfies Record<string, Skeleton>;
type Section = keyof typeof SECTIONS;

// "/es/empresas" → "/companies", "/en/companies" → "/companies"…
const BY_URL = new Map<string, Section>();
for (const section of Object.keys(SECTIONS) as Section[]) {
  const localized = routing.pathnames[section];
  for (const locale of routing.locales) {
    const path = typeof localized === "string" ? localized : localized[locale];
    BY_URL.set(path === "/" ? `/${locale}` : `/${locale}${path}`, section);
  }
}

/** Después de esto, si la página no llegó, se vuelve a mostrar lo que había (algo falló o se canceló). */
const GIVE_UP_MS = 20_000;

/**
 * Al entrar a una sección con tarjetas (Empleos, Empresas, Mis ofertas…), mientras llega la página se ve
 * su esqueleto en vez de la página anterior.
 * - Solo en el navegador: el HTML que manda el servidor no cambia (funciona igual sin JavaScript).
 * - Aparece a los 150 ms: si la página llega antes, no hay parpadeo.
 * - Se va cuando la página nueva ya está (cambia la ruta), o si la navegación no termina nunca.
 * - Solo vale mientras la página siga siendo aquella de la que se salió (`from`): si la nueva llega justo cuando vence
 *   el temporizador (una página que tarda unos 150 ms), el temporizador atrasado ya no puede dejar el esqueleto colgado.
 */
export function SectionSkeleton({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [loading, setLoading] = useState<SkeletonRequest<Section>>(null);
  const [shownFor, setShownFor] = useState(pathname);
  const timers = useRef<number[]>([]);
  const current = useRef(pathname);

  // Llegó la página nueva: se muestra.
  if (shownFor !== pathname) {
    setShownFor(pathname);
    setLoading(null);
  }

  useEffect(() => {
    const clear = () => {
      timers.current.forEach((timer) => window.clearTimeout(timer));
      timers.current = [];
    };
    const onStart = (event: Event) => {
      clear();
      const url = new URL((event as CustomEvent<string>).detail, window.location.href);
      const section = url.origin === window.location.origin ? BY_URL.get(url.pathname.replace(/\/$/, "") || "/") : undefined;
      // Solo al entrar a otra sección: los filtros o "Ver más" dejan lo que hay hasta que llega lo nuevo.
      if (!section || url.pathname === window.location.pathname) return setLoading(null);
      const from = current.current;
      timers.current = [
        // Si para entonces la página nueva ya llegó, no se muestra (ver `showing` más abajo).
        window.setTimeout(() => setLoading({ section, from }), 150),
        window.setTimeout(() => setLoading(null), GIVE_UP_MS),
      ];
    };
    window.addEventListener(NAVIGATION_START, onStart);
    return () => {
      window.removeEventListener(NAVIGATION_START, onStart);
      clear();
    };
  }, []);

  // Si la página llega antes de los 150 ms, el esqueleto no se llega a mostrar.
  useEffect(() => {
    current.current = pathname;
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current = [];
  }, [pathname]);

  const showing = visibleSkeleton(loading, pathname);
  return (
    <>
      {showing && <PageSkeleton {...SECTIONS[showing]} />}
      {/* Lo anterior queda montado pero oculto: si la navegación se cancela, vuelve tal cual. */}
      <div className={showing ? "hidden" : "contents"}>{children}</div>
    </>
  );
}
