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
  -- Solo caracteres ASCII visibles (la app ya codifica los acentos y los dominios con letras especiales).
  constraint calendar_events_meeting_url check (meeting_url is null or (char_length(meeting_url) <= 500 and meeting_url ~ '^https://[!-~]+$')),
  constraint calendar_events_range check (ends_at >= starts_at and ends_at - starts_at <= interval '31 days'),
  -- Los años que muestra el calendario: así nada queda guardado donde la pantalla no llega.
  constraint calendar_events_years check (starts_at >= timestamptz '1900-01-01 00:00+00' and ends_at <= timestamptz '2101-01-01 00:00+00'),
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

-- Topes por cuenta, para que nadie llene la base con cuentas descartables: 1000 eventos en total y 100 altas por día
-- (como los demás topes por día del sitio). La señal es la de siempre (la app la traduce).
create function public.calendar_events_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Un alta por vez para la misma cuenta: dos a la par no saltean el tope.
  perform pg_advisory_xact_lock(hashtextextended(new.owner_id::text, 0));
  if (select count(*) from public.calendar_events where owner_id = new.owner_id) >= 1000
     or (select count(*) from public.calendar_events where owner_id = new.owner_id and created_at > now() - interval '24 hours') >= 100 then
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

-- La descarga de mis datos (/api/me/export) incluye la agenda. Es la versión vigente de la función más la clave nueva.
CREATE OR REPLACE FUNCTION public.export_my_data()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'exported_at', now(),
    'account', (select jsonb_build_object('id', u.id, 'email', u.email, 'created_at', u.created_at)
                from auth.users u where u.id = (select auth.uid())),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = (select auth.uid())),
    'person', (select jsonb_build_object('first_name', pe.first_name, 'middle_name', pe.middle_name, 'last_name', pe.last_name)
               from public.people pe where pe.user_id = (select auth.uid())),
    'candidate', (select to_jsonb(c) from public.candidates c where c.user_id = (select auth.uid())),
    'skills', coalesce((select jsonb_agg(jsonb_build_object('skill', s.slug, 'level', cs.level))
                        from public.candidate_skills cs join public.skills s on s.id = cs.skill_id
                        where cs.candidate_id = (select auth.uid())), '[]'::jsonb),
    'experiences', coalesce((select jsonb_agg(to_jsonb(e)) from public.candidate_experiences e where e.candidate_id = (select auth.uid())), '[]'::jsonb),
    'education', coalesce((select jsonb_agg(to_jsonb(e)) from public.candidate_education e where e.candidate_id = (select auth.uid())), '[]'::jsonb),
    'certifications', coalesce((select jsonb_agg(to_jsonb(e)) from public.candidate_certifications e where e.candidate_id = (select auth.uid())), '[]'::jsonb),
    'projects', coalesce((select jsonb_agg(to_jsonb(e)) from public.candidate_projects e where e.candidate_id = (select auth.uid())), '[]'::jsonb),
    'salary_expectation', (select to_jsonb(s) from public.candidate_salary_expectations s where s.candidate_id = (select auth.uid())),
    'blocked_companies', coalesce((select jsonb_agg(c.name) from public.candidate_blocked_companies b
                                   join public.companies c on c.id = b.company_id where b.candidate_id = (select auth.uid())), '[]'::jsonb),
    'applications', coalesce((select jsonb_agg(jsonb_build_object(
                                'job', j.title, 'company', co.name, 'status', a.status, 'applied_at', a.created_at,
                                'rejection_message', a.rejection_message,
                                'answers', (select jsonb_agg(jsonb_build_object('question', q.prompt, 'text', aa.answer_text, 'option', aa.answer_option))
                                            from public.application_answers aa join public.job_questions q on q.id = aa.question_id
                                            where aa.application_id = a.id),
                                'history', (select jsonb_agg(jsonb_build_object('status', ev.to_status, 'at', ev.created_at) order by ev.created_at)
                                            from public.application_events ev where ev.application_id = a.id)))
                              from public.applications a join public.jobs j on j.id = a.job_id join public.companies co on co.id = j.company_id
                              where a.candidate_id = (select auth.uid())), '[]'::jsonb),
    'company_membership', (select jsonb_build_object('company', c.name, 'role', m.member_role, 'since', m.created_at)
                           from public.company_members m join public.companies c on c.id = m.company_id
                           where m.user_id = (select auth.uid())),
    'saved_jobs', coalesce((select jsonb_agg(jsonb_build_object('job', j.title, 'saved_at', s.created_at))
                            from public.saved_jobs s join public.jobs j on j.id = s.job_id
                            where s.user_id = (select auth.uid())), '[]'::jsonb),
    'posts', coalesce((select jsonb_agg(jsonb_build_object('title', p.title, 'body', p.body, 'status', p.status, 'created_at', p.created_at))
                       from public.posts p where p.author_id = (select auth.uid())), '[]'::jsonb),
    'saved_posts', coalesce((select jsonb_agg(jsonb_build_object('post', p.title, 'saved_at', s.created_at))
                             from public.saved_posts s join public.posts p on p.id = s.post_id
                             where s.user_id = (select auth.uid())), '[]'::jsonb),
    'saved_companies', coalesce((select jsonb_agg(jsonb_build_object('company', c.name, 'saved_at', s.created_at))
                                 from public.saved_companies s join public.companies c on c.id = s.company_id
                                 where s.user_id = (select auth.uid())), '[]'::jsonb),
    'external_applications', coalesce((select jsonb_agg(jsonb_build_object('job', j.title, 'company', case when j.external_employer then coalesce(j.employer_name, 'Empresa confidencial') else co.name end, 'applied_at', x.created_at, 'stage', x.stage,
                                         'history', (select coalesce(jsonb_agg(jsonb_build_object('stage', ev.stage, 'at', ev.created_at) order by ev.created_at), '[]'::jsonb)
                                                     from public.external_application_events ev where ev.candidate_id = x.candidate_id and ev.job_id = x.job_id)))
                                       from public.external_applications x join public.jobs j on j.id = x.job_id
                                       join public.companies co on co.id = j.company_id
                                       where x.candidate_id = (select auth.uid())), '[]'::jsonb),
    'notifications', coalesce((select jsonb_agg(jsonb_build_object('kind', n.kind, 'data', n.data, 'at', n.created_at, 'read_at', n.read_at))
                               from public.notifications n where n.user_id = (select auth.uid())), '[]'::jsonb),
    'reports', coalesce((select jsonb_agg(jsonb_build_object('job_id', r.job_id, 'reason', r.reason, 'at', r.created_at))
                         from public.job_reports r where r.reporter_id = (select auth.uid())), '[]'::jsonb),
    'calendar_events', coalesce((select jsonb_agg(jsonb_build_object('title', e.title, 'kind', e.kind, 'description', e.description, 'location', e.location,
                                   'meeting_url', e.meeting_url, 'all_day', e.all_day, 'starts_at', e.starts_at, 'ends_at', e.ends_at, 'timezone', e.timezone,
                                   'created_at', e.created_at) order by e.starts_at)
                                 from public.calendar_events e where e.owner_id = (select auth.uid())), '[]'::jsonb)
  );
$function$;
