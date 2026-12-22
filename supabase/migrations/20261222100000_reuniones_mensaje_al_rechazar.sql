-- Reuniones con invitación: al rechazar, la persona puede dejarle un mensaje (opcional) a quien la invitó.
--
-- El texto vive en una sola columna de la invitación y solo existe mientras la invitación está rechazada: si la persona
-- vuelve a aceptar, o la empresa cambia el horario y se le pide otra respuesta, o se cancela, el mensaje se borra (no
-- queda un motivo viejo colgado de otra situación). Lo lee únicamente quien organizó (la política de lectura ya existente
-- de meeting_invitations); la persona invitada no tiene cómo leer la tabla. El aviso a la empresa no copia el texto: solo
-- dice que hay un mensaje, así el dato personal queda en un único lugar.
--
-- Lo que NO hace, a propósito: no se borra si la persona bloquea después a la empresa, ni cuando una reunión ya pasada
-- queda rechazada y se cierra la postulación. La empresa ya lo recibió al rechazar y la invitación entera sigue siendo
-- suya mientras exista; se va con la reunión o con cualquiera de las dos cuentas. La descarga de datos lo incluye para
-- las dos partes (campo «reply»).

alter table public.meeting_invitations
  add column response_message text,
  add constraint meeting_invitations_response_message check (response_message is null or char_length(response_message) <= 500),
  add constraint meeting_invitations_response_message_declined check (response_message is null or status = 'declined');

-- La regla vale para cualquier camino que cambie el estado (la función de abajo y los disparadores de cambio de horario o cierre).
create function public.meeting_invitations_clear_response_message()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status <> 'declined' then
    new.response_message := null;
  end if;
  return new;
end;
$$;

revoke execute on function public.meeting_invitations_clear_response_message() from public, anon, authenticated;

create trigger meeting_invitations_clear_response_message
  before update of status on public.meeting_invitations
  for each row execute function public.meeting_invitations_clear_response_message();

-- La firma cambia (un parámetro más): se borra la vieja para que no queden dos.
drop function public.respond_to_invitation(uuid, boolean);

create function public.respond_to_invitation(p_invitation uuid, p_accept boolean, p_message text default null)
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
  -- Solo al rechazar; sin saltos de línea de Windows ni espacios o renglones vacíos en las puntas. Vacío es lo mismo que
  -- no escribir nada.
  v_message text := case when p_accept then null
                         else nullif(btrim(replace(coalesce(p_message, ''), E'\r\n', E'\n'), E' \t\r\n'), '') end;
begin
  if v_user is null or p_accept is null or public.is_suspended(v_user) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if char_length(v_message) > 500 then
    raise exception 'invalid_input' using errcode = 'P0001';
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
  -- Sin cambios: no se avisa dos veces ni se reescribe el mensaje. Una sola excepción: ya estaba rechazada sin mensaje (por
  -- ejemplo desde otra pantalla que seguía abierta) y ahora llega uno: se guarda esta única vez, para que no se pierda en
  -- silencio mientras la pantalla dice que salió bien.
  if v_inv.status = v_new then
    if v_new = 'declined' and v_message is not null and v_inv.response_message is null then
      update public.meeting_invitations set response_message = v_message where id = v_inv.id;
      perform public.notify(v_inv.organizer_id, 'meeting_response',
        jsonb_build_object('invitee', v_inv.invitee_name, 'accepted', false, 'title', left(v_event.title, 120), 'has_message', true),
        'meeting_response:' || v_inv.id::text);
    end if;
    return;
  end if;

  update public.meeting_invitations
  set status = v_new, responded_at = now(), response_message = v_message
  where id = v_inv.id;
  -- Los cambios de opinión mientras el aviso sigue sin leer se juntan en uno solo (y dicen lo último).
  perform public.notify(v_inv.organizer_id, 'meeting_response',
    jsonb_build_object('invitee', v_inv.invitee_name, 'accepted', p_accept, 'title', left(v_event.title, 120),
                       'has_message', v_message is not null),
    'meeting_response:' || v_inv.id::text);
end;
$$;

revoke execute on function public.respond_to_invitation(uuid, boolean, text) from public, anon;
grant execute on function public.respond_to_invitation(uuid, boolean, text) to authenticated;

-- La descarga de mis datos incluye lo que escribió quien rechazó (campo «reply»), tanto para la persona que lo escribió como
-- para quien lo recibió. Es la versión vigente de la función con ese único campo de más.
create or replace function public.export_my_data()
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
                                       'message', i.message, 'reply', i.response_message, 'created_at', i.created_at, 'responded_at', i.responded_at) order by i.created_at)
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
