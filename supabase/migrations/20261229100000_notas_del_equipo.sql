-- Notas y calificación del equipo sobre cada postulante (tanda «notas del equipo»).
--
-- Quienes integran la empresa dejan notas de texto y una calificación de 1 a 5 (con puntaje opcional por requisito)
-- sobre cada postulación, y ven las de sus compañeros con nombre y fecha. La persona postulada NO accede a nada de esto:
-- ni en la app, ni por la API, ni en la descarga de sus datos.
--
-- Diseño: dos tablas cerradas (sin políticas ni permisos para las cuentas) y acceso solo por funciones `security definer`
-- que aplican UNA regla de permiso (`can_use_team_notes`). Quién no la cumple recibe siempre `not_found`, sin decir por qué
-- (así no se revela un bloqueo ni un retiro). La regla se evalúa en cada pedido y no modifica filas: si la persona
-- desbloquea a la empresa, lo escrito vuelve solo.
--
-- Despliegue: aditiva. La migración corre ANTES del push (el código nuevo la necesita). `export_my_data` conserva su firma.
-- Volver atrás: revertir el código; las tablas pueden quedar sin uso (borrarlas pierde lo escrito).

-- 1) Tablas ---------------------------------------------------------------------------------------------------------

create table public.applicant_notes (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  -- Si la cuenta se borra, la nota queda en la empresa sin nombre («Alguien que ya no está en el equipo»).
  author_id uuid references public.profiles (id) on delete set null,
  body text not null check (char_length(body) <= 1000 and char_length(btrim(body, E' \t\r\n')) >= 1),
  created_at timestamptz not null default now()
);

create index applicant_notes_application_idx on public.applicant_notes (application_id, created_at desc);
create index applicant_notes_author_idx on public.applicant_notes (author_id, created_at desc);
create index applicant_notes_created_idx on public.applicant_notes (created_at);

-- Puntajes por requisito: [{"name": "Python", "score": 4}, …]. `jsonb` deja pasar decimales, números escritos como
-- texto y nombres repetidos, así que la forma se comprueba acá (la app lo vuelve a comprobar antes).
create function public.applicant_criteria_valid(p_criteria jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_criteria is not null
    and jsonb_typeof(p_criteria) = 'array'
    and jsonb_array_length(p_criteria) <= 15
    and not exists (
      select 1 from jsonb_array_elements(p_criteria) e
      where case
        when jsonb_typeof(e) <> 'object' then true
        when (select count(*) from jsonb_object_keys(e)) <> 2 or not (e ? 'name') or not (e ? 'score') then true
        when jsonb_typeof(e -> 'name') <> 'string' or jsonb_typeof(e -> 'score') <> 'number' then true
        when char_length(e ->> 'name') not between 1 and 60 or (e ->> 'name') <> btrim(e ->> 'name') then true
        else (e ->> 'score')::numeric <> trunc((e ->> 'score')::numeric) or (e ->> 'score')::numeric not between 1 and 5
      end
    )
    and (select count(distinct e ->> 'name') from jsonb_array_elements(p_criteria) e) = jsonb_array_length(p_criteria);
$$;

create table public.applicant_evaluations (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null,
  -- 1 Decididamente no · 2 No · 3 Con dudas · 4 Sí · 5 Decididamente sí. Se guarda el número, nunca el nombre.
  rating smallint not null check (rating between 1 and 5),
  criteria jsonb not null default '[]'::jsonb check (public.applicant_criteria_valid(criteria)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (application_id, author_id)
);

-- Por autor: la descarga de datos y el `set null` al borrar una cuenta buscan por esa columna. (Por postulación ya cubre la
-- restricción única.)
create index applicant_evaluations_author_idx on public.applicant_evaluations (author_id);

alter table public.applicant_notes enable row level security;
alter table public.applicant_evaluations enable row level security;
revoke all on public.applicant_notes from anon, authenticated;
revoke all on public.applicant_evaluations from anon, authenticated;
grant all on public.applicant_notes to service_role;
grant all on public.applicant_evaluations to service_role;

-- 2) Topes de notas -------------------------------------------------------------------------------------------------
-- 100 por postulación, 100 por cuenta cada 24 horas y 5000 por día en todo el sitio (para que nadie llene la base con
-- cuentas descartables). Como el calendario: un alta por vez para la misma postulación y la misma cuenta. El tope de todo el
-- sitio se cuenta sin candado: dos altas a la par pueden pasarse por una, y no importa.
create function public.applicant_notes_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('applicant_notes:application:' || new.application_id::text, 0));
  if new.author_id is not null then
    perform pg_advisory_xact_lock(hashtextextended('applicant_notes:author:' || new.author_id::text, 0));
  end if;
  if (select count(*) from public.applicant_notes where application_id = new.application_id) >= 100
     or (new.author_id is not null
         and (select count(*) from public.applicant_notes where author_id = new.author_id and created_at > now() - interval '24 hours') >= 100)
     or (select count(*) from public.applicant_notes where created_at > now() - interval '24 hours') >= 5000 then
    raise exception 'limit_reached' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke execute on function public.applicant_notes_limit() from public, anon, authenticated;

