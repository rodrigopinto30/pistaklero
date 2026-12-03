-- Finalizar una búsqueda (tanda 10). Los valores nuevos van en su propia migración: Postgres no deja
-- usar un valor de enum en la misma transacción en que se agrega.
alter type public.job_status add value if not exists 'ended';
alter type public.application_status add value if not exists 'job_closed' after 'withdrawn';
