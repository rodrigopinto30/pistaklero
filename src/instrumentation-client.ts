import { NAVIGATION_START } from "@/lib/navigation-events";

/**
 * Next avisa acá cuando empieza una navegación dentro de la app (un enlace, router.push, atrás/adelante).
 * Se reenvía como evento de la ventana: lo escucha el esqueleto de las secciones (SectionSkeleton).
 */
export function onRouterTransitionStart(url: string) {
  window.dispatchEvent(new CustomEvent<string>(NAVIGATION_START, { detail: url }));
}
