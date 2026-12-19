/**
 * El calendario está listo pero todavía no se muestra (decisión del usuario: se habilita cuando él lo diga). Mientras esté
 * en false:
 * - no aparece el ícono en el encabezado (que queda exactamente como antes);
 * - `/calendario` y `/en/calendar` dan "no encontrada", también para quien no tiene sesión;
 * - las acciones del servidor no guardan, borran ni leen nada.
 * Para prenderlo: poner true, tener la migración `calendario` en producción y correr e2e/calendar.spec.ts (los tests de uso
 * corren solo cuando está prendido).
 */
export const CALENDAR_ENABLED = false;