create trigger applicant_notes_limit before insert on public.applicant_notes
  for each row execute function public.applicant_notes_limit();

-- 3) La regla de permiso ---------------------------------------------------------------------------------------------
-- Interna: ninguna cuenta la llama; solo las funciones de abajo. Exige que quien pregunta sea del equipo de la empresa
-- dueña de la oferta (`my_company_id()` ya excluye a las cuentas suspendidas y da la empresa oficial al admin), que la oferta
-- no esté eliminada ni sea de empresa externa, que la empresa esté activa, que la postulación no esté retirada y que la
-- persona no haya bloqueado a la empresa.
create function public.can_use_team_notes(p_application_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.my_company_id() is not null
    and exists (
      select 1
      from public.applications a
      join public.jobs j on j.id = a.job_id
      join public.companies c on c.id = j.company_id
      where a.id = p_application_id
        and j.company_id = public.my_company_id()
        and j.deleted_at is null
        and not j.external_employer
        and c.status = 'active'
        and a.status <> 'withdrawn'
        and not exists (
          select 1 from public.candidate_blocked_companies b
          where b.candidate_id = a.candidate_id and b.company_id = j.company_id
        )
    );
$$;

revoke execute on function public.can_use_team_notes(uuid) from public, anon, authenticated;

-- 4) Funciones para la app -------------------------------------------------------------------------------------------

-- Una fila por postulación de la oferta donde corresponde mostrar el botón (aunque no tenga notas): así la página no
-- necesita saber de bloqueos ni de retiros.
create function public.applicant_team_summary(p_job_id uuid)
returns table (application_id uuid, notes_count integer, level_counts integer[], my_rating smallint)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id,
         (select count(*)::int from public.applicant_notes n where n.application_id = a.id),
         array[coalesce(ev.c1, 0), coalesce(ev.c2, 0), coalesce(ev.c3, 0), coalesce(ev.c4, 0), coalesce(ev.c5, 0)],
         (select e.rating from public.applicant_evaluations e where e.application_id = a.id and e.author_id = (select auth.uid()))
  from public.applications a
  left join lateral (
    select count(*) filter (where e.rating = 1)::int as c1, count(*) filter (where e.rating = 2)::int as c2,
           count(*) filter (where e.rating = 3)::int as c3, count(*) filter (where e.rating = 4)::int as c4,
           count(*) filter (where e.rating = 5)::int as c5
    from public.applicant_evaluations e where e.application_id = a.id
  ) ev on true
  where a.job_id = p_job_id
    and public.can_use_team_notes(a.id)
  order by a.created_at
  limit 1000;
$$;

