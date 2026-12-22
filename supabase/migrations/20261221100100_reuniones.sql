-- Calendario, fase 2: una empresa invita a una reunión a quien se postuló a una de sus ofertas.
--
-- - La reunión es un evento común del calendario de la empresa (calendar_events no cambia: sigue siendo privado de su
--   dueña o dueño) más una invitación (meeting_invitations) para una persona.
-- - La persona invitada NO lee las tablas: ve su invitación con my_invited_events, que devuelve solo columnas seguras
--   (nunca las notas privadas del evento, y el enlace de la videollamada recién cuando aceptó).
-- - Quién puede invitar vive en una sola función (can_invite_to_meeting). Cuando exista «seguir» y dos personas que se
--   siguen puedan invitarse, es un `or` ahí, sin tocar nada más.
-- - Sin emails ni recordatorios con cron (quedan para más adelante): solo avisos en la campana.

create type public.meeting_invitation_status as enum ('pending', 'accepted', 'declined', 'cancelled');

create table public.meeting_invitations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.calendar_events (id) on delete cascade,
  organizer_id uuid not null references public.profiles (id) on delete cascade,
  invitee_id uuid not null references public.profiles (id) on delete cascade,
  -- Hoy siempre trae postulación. Queda opcional para la regla futura de «se siguen mutuamente».
  application_id uuid references public.applications (id) on delete cascade,
  status public.meeting_invitation_status not null default 'pending',
  -- Lo que la empresa le escribe a la persona (distinto de las notas privadas del evento).
  message text,
  -- Copia de los nombres al invitar: las pantallas no dependen de permisos sobre otras tablas.
  organizer_name text not null,
  company_name text not null,
  invitee_name text not null,
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  constraint meeting_invitations_message check (message is null or char_length(message) <= 500),
  constraint meeting_invitations_names check (
    char_length(organizer_name) between 1 and 120
    and char_length(company_name) between 1 and 120
    and char_length(invitee_name) between 1 and 120
  ),
  constraint meeting_invitations_not_self check (organizer_id <> invitee_id),
  -- Una persona no está dos veces en la misma reunión (la base ya admite varias personas por reunión).
  constraint meeting_invitations_event_invitee unique (event_id, invitee_id)
);

create index meeting_invitations_invitee_idx on public.meeting_invitations (invitee_id, status);
create index meeting_invitations_organizer_idx on public.meeting_invitations (organizer_id, created_at);
create index meeting_invitations_application_idx on public.meeting_invitations (application_id);

alter table public.meeting_invitations enable row level security;
revoke all on public.meeting_invitations from anon, authenticated;
-- Sin insert, update ni delete para nadie por la API: todo pasa por las funciones de abajo.
grant select on public.meeting_invitations to authenticated;
grant all on public.meeting_invitations to service_role;

