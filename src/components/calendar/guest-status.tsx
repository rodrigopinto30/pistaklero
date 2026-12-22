import { Ban, CircleCheck, CircleSlash, Clock, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import type { InvitationStatus } from "@/lib/calendar/events";
import { cn } from "@/lib/utils";

const ICONS: Record<InvitationStatus, LucideIcon> = { pending: Clock, accepted: CircleCheck, declined: CircleSlash, cancelled: Ban };

/*
 * Lo que respondió quien fue invitada, con los mismos tonos que las etapas de una postulación (StatusBadge): ámbar para lo
 * que espera, verde para lo logrado, rojo para lo rechazado y gris para lo que se cerró solo. Siempre con ícono y texto:
 * el color nunca es la única pista (WCAG 1.4.1).
 */
export const GUEST_TONES: Record<InvitationStatus, string> = {
  pending: "bg-warn/12 text-warn",
  accepted: "bg-primary/12 text-primary",
  declined: "bg-destructive/10 text-destructive",
  cancelled: "bg-muted text-muted-foreground",
};

/** La píldora de estado de una reunión con invitada: «Pendiente», «Aceptada», «Rechazada» o «Cancelada». */
export function GuestStatusPill({ status, className }: { status: InvitationStatus; className?: string }) {
  const t = useTranslations("Calendar.invitations.guestPill");
  const Icon = ICONS[status];
  return (
    <span className={cn("inline-flex w-fit items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-medium whitespace-nowrap", GUEST_TONES[status], className)}>
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      {t(status)}
    </span>
  );
}