-- El detalle de una postulación: todas las notas y calificaciones con su autor (también las de quien todavía no calificó,
-- y las de quien ya no está en el equipo), y si quien pide puede borrar cada nota.
create function public.applicant_team_feedback(p_application_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_owner boolean;
begin
  if v_uid is null or not public.can_use_team_notes(p_application_id) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  v_owner := public.is_company_owner();
  return jsonb_build_object(
    'notes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', n.id, 'body', n.body, 'created_at', n.created_at, 'author', pe.full_name,
        'mine', coalesce(n.author_id = v_uid, false), 'can_delete', coalesce(n.author_id = v_uid, false) or v_owner
      ) order by n.created_at desc)
      from public.applicant_notes n left join public.people pe on pe.user_id = n.author_id
      where n.application_id = p_application_id
    ), '[]'::jsonb),
    'evaluations', coalesce((
      select jsonb_agg(jsonb_build_object(
        'rating', e.rating, 'criteria', e.criteria, 'updated_at', e.updated_at, 'author', pe.full_name,
        'mine', coalesce(e.author_id = v_uid, false)
      ) order by e.updated_at desc)
      from public.applicant_evaluations e left join public.people pe on pe.user_id = e.author_id
      where e.application_id = p_application_id
    ), '[]'::jsonb)
  );
end;
$$;

