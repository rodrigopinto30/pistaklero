-- Un tipo de aviso para contar novedades de la plataforma (por ejemplo, una función nueva para las empresas).
-- Va solo en este archivo: Postgres no deja usar un valor nuevo de un enum en la misma transacción en que se agrega.
-- Quién lo recibe y cuándo lo decide otra migración, que se corre después de publicar el código que sabe mostrarlo.

alter type public.notification_kind add value if not exists 'feature_announcement';
