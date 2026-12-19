-- Calendario personal (fase 1): cada cuenta tiene sus propios eventos (reuniones, recordatorios, cumpleaños y otros).
-- Es privado: solo lo ve y lo cambia su dueña o dueño; ni el admin ni las empresas leen la agenda de nadie.
-- Las invitaciones a otras personas y las entrevistas desde Postulantes vienen en una fase siguiente (otra migración).
--
-- Cómo se guardan las fechas:
-- - Con hora: starts_at / ends_at son instantes (timestamptz) y timezone es la zona de quien lo creó (nombre IANA).
-- - Todo el día: la fecha va a medianoche UTC y el fin es exclusivo (el día siguiente al último). No depende de la zona
--   de quien lo mire: "25 de diciembre" es el 25 en todas partes.

create type public.calendar_event_kind as enum ('meeting', 'reminder', 'birthday', 'other');

create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  kind public.calendar_event_kind not null default 'meeting',
  title text not null,
  description text,
  location text,
  -- Dirección de la reunión (Meet, Zoom…): solo https y la persona la pega a mano; Pistaklero no hace llamadas.
  meeting_url text,
  all_day boolean not null default false,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  timezone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint calendar_events_title check (char_length(btrim(title)) between 1 and 120 and title = btrim(title)),
  constraint calendar_events_description check (description is null or char_length(description) <= 2000),
  constraint calendar_events_location check (location is null or char_length(location) <= 200),
  constraint calendar_events_meeting_url check (meeting_url is null or (char_length(meeting_url) <= 500 and meeting_url ~ '^https://[^[:space:][:cntrl:]]+$')),
  constraint calendar_events_range check (ends_at >= starts_at and ends_at - starts_at <= interval '31 days'),
  constraint calendar_events_all_day check (
    not all_day
    or (ends_at > starts_at
        and (starts_at at time zone 'UTC')::time = time '00:00'
        and (ends_at at time zone 'UTC')::time = time '00:00')
  ),
  constraint calendar_events_timezone check (
    timezone is null
    or (char_length(timezone) <= 64 and timezone ~ '^[A-Za-z][A-Za-z0-9_+-]*(/[A-Za-z0-9_+-]+){0,2}$')
  )
);

-- Para pedir lo que cae en un rango (el calendario de un mes, una semana, un día) de una sola persona.
create index calendar_events_owner_idx on public.calendar_events (owner_id, starts_at);

create trigger calendar_events_updated_at before update on public.calendar_events
  for each row execute function public.set_updated_at();

-- Tope por cuenta, para que nadie llene la base. Misma señal que los demás topes (la app la traduce).
create function public.calendar_events_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.calendar_events where owner_id = new.owner_id) >= 2000 then
    raise exception 'limit_reached' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke execute on function public.calendar_events_limit() from public, anon;

create trigger calendar_events_limit before insert on public.calendar_events
  for each row execute function public.calendar_events_limit();

alter table public.calendar_events enable row level security;
revoke all on public.calendar_events from anon, authenticated;
grant select, delete on public.calendar_events to authenticated;
grant insert (owner_id, kind, title, description, location, meeting_url, all_day, starts_at, ends_at, timezone) on public.calendar_events to authenticated;
-- El dueño no se cambia nunca: un evento no se le pasa a otra persona.
grant update (kind, title, description, location, meeting_url, all_day, starts_at, ends_at, timezone) on public.calendar_events to authenticated;
grant all on public.calendar_events to service_role;

create policy "calendar_events: cada uno ve los suyos"
  on public.calendar_events for select to authenticated using (owner_id = (select auth.uid()));
-- Una cuenta suspendida no crea ni cambia nada (borrar lo suyo sí puede).
create policy "calendar_events: cada uno crea los suyos"
  on public.calendar_events for insert to authenticated
  with check (owner_id = (select auth.uid()) and not public.is_suspended(owner_id));
create policy "calendar_events: cada uno cambia los suyos"
  on public.calendar_events for update to authenticated
  using (owner_id = (select auth.uid()) and not public.is_suspended(owner_id))
  with check (owner_id = (select auth.uid()) and not public.is_suspended(owner_id));
create policy "calendar_events: cada uno borra los suyos"
  on public.calendar_events for delete to authenticated using (owner_id = (select auth.uid()));