create function public.add_applicant_note(p_application_id uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_body text := btrim(replace(replace(coalesce(p_body, ''), E'\r\n', E'\n'), E'\r', E'\n'), E' \t\n');
  v_id uuid;
begin
  if v_uid is null or not public.can_use_team_notes(p_application_id) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if char_length(v_body) not between 1 and 1000 then
    raise exception 'invalid_note' using errcode = 'P0001';
  end if;
  insert into public.applicant_notes (application_id, author_id, body) values (p_application_id, v_uid, v_body) returning id into v_id;
  return v_id;
end;
$$;

-- La propia, o cualquiera de la empresa si quien pide es owner. El borrado de un owner sobre una nota ajena queda en el
-- registro de auditoría, sin el texto ni el nombre de la persona postulada.
create function public.delete_applicant_note(p_note_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_application uuid;
  v_author uuid;
begin
  select n.application_id, n.author_id into v_application, v_author from public.applicant_notes n where n.id = p_note_id;
  if v_uid is null or not found or not public.can_use_team_notes(v_application) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if v_author is distinct from v_uid and not public.is_company_owner() then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  delete from public.applicant_notes where id = p_note_id;
  if v_author is distinct from v_uid then
    perform public.write_audit_log('applicant_note.delete_by_owner', 'applicant_note', p_note_id::text,
      jsonb_build_object('application_id', v_application));
  end if;
end;
$$;

-- Crea o reemplaza la calificación propia. Sin nivel general no se guardan puntajes. Cada puntaje es de un requisito actual
-- de la oferta o ya estaba en la calificación propia (así se sigue viendo uno que la empresa quitó después).
create function public.save_applicant_evaluation(p_application_id uuid, p_rating integer, p_criteria jsonb default '[]'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_job uuid;
  v_previous jsonb;
  v_criteria jsonb;
begin
  if v_uid is null or not public.can_use_team_notes(p_application_id) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'invalid_rating' using errcode = 'P0001';
  end if;
  if not public.applicant_criteria_valid(coalesce(p_criteria, '[]'::jsonb)) then
    raise exception 'invalid_criteria' using errcode = 'P0001';
  end if;

  select a.job_id into v_job from public.applications a where a.id = p_application_id;
  select e.criteria into v_previous from public.applicant_evaluations e where e.application_id = p_application_id and e.author_id = v_uid;

  if exists (
    select 1 from jsonb_array_elements(coalesce(p_criteria, '[]'::jsonb)) c
    where not exists (select 1 from public.job_requirements r where r.job_id = v_job and r.name = c ->> 'name')
      and not exists (select 1 from jsonb_array_elements(coalesce(v_previous, '[]'::jsonb)) o where o ->> 'name' = c ->> 'name')
  ) then
    raise exception 'invalid_criteria' using errcode = 'P0001';
  end if;

  -- Se guarda siempre un entero (3.0 queda 3).
  select coalesce(jsonb_agg(jsonb_build_object('name', o.c ->> 'name', 'score', ((o.c ->> 'score')::numeric)::int) order by o.ord), '[]'::jsonb)
    into v_criteria
    from jsonb_array_elements(coalesce(p_criteria, '[]'::jsonb)) with ordinality as o(c, ord);

  insert into public.applicant_evaluations (application_id, author_id, rating, criteria)
  values (p_application_id, v_uid, p_rating, v_criteria)
  on conflict (application_id, author_id) do update set rating = excluded.rating, criteria = excluded.criteria, updated_at = now();
end;
$$;

create function public.delete_applicant_evaluation(p_application_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not public.can_use_team_notes(p_application_id) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  delete from public.applicant_evaluations where application_id = p_application_id and author_id = v_uid;
end;
$$;

revoke execute on function public.applicant_team_summary(uuid) from public, anon;
revoke execute on function public.applicant_team_feedback(uuid) from public, anon;
revoke execute on function public.add_applicant_note(uuid, text) from public, anon;
revoke execute on function public.delete_applicant_note(uuid) from public, anon;
revoke execute on function public.save_applicant_evaluation(uuid, integer, jsonb) from public, anon;
revoke execute on function public.delete_applicant_evaluation(uuid) from public, anon;
grant execute on function public.applicant_team_summary(uuid) to authenticated, service_role;
grant execute on function public.applicant_team_feedback(uuid) to authenticated, service_role;
grant execute on function public.add_applicant_note(uuid, text) to authenticated, service_role;
grant execute on function public.delete_applicant_note(uuid) to authenticated, service_role;
grant execute on function public.save_applicant_evaluation(uuid, integer, jsonb) to authenticated, service_role;
grant execute on function public.delete_applicant_evaluation(uuid) to authenticated, service_role;

-- 5) Si la empresa se queda sin integrantes, se borra lo que el equipo escribió ------------------------------------------
-- Una empresa sin integrantes queda sin reclamar y otra persona puede reclamarla con sus ofertas: no hereda opiniones
-- sobre personas.
create function public.clear_team_notes_when_empty()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.company_members where company_id = old.company_id) then
    delete from public.applicant_notes n using public.applications a, public.jobs j
      where n.application_id = a.id and a.job_id = j.id and j.company_id = old.company_id;
    delete from public.applicant_evaluations e using public.applications a, public.jobs j
      where e.application_id = a.id and a.job_id = j.id and j.company_id = old.company_id;
  end if;
  return old;
end;
$$;

revoke execute on function public.clear_team_notes_when_empty() from public, anon, authenticated;

create trigger company_members_clear_team_notes after delete on public.company_members
  for each row execute function public.clear_team_notes_when_empty();

-- 6) La descarga de mis datos -------------------------------------------------------------------------------------------
-- Es la versión vigente de la función (20261222100000) con dos campos de más: lo que la propia cuenta escribió.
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
                                     where i.invitee_id = (select auth.uid()) or i.organizer_id = (select auth.uid())), '[]'::jsonb),
    -- Notas internas y calificaciones que ESTA cuenta escribió sobre postulantes, solo mientras la regla de permiso le deje
    -- verlas (si ya no está en la empresa o la persona se retiró o la bloqueó, no entran). Sin el nombre de la persona
    -- postulada. A la persona postulada no se le agrega nada: no ve lo que escribieron sobre ella.
    'team_notes', coalesce((select jsonb_agg(jsonb_build_object('company', co.name, 'job', j.title, 'text', n.body, 'at', n.created_at) order by n.created_at)
                            from public.applicant_notes n
                            join public.applications a on a.id = n.application_id
                            join public.jobs j on j.id = a.job_id
                            join public.companies co on co.id = j.company_id
                            where n.author_id = (select auth.uid()) and public.can_use_team_notes(a.id)), '[]'::jsonb),
    'team_evaluations', coalesce((select jsonb_agg(jsonb_build_object('company', co.name, 'job', j.title, 'rating', e.rating, 'criteria', e.criteria, 'at', e.updated_at) order by e.updated_at)
                                  from public.applicant_evaluations e
                                  join public.applications a on a.id = e.application_id
                                  join public.jobs j on j.id = a.job_id
                                  join public.companies co on co.id = j.company_id
                                  where e.author_id = (select auth.uid()) and public.can_use_team_notes(a.id)), '[]'::jsonb)
  );
$function$;
