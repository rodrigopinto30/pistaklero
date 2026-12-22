-- Avisos de las invitaciones a reuniones del calendario (fase 2). Van solos en este archivo: Postgres no deja usar un
-- valor nuevo de un enum en la misma transacción en que se agrega (la tabla y las funciones que los usan están en la
-- migración siguiente). La página de avisos ya tolera tipos que no conoce, así que el código viejo no se rompe.
alter type public.notification_kind add value if not exists 'meeting_invited';   -- a la persona: te invitaron a una reunión
alter type public.notification_kind add value if not exists 'meeting_response';  -- a quien invitó: aceptó o rechazó
alter type public.notification_kind add value if not exists 'meeting_changed';   -- a la persona: cambió y hay que responder de nuevo
alter type public.notification_kind add value if not exists 'meeting_cancelled'; -- a la persona: la empresa canceló la reunión
