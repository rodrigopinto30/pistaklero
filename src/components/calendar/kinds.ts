import { Bell, Cake, CalendarDays, type LucideIcon, Users } from "lucide-react";
import type { EventKind } from "@/lib/calendar/events";

/*
 * Cómo se ve cada tipo de evento. Colores de la marca (verde, azul, violeta y gris) con texto oscuro sobre fondo suave:
 * el tipo se reconoce también por el ícono y por su nombre, nunca solo por el color (WCAG 1.4.1). Los puntitos del mes en el
 * celular son un resumen: el día elegido se lista debajo con el ícono de cada evento.
 */
export const KIND_STYLES: Record<EventKind, { icon: LucideIcon; chip: string; dot: string }> = {
  meeting: { icon: Users, chip: "border-primary bg-action text-action-foreground", dot: "bg-primary" },
  reminder: { icon: Bell, chip: "border-info bg-info/10 text-info", dot: "bg-info" },
  birthday: { icon: Cake, chip: "border-violet bg-violet/10 text-violet", dot: "bg-violet" },
  other: { icon: CalendarDays, chip: "border-muted-foreground bg-muted text-foreground", dot: "bg-muted-foreground" },
};

/**
 * Una invitación sin responder: borde punteado y fondo liso. Además siempre se dice con texto («Invitación pendiente»),
 * porque el estilo solo no alcanza (WCAG 1.4.1).
 */
export const PENDING_CHIP = "border-2 border-dashed bg-card";

/** El título de una reunión que no va a pasar (la invitada la rechazó o se canceló): tachado, y además se dice con texto. */
export const GUEST_OUT_TITLE = "line-through decoration-1";
