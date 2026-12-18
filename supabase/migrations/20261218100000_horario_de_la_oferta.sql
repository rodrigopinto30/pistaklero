-- Horario y zona horaria de una oferta (todo opcional).
-- - work_hours_start / work_hours_end: de qué hora a qué hora se trabaja, en la zona work_timezone. Pueden cruzar la
--   medianoche (22:00 a 06:00), pero no ser iguales. Son horas en punto o con minutos, sin segundos y sin "24:00",
--   como las que arma la app.
-- - work_timezone: la zona horaria (nombre IANA, "America/Argentina/Buenos_Aires"). Sola sirve para decir "en horario
--   de Buenos Aires" sin fijar horas; con horas, es obligatoria (sin ella la hora no dice nada).
-- - flexible_hours: el horario es flexible.
-- Aditiva: las ofertas que ya están en producción quedan con todo vacío (y sin horario flexible). Que el nombre
-- sea una zona de verdad lo valida la app (la base solo cuida el formato); mostrarla no falla si no lo es.

alter table public.jobs
  add column work_hours_start time,
  add column work_hours_end time,
  add column work_timezone text,
  add column flexible_hours boolean not null default false;

alter table public.jobs
  add constraint jobs_work_hours check (
    (work_hours_start is null) = (work_hours_end is null)
    and (
      work_hours_start is null
      or (
        work_timezone is not null
        and work_hours_start <> work_hours_end
        and work_hours_start < time '24:00:00' and work_hours_end < time '24:00:00'
        and extract(second from work_hours_start) = 0 and extract(second from work_hours_end) = 0
      )
    )
  ),
  add constraint jobs_work_timezone check (
    work_timezone is null
    or (char_length(work_timezone) <= 64 and work_timezone ~ '^[A-Za-z][A-Za-z0-9_+-]*(/[A-Za-z0-9_+-]+){0,2}$')
  );

-- Quien publica la oferta (su empresa) escribe estas columnas, como las demás. Leerlas ya está permitido (select a toda la tabla).
grant insert (work_hours_start, work_hours_end, work_timezone, flexible_hours) on public.jobs to authenticated;
grant update (work_hours_start, work_hours_end, work_timezone, flexible_hours) on public.jobs to authenticated;
