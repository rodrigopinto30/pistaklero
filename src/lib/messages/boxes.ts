/** Las cajas de Mensajes y cómo se escriben en la URL (`?caja=`). La bandeja va sin parámetro. */
export type MessageBox = "inbox" | "requests" | "blocked";

export const MESSAGE_BOXES: readonly MessageBox[] = ["inbox", "requests", "blocked"];

const PARAM: Record<Exclude<MessageBox, "inbox">, string> = { requests: "solicitudes", blocked: "bloqueados" };

export function boxFromParam(value: string | string[] | undefined): MessageBox {
  if (value === PARAM.requests) return "requests";
  if (value === PARAM.blocked) return "blocked";
  return "inbox";
}

/** El enlace a una caja (para `<Link>`, `redirect` o `router`). */
export function boxHref(box: MessageBox): { pathname: "/messages"; query: { caja?: string } } {
  return { pathname: "/messages", query: box === "inbox" ? {} : { caja: PARAM[box] } };
}
