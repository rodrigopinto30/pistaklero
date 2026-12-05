"use client";

import { useEffect, useRef } from "react";

/**
 * Publica la altura del encabezado fijo en --header-height: el scroll (Tab, anclas, foco tras un error)
 * deja lo enfocado debajo del encabezado y no tapado por él (WCAG 2.4.11). La altura cambia con el ancho
 * de la pantalla y con avisos como el de cuenta suspendida, por eso se mide en vez de fijarla.
 */
export function HeaderHeight() {
  const marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const header = marker.current?.closest("header");
    if (!header) return;
    const root = document.documentElement;
    const update = () => root.style.setProperty("--header-height", `${Math.ceil(header.getBoundingClientRect().height)}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(header);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--header-height");
    };
  }, []);
  return <span ref={marker} hidden />;
}
