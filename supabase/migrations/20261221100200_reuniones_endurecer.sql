-- Calendario, fase 2: endurecimiento de las reuniones con invitación (a partir de la revisión de seguridad).
--
-- Antes, los permisos y topes se comprobaban solo al agendar. Después, quien organizaba podía editar o borrar el evento
-- directo y los disparadores avisaban sin volver a comprobar nada. Ahora todo lo que toca a la persona invitada pasa por
-- la misma regla (meeting_relation_ok):
-- - Una invitación que ya no corresponde (bloqueo, cuenta suspendida, la empresa se suspendió, quien organizaba salió
--   del equipo, la postulación se cerró) se cancela en silencio: no se avisa, no vuelve a pendiente y no se acepta.
-- - Los topes cuentan en un registro que no se borra con el evento (la invitación queda cancelada y sin evento).
-- - Los avisos se agrupan por postulación y los de cambio se espacian: no se puede inundar la campana.
-- - La descarga de mis datos no muestra la agenda actual de otra cuenta.

-- ---------------------------------------------------------------------------
-- La invitación sobrevive al borrado del evento (para que los topes no se reinicien al borrar)
-- ---------------------------------------------------------------------------

alter table public.meeting_invitations alter column event_id drop not null;
alter table public.meeting_invitations drop constraint meeting_invitations_event_id_fkey;
alter table public.meeting_invitations
  add constraint meeting_invitations_event_id_fkey foreign key (event_id) references public.calendar_events (id) on delete set null;
-- Cuándo se avisó por última vez un cambio (los avisos de cambio se espacian 10 minutos).
alter table public.meeting_invitations add column changed_notice_at timestamptz;

