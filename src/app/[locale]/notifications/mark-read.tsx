"use client";

import { useEffect } from "react";
import { NOTIFICATIONS_READ_EVENT } from "@/components/header/notification-bell";

/** Al ver la sección, las notificaciones quedan leídas y la campana vuelve a cero. */
export function MarkNotificationsRead({ unread }: { unread: number }) {
  useEffect(() => {
    if (unread === 0) return;
    // `keepalive`: si se hace clic en un aviso enseguida, el pedido igual llega aunque la página cambie.
    fetch("/api/me/notifications/read", { method: "POST", keepalive: true })
      .then((response) => {
        if (response.ok) window.dispatchEvent(new Event(NOTIFICATIONS_READ_EVENT));
      })
      .catch(() => {
        // Sin conexión: quedan sin leer y se marcan la próxima vez.
      });
  }, [unread]);
  return null;
}
