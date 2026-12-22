/** Un pedido de esqueleto: de qué sección es y desde qué página se salió cuando se pidió. */
export type SkeletonRequest<Section> = { section: Section; from: string } | null;

/**
 * Qué esqueleto se muestra ahora. Solo vale mientras la página siga siendo aquella de la que se salió: si la nueva ya
 * llegó (la ruta cambió), un pedido atrasado, por ejemplo de un temporizador que vence justo después, no puede dejar
 * el esqueleto colgado.
 */
export function visibleSkeleton<Section>(request: SkeletonRequest<Section>, pathname: string): Section | null {
  return request && request.from === pathname ? request.section : null;
}