-- Solo quien organiza lee las suyas (para mostrar «aceptó / rechazó»). La persona invitada pasa por my_invited_events.
create policy "meeting_invitations: quien organiza ve las que mandó"
  on public.meeting_invitations for select to authenticated using (organizer_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Quién puede invitar (única fuente de verdad)
-- ---------------------------------------------------------------------------

-- Una persona del equipo de una empresa activa, a quien se postuló a una oferta propia (no importada) con la
-- postulación todavía activa. Sin cuentas suspendidas, sin bloqueos en ninguna dirección y sin que la persona haya
-- bloqueado a la empresa.
-- Regla futura: «o ambas personas se siguen mutuamente» se agrega acá.
create function public.can_invite_to_meeting(p_organizer uuid, p_invitee uuid, p_application uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.applications a
    join public.jobs j on j.id = a.job_id
    join public.companies c on c.id = j.company_id
    join public.company_members m on m.company_id = c.id and m.user_id = p_organizer
    join public.profiles po on po.id = p_organizer and po.role in ('recruiter', 'admin')
    where a.id = p_application
      and a.candidate_id = p_invitee
      and a.status in ('received', 'viewed', 'in_review', 'shortlisted', 'interview')
      and not j.external_employer
      and c.status = 'active'
      and po.suspended_at is null
      and not public.is_suspended(p_invitee)
      and not public.users_blocked(p_organizer, p_invitee)
      and not exists (
        select 1 from public.candidate_blocked_companies b where b.candidate_id = p_invitee and b.company_id = c.id
      )
  );
$$;

revoke execute on function public.can_invite_to_meeting(uuid, uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Agendar: el evento y la invitación, juntos (una sola transacción)
-- ---------------------------------------------------------------------------

create function public.schedule_meeting(
  p_application uuid,
  p_title text,
  p_description text,
  p_location text,
  p_meeting_url text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_timezone text,
  p_message text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_company uuid := public.my_company_id();
  v_app record;
  v_event uuid;
  v_invitation uuid;
  v_organizer text;
  v_company_name text;
  v_invitee text;
begin
  if v_user is null or v_company is null or public.is_suspended(v_user) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  -- Un alta por vez para la misma cuenta: dos a la par no saltean los topes.
  perform pg_advisory_xact_lock(hashtextextended('schedule_meeting:' || v_user::text, 0));

  select a.candidate_id, j.title as job_title, j.company_id into v_app
  from public.applications a join public.jobs j on j.id = a.job_id
  where a.id = p_application;
  -- No existe o es de otra empresa: mismo error (no se filtra qué postulaciones hay).
  if not found or v_app.company_id <> v_company then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  -- Cerrada, bloqueada, suspendida…: un solo error, sin decir por qué.
  if not public.can_invite_to_meeting(v_user, v_app.candidate_id, p_application) then
    raise exception 'unavailable' using errcode = 'P0001';
  end if;
  if p_starts_at is null or p_ends_at is null
     or p_starts_at <= now()
     or p_starts_at > now() + interval '366 days'
     or p_ends_at <= p_starts_at
     or p_ends_at - p_starts_at > interval '8 hours' then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  if (select count(*) from public.meeting_invitations where organizer_id = v_user and created_at > now() - interval '24 hours') >= 30
     or (select count(*) from public.meeting_invitations i join public.calendar_events e on e.id = i.event_id
         where i.application_id = p_application and i.status in ('pending', 'accepted') and e.starts_at > now()) >= 3 then
    raise exception 'limit_reached' using errcode = 'P0001';
  end if;

  -- La tabla sigue exigiendo sus restricciones (largos, https, años…) y su tope de eventos por cuenta.
  insert into public.calendar_events (owner_id, kind, title, description, location, meeting_url, all_day, starts_at, ends_at, timezone)
  values (v_user, 'meeting', p_title, nullif(p_description, ''), nullif(p_location, ''), nullif(p_meeting_url, ''), false,
          p_starts_at, p_ends_at, nullif(p_timezone, ''))
  returning id into v_event;

  select c.name into v_company_name from public.companies c where c.id = v_company;
  select pe.full_name into v_organizer from public.people pe where pe.user_id = v_user;
  select pe.full_name into v_invitee from public.people pe where pe.user_id = v_app.candidate_id;

  insert into public.meeting_invitations (event_id, organizer_id, invitee_id, application_id, message, organizer_name, company_name, invitee_name)
  values (v_event, v_user, v_app.candidate_id, p_application, nullif(p_message, ''),
          left(coalesce(nullif(v_organizer, ''), v_company_name), 120), left(v_company_name, 120), left(coalesce(nullif(v_invitee, ''), '—'), 120))
  returning id into v_invitation;

  perform public.notify(v_app.candidate_id, 'meeting_invited',
    jsonb_build_object('company', left(v_company_name, 120), 'job_title', v_app.job_title));
  return v_invitation;
end;
$$;

-- ---------------------------------------------------------------------------
-- Responder: aceptar o rechazar (se puede cambiar de opinión mientras la reunión sea futura)
-- ---------------------------------------------------------------------------

create function public.respond_to_invitation(p_invitation uuid, p_accept boolean)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_inv public.meeting_invitations;
  v_event public.calendar_events;
  v_new public.meeting_invitation_status := case when p_accept then 'accepted' else 'declined' end;
begin
  if v_user is null or p_accept is null or public.is_suspended(v_user) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  -- Con bloqueo de fila: dos clics a la par no mandan dos avisos.
  select * into v_inv from public.meeting_invitations where id = p_invitation and invitee_id = v_user for update;
  if not found or v_inv.status = 'cancelled' then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if public.users_blocked(v_inv.organizer_id, v_user) then
    raise exception 'unavailable' using errcode = 'P0001';
  end if;
  select * into v_event from public.calendar_events where id = v_inv.event_id;
  if v_event.starts_at <= now() then
    raise exception 'expired' using errcode = 'P0001';
  end if;
  -- Sin cambios: no se avisa dos veces.
  if v_inv.status = v_new then
    return;
  end if;

  update public.meeting_invitations set status = v_new, responded_at = now() where id = v_inv.id;
  -- Los cambios de opinión mientras el aviso sigue sin leer se juntan en uno solo.
  perform public.notify(v_inv.organizer_id, 'meeting_response',
    jsonb_build_object('invitee', v_inv.invitee_name, 'accepted', p_accept, 'title', left(v_event.title, 120)),
    'meeting_response:' || v_inv.id::text);
end;
$$;

-- ---------------------------------------------------------------------------
-- Lo que ve la persona invitada (solo columnas seguras)
-- ---------------------------------------------------------------------------

-- Sus invitaciones pendientes o aceptadas que tocan el rango. No devuelve las notas del evento ni el tipo, y el enlace
-- de la videollamada solo si ya aceptó. No se ven las de cuentas suspendidas ni de personas bloqueadas.
create function public.my_invited_events(p_from timestamptz, p_to timestamptz, p_pending_only boolean default false)
returns table (
  invitation_id uuid,
  status public.meeting_invitation_status,
  event_id uuid,
  title text,
  location text,
  meeting_url text,
  all_day boolean,
  starts_at timestamptz,
  ends_at timestamptz,
  timezone text,
  message text,
  organizer_name text,
  company_name text
)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, i.status, e.id, e.title, e.location,
         case when i.status = 'accepted' then e.meeting_url end,
         e.all_day, e.starts_at, e.ends_at, e.timezone, i.message, i.organizer_name, i.company_name
  from public.meeting_invitations i
  join public.calendar_events e on e.id = i.event_id
  where i.invitee_id = (select auth.uid())
    and i.status = any (case when p_pending_only then array['pending']::public.meeting_invitation_status[]
                             else array['pending', 'accepted']::public.meeting_invitation_status[] end)
    and not public.is_suspended((select auth.uid()))
    and not public.is_suspended(i.organizer_id)
    and not public.users_blocked(i.organizer_id, i.invitee_id)
    and e.starts_at < p_to
    and e.ends_at >= p_from
  order by e.starts_at, e.id
  limit 200;
$$;

revoke execute on function public.schedule_meeting(uuid, text, text, text, text, timestamptz, timestamptz, text, text) from public, anon;
revoke execute on function public.respond_to_invitation(uuid, boolean) from public, anon;
revoke execute on function public.my_invited_events(timestamptz, timestamptz, boolean) from public, anon;
grant execute on function public.schedule_meeting(uuid, text, text, text, text, timestamptz, timestamptz, text, text) to authenticated;
grant execute on function public.respond_to_invitation(uuid, boolean) to authenticated;
grant execute on function public.my_invited_events(timestamptz, timestamptz, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Disparadores
-- ---------------------------------------------------------------------------

-- 1) Cambió algo que la persona necesita saber (título, horario, lugar, enlace): vuelve a pendiente y se le avisa.
-- Las notas privadas (description) y el tipo no disparan nada. Las reuniones que ya pasaron, tampoco.
create function public.calendar_events_notify_invitees()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
begin
  if new.starts_at > now() and (
       new.title is distinct from old.title
       or new.starts_at is distinct from old.starts_at
       or new.ends_at is distinct from old.ends_at
       or new.location is distinct from old.location
       or new.meeting_url is distinct from old.meeting_url
       or new.all_day is distinct from old.all_day
       or new.timezone is distinct from old.timezone) then
    for v_row in
      update public.meeting_invitations
      set status = 'pending', responded_at = null
      where event_id = new.id and status in ('pending', 'accepted', 'declined')
      returning invitee_id, company_name
    loop
      perform public.notify(v_row.invitee_id, 'meeting_changed',
        jsonb_build_object('company', v_row.company_name, 'title', left(new.title, 120)),
        'meeting_changed:' || new.id::text);
    end loop;
  end if;
  return new;
end;
$$;

revoke execute on function public.calendar_events_notify_invitees() from public, anon, authenticated;

create trigger calendar_events_notify_invitees after update on public.calendar_events
  for each row execute function public.calendar_events_notify_invitees();

-- 2) Se borra una reunión futura (o la cuenta de quien la organizó): se avisa antes de que se borren las invitaciones.
create function public.calendar_events_cancel_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
begin
  if old.starts_at > now() then
    for v_row in
      select i.invitee_id, i.company_name from public.meeting_invitations i
      where i.event_id = old.id and i.status in ('pending', 'accepted')
    loop
      perform public.notify(v_row.invitee_id, 'meeting_cancelled',
        jsonb_build_object('company', v_row.company_name, 'title', left(old.title, 120)));
    end loop;
  end if;
  return old;
end;
$$;

revoke execute on function public.calendar_events_cancel_notice() from public, anon, authenticated;

create trigger calendar_events_cancel_notice before delete on public.calendar_events
  for each row execute function public.calendar_events_cancel_notice();

-- 3) La postulación se cierra (descartada, retirada, sin respuesta u oferta cerrada): las reuniones futuras se cancelan
-- sin avisar de nuevo (la persona ya recibe el aviso de la postulación). Contratada no cancela nada.
create function public.applications_cancel_meetings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.meeting_invitations i
  set status = 'cancelled'
  where i.application_id = new.id
    and i.status in ('pending', 'accepted')
    and exists (select 1 from public.calendar_events e where e.id = i.event_id and e.starts_at > now());
  return new;
end;
$$;

revoke execute on function public.applications_cancel_meetings() from public, anon, authenticated;

create trigger applications_cancel_meetings after update of status on public.applications
  for each row
  when (new.status is distinct from old.status and new.status in ('rejected', 'no_response', 'withdrawn', 'job_closed'))
  execute function public.applications_cancel_meetings();

-- ---------------------------------------------------------------------------
-- Descarga de mis datos: es la versión vigente (20261219100000_calendario) más las invitaciones.
-- ---------------------------------------------------------------------------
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
                                 from public.calendar_events e where e.owner_id = (select auth.uid())), '[]'::jsonb),
    -- Reuniones a las que me invitaron y a las que invité (sin enlaces ni notas ajenas).
    'meeting_invitations', coalesce((select jsonb_agg(jsonb_build_object(
                                       'as', case when i.invitee_id = (select auth.uid()) then 'invitee' else 'organizer' end,
                                       'status', i.status, 'title', e.title, 'starts_at', e.starts_at, 'ends_at', e.ends_at,
                                       'organizer', i.organizer_name, 'company', i.company_name, 'invitee', i.invitee_name,
                                       'message', i.message, 'created_at', i.created_at, 'responded_at', i.responded_at) order by e.starts_at)
                                     from public.meeting_invitations i join public.calendar_events e on e.id = i.event_id
                                     where i.invitee_id = (select auth.uid()) or i.organizer_id = (select auth.uid())), '[]'::jsonb)
  );
$function$;