-- Un enlace de reunión no lleva usuario ni contraseña antes del dominio (https://meet.google.com@otro.sitio/...).
-- NOT VALID: no revisa las filas que ya existan, solo las que se creen o cambien desde ahora.
alter table public.calendar_events
  add constraint calendar_events_meeting_url_userinfo check (meeting_url is null or meeting_url !~ '^https://[^/?#]*@') not valid;

-- ---------------------------------------------------------------------------
-- La regla única
-- ---------------------------------------------------------------------------

-- Las etapas en las que una invitación sigue valiendo: las abiertas y contratada (una reunión de bienvenida no es una entrevista,
-- pero tampoco se cancela al contratar).
create function public.meeting_kept_statuses()
returns public.application_status[]
language sql
immutable
set search_path = ''
as $$
  select array['received', 'viewed', 'in_review', 'shortlisted', 'interview', 'hired']::public.application_status[];
$$;

revoke execute on function public.meeting_kept_statuses() from public, anon, authenticated;

-- La relación entre quien organiza y quien fue invitada o invitado: una persona del equipo de una empresa activa, a quien
-- se postuló a una oferta propia (no importada) cuya postulación está en alguna de esas etapas. Sin cuentas suspendidas,
-- sin bloqueos en ninguna dirección y sin que la persona haya bloqueado a la empresa.
create function public.meeting_relation_ok(p_organizer uuid, p_invitee uuid, p_application uuid, p_statuses public.application_status[])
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
      and a.status = any (p_statuses)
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

revoke execute on function public.meeting_relation_ok(uuid, uuid, uuid, public.application_status[]) from public, anon, authenticated;

-- Quién puede invitar (al agendar): la misma relación, con la postulación todavía abierta.
-- Regla futura: «o ambas personas se siguen mutuamente» se agrega acá.
create or replace function public.can_invite_to_meeting(p_organizer uuid, p_invitee uuid, p_application uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.meeting_relation_ok(p_organizer, p_invitee, p_application,
                                    array['received', 'viewed', 'in_review', 'shortlisted', 'interview']::public.application_status[]);
$$;

-- ---------------------------------------------------------------------------
-- Agendar: primero se valida lo que manda la persona, después quién es; los topes no se reinician al borrar
-- ---------------------------------------------------------------------------

create or replace function public.schedule_meeting(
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
  -- Un alta por vez para la misma cuenta, y por postulación: dos a la par (también de dos personas del mismo equipo)
  -- no saltean los topes. Siempre en este orden, así no se traban entre sí.
  perform pg_advisory_xact_lock(hashtextextended('schedule_meeting:' || v_user::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('schedule_meeting_app:' || p_application::text, 0));

  -- Con la postulación bloqueada contra cambios: si la persona se retira justo ahora, espera y después se ve cerrada.
  select a.candidate_id, j.title as job_title, j.company_id into v_app
  from public.applications a join public.jobs j on j.id = a.job_id
  where a.id = p_application
  for share of a;
  -- No existe o es de otra empresa: mismo error (no se filtra qué postulaciones hay).
  if not found or v_app.company_id <> v_company then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  -- Los datos primero: así un intento con datos inválidos no sirve para averiguar si hay un bloqueo.
  if p_starts_at is null or p_ends_at is null
     or p_starts_at <= now()
     or p_starts_at > now() + interval '366 days'
     or p_ends_at <= p_starts_at
     or p_ends_at - p_starts_at > interval '8 hours' then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  -- Cerrada, bloqueada, suspendida…: un solo error, sin decir por qué.
  if not public.can_invite_to_meeting(v_user, v_app.candidate_id, p_application) then
    raise exception 'unavailable' using errcode = 'P0001';
  end if;
  -- Las invitaciones siguen contando aunque se borre el evento. Las rechazadas también cuentan hacia las 3 de la postulación:
  -- no se reinvita sin parar a quien ya dijo que no.
  if (select count(*) from public.meeting_invitations where organizer_id = v_user and created_at > now() - interval '24 hours') >= 30
     or (select count(*) from public.meeting_invitations i join public.calendar_events e on e.id = i.event_id
         where i.application_id = p_application and i.status in ('pending', 'accepted', 'declined') and e.starts_at > now()) >= 3 then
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

  -- Un solo aviso sin leer por postulación, aunque se agende varias veces.
  perform public.notify(v_app.candidate_id, 'meeting_invited',
    jsonb_build_object('company', left(v_company_name, 120), 'job_title', v_app.job_title),
    'meeting_invited:' || p_application::text);
  return v_invitation;
end;
$$;

-- ---------------------------------------------------------------------------
-- Responder: solo mientras la invitación siga valiendo
-- ---------------------------------------------------------------------------

create or replace function public.respond_to_invitation(p_invitation uuid, p_accept boolean)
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
  -- Una invitación que ya no corresponde (cancelada, bloqueo, postulación cerrada, quien organizaba ya no está en la
  -- empresa…) es, para esta persona, una que no existe: no se revela por qué.
  if not found
     or v_inv.status = 'cancelled'
     or v_inv.event_id is null
     or not public.meeting_relation_ok(v_inv.organizer_id, v_inv.invitee_id, v_inv.application_id, public.meeting_kept_statuses()) then
    raise exception 'not_found' using errcode = 'P0001';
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
-- Lo que ve la persona invitada: solo invitaciones que siguen valiendo
-- ---------------------------------------------------------------------------

create or replace function public.my_invited_events(p_from timestamptz, p_to timestamptz, p_pending_only boolean default false)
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
    and public.meeting_relation_ok(i.organizer_id, i.invitee_id, i.application_id, public.meeting_kept_statuses())
    -- Las que esperan respuesta y ya empezaron no se pueden responder: no se ofrecen.
    and (not p_pending_only or e.starts_at > now())
    and e.starts_at < p_to
    and e.ends_at >= p_from
  order by e.starts_at, e.id
  limit 200;
$$;

-- ---------------------------------------------------------------------------
-- Disparadores
-- ---------------------------------------------------------------------------

-- Una reunión con invitación no se puede estirar a lo que no permite agendar (todo el día, más de 8 horas, a más de un
-- año): editar el evento por la API no saltea las reglas del alta.
create function public.calendar_events_meeting_limits()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.all_day is distinct from old.all_day or new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at)
     and exists (select 1 from public.meeting_invitations i where i.event_id = new.id and i.status in ('pending', 'accepted', 'declined'))
     and (new.all_day
          or new.ends_at <= new.starts_at
          or new.ends_at - new.starts_at > interval '8 hours'
          or new.starts_at > now() + interval '366 days') then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke execute on function public.calendar_events_meeting_limits() from public, anon, authenticated;

create trigger calendar_events_meeting_limits before update on public.calendar_events
  for each row execute function public.calendar_events_meeting_limits();

-- 1) Cambió algo que la persona necesita saber: vuelve a pendiente y se le avisa (cada 10 minutos como mucho). Antes se
-- vuelve a comprobar la relación: si ya no corresponde, la invitación se cancela en silencio.
create or replace function public.calendar_events_notify_invitees()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.meeting_invitations;
  v_notice boolean;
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
      select * from public.meeting_invitations i
      where i.event_id = new.id and i.status in ('pending', 'accepted', 'declined')
      for update
    loop
      if not public.meeting_relation_ok(v_row.organizer_id, v_row.invitee_id, v_row.application_id, public.meeting_kept_statuses()) then
        update public.meeting_invitations set status = 'cancelled' where id = v_row.id;
      else
        v_notice := v_row.changed_notice_at is null or v_row.changed_notice_at < now() - interval '10 minutes';
        update public.meeting_invitations
        set status = 'pending', responded_at = null, changed_notice_at = case when v_notice then now() else changed_notice_at end
        where id = v_row.id;
        if v_notice then
          perform public.notify(v_row.invitee_id, 'meeting_changed',
            jsonb_build_object('company', v_row.company_name, 'title', left(new.title, 120)),
            'meeting_changed:' || new.id::text);
        end if;
      end if;
    end loop;
  end if;
  return new;
end;
$$;

-- 2) Se borra el evento (o la cuenta de quien lo organizó): las invitaciones quedan canceladas (sin evento: así siguen
-- contando para los topes) y se avisa solo si la relación sigue valiendo y la reunión era futura.
create or replace function public.calendar_events_cancel_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.meeting_invitations;
  v_organizer_gone boolean;
  v_notify boolean;
begin
  for v_row in
    select * from public.meeting_invitations i
    where i.event_id = old.id and i.status in ('pending', 'accepted', 'declined')
    for update
  loop
    -- Se borró la cuenta de la persona invitada: su invitación se borra en cascada, no hay nada que hacer.
    continue when not exists (select 1 from public.profiles where id = v_row.invitee_id);
    -- Se borró la cuenta de quien organizó: la fila ya no puede cambiarse (apuntaría a un perfil que no existe) y se borra en
    -- cascada; a la persona invitada se le avisa de lo que quedaba pendiente si su postulación seguía abierta.
    v_organizer_gone := not exists (select 1 from public.profiles where id = v_row.organizer_id);
    if not v_organizer_gone then
      update public.meeting_invitations set status = 'cancelled' where id = v_row.id;
    end if;
    v_notify := old.starts_at > now() and v_row.status in ('pending', 'accepted') and (
      case when v_organizer_gone
           then not public.is_suspended(v_row.invitee_id)
                and exists (select 1 from public.applications a
                            where a.id = v_row.application_id and a.status = any (public.meeting_kept_statuses()))
           else public.meeting_relation_ok(v_row.organizer_id, v_row.invitee_id, v_row.application_id, public.meeting_kept_statuses())
      end);
    if v_notify then
      -- Un solo aviso sin leer por postulación.
      perform public.notify(v_row.invitee_id, 'meeting_cancelled',
        jsonb_build_object('company', v_row.company_name, 'title', left(old.title, 120)),
        'meeting_cancelled:' || coalesce(v_row.application_id::text, old.id::text));
    end if;
  end loop;
  return old;
end;
$$;

-- 3) La postulación se cierra (descartada, retirada, sin respuesta u oferta cerrada): las reuniones futuras se cancelan
-- sin avisar de nuevo (la persona ya recibe el aviso de la postulación), también las que había rechazado. Contratada no
-- cancela nada.
create or replace function public.applications_cancel_meetings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.meeting_invitations i
  set status = 'cancelled'
  where i.application_id = new.id
    and i.status in ('pending', 'accepted', 'declined')
    and exists (select 1 from public.calendar_events e where e.id = i.event_id and e.starts_at > now());
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Descarga de mis datos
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
    -- Reuniones a las que me invitaron y a las que invité. Quien fue invitado ve el título y el horario solo mientras la
    -- invitación sigue viva (los mismos filtros que my_invited_events): después, solo su respuesta. Sin enlaces ni notas ajenas.
    'meeting_invitations', coalesce((select jsonb_agg(jsonb_build_object(
                                       'as', case when i.invitee_id = (select auth.uid()) then 'invitee' else 'organizer' end,
                                       'status', i.status,
                                       'title', case when v.visible then e.title end,
                                       'starts_at', case when v.visible then e.starts_at end,
                                       'ends_at', case when v.visible then e.ends_at end,
                                       'organizer', i.organizer_name, 'company', i.company_name, 'invitee', i.invitee_name,
                                       'message', i.message, 'created_at', i.created_at, 'responded_at', i.responded_at) order by i.created_at)
                                     from public.meeting_invitations i
                                     left join public.calendar_events e on e.id = i.event_id
                                     cross join lateral (
                                       select e.id is not null and (
                                         i.organizer_id = (select auth.uid())
                                         or (i.status in ('pending', 'accepted')
                                             and public.meeting_relation_ok(i.organizer_id, i.invitee_id, i.application_id, public.meeting_kept_statuses()))
                                       ) as visible
                                     ) v
                                     where i.invitee_id = (select auth.uid()) or i.organizer_id = (select auth.uid())), '[]'::jsonb)
  );
$function$;
