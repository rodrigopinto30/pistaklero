-- Área de trabajo (tanda 13). Los valores nuevos de enums van en su propia migración: Postgres no deja
-- usarlos en la misma transacción en que se agregan.
alter type public.notification_kind add value if not exists 'complete_profile';
