-- Devolución al descartar (tanda 14): en vez de un motivo genérico, la empresa tilda qué priorizó para
-- el puesto (requisitos de la oferta, sugerencias del área y criterios comunes) y con eso se arma un
-- mensaje editable. Lo mismo al finalizar una búsqueda con el puesto cubierto, para todos los que
-- seguían en proceso.
--
-- Las funciones anteriores (change_application_status con motivo y end_job_search) quedan, para que
-- la migración pueda correr antes del deploy sin cortar a la versión que está en producción.

-- Hasta 5 textos cortos, sin vacíos (los requisitos de una oferta miden hasta 60).
create function public.short_labels(p_values text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select cardinality(p_values) <= 5
    and coalesce((select bool_and(char_length(v) between 1 and 60 and v = trim(v)) from unnest(p_values) v), true);
$$;

alter table public.applications
  add column feedback_skills text[] not null default '{}' check (public.short_labels(feedback_skills)),
  add column feedback_criteria text[] not null default '{}' check (
    cardinality(feedback_criteria) <= 5
    and feedback_criteria <@ array['experience', 'leadership', 'language', 'education', 'communication', 'industry',
                                   'location', 'salary', 'availability']::text[]
  );

comment on column public.applications.feedback_skills is 'Lo que la empresa priorizó (requisitos o habilidades), en el idioma de la oferta.';
comment on column public.applications.feedback_criteria is 'Criterios comunes que la empresa priorizó (claves fijas).';

-- Valida lo tildado: entre 1 y 5 en total, sin repetidos. Devuelve el error a lanzar, o null.
create function public.feedback_error(p_skills text[], p_criteria text[])
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when cardinality(coalesce(p_skills, '{}')) + cardinality(coalesce(p_criteria, '{}')) not between 1 and 5 then 'feedback_required'
    when not public.short_labels(coalesce(p_skills, '{}')) then 'invalid_feedback'
    when cardinality(coalesce(p_skills, '{}')) <> cardinality(public.distinct_options(coalesce(p_skills, '{}'))) then 'invalid_feedback'
    when cardinality(coalesce(p_criteria, '{}')) <> cardinality(public.distinct_options(coalesce(p_criteria, '{}'))) then 'invalid_feedback'
    when not coalesce(p_criteria, '{}') <@ array['experience', 'leadership', 'language', 'education', 'communication', 'industry',
                                                'location', 'salary', 'availability']::text[] then 'invalid_feedback'
  end;
$$;

-- Descartar a una persona con la devolución: qué se priorizó (obligatorio) y el mensaje.
create function public.reject_application(
  p_application_id uuid,
  p_message text,
  p_skills text[],
  p_criteria text[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_application public.applications%rowtype;
  v_job public.jobs%rowtype;
  v_company_name text;
  v_email text;
  v_locale public.app_locale;
  v_message text := nullif(trim(coalesce(p_message, '')), '');
  v_error text := public.feedback_error(p_skills, p_criteria);
begin
  select a.* into v_application from public.applications a where a.id = p_application_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  select j.* into v_job from public.jobs j where j.id = v_application.job_id;
  if v_job.company_id is distinct from public.my_company_id() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if v_application.status not in ('received', 'viewed', 'in_review', 'shortlisted', 'interview') then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  if v_error is not null then
    raise exception '%', v_error using errcode = 'P0001';
  end if;
  if char_length(v_message) > 1000 then
    raise exception 'message_too_long' using errcode = 'P0001';
  end if;

  update public.applications
  set status = 'rejected',
      status_changed_at = now(),
      viewed_at = coalesce(viewed_at, now()),
      first_response_at = coalesce(first_response_at, now()),
      closed_at = now(),
      rejection_message = v_message,
      rejection_reason = null,
      feedback_skills = coalesce(p_skills, '{}'),
      feedback_criteria = coalesce(p_criteria, '{}')
  where id = p_application_id;

  insert into public.application_events (application_id, from_status, to_status, actor_type, actor_id)
  values (p_application_id, v_application.status, 'rejected', 'recruiter', (select auth.uid()));

  select u.email, p.locale into v_email, v_locale
  from auth.users u join public.profiles p on p.id = u.id
  where u.id = v_application.candidate_id;
  select c.name into v_company_name from public.companies c where c.id = v_job.company_id;

  if v_email is not null then
    perform public.enqueue_email(
      v_email,
      v_application.candidate_id,
      'application_status',
      v_locale,
      jsonb_build_object(
        'jobTitle', v_job.title,
        'companyName', v_company_name,
        'status', 'rejected',
        'message', v_message,
        'skills', to_jsonb(coalesce(p_skills, '{}')),
        'criteria', to_jsonb(coalesce(p_criteria, '{}'))
      ),
      'status:' || p_application_id || ':rejected'
    );
  end if;
end;
$$;

revoke execute on function public.reject_application(uuid, text, text[], text[]) from public, anon;
grant execute on function public.reject_application(uuid, text, text[], text[]) to authenticated;

-- Cerrar las postulaciones abiertas ahora también puede llevar la devolución (la misma para todas).
drop function public.close_open_applications(uuid, public.search_end_reason);

create function public.close_open_applications(
  p_job_id uuid,
  p_reason public.search_end_reason,
  p_message text default null,
  p_skills text[] default '{}',
  p_criteria text[] default '{}'
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.jobs%rowtype;
  v_company_name text;
  v_application record;
  v_count integer := 0;
  v_message text := nullif(trim(coalesce(p_message, '')), '');
begin
  select * into v_job from public.jobs where id = p_job_id;
  select c.name into v_company_name from public.companies c where c.id = v_job.company_id;
  for v_application in
    select a.id, a.status, a.candidate_id, u.email, p.locale
    from public.applications a
    join auth.users u on u.id = a.candidate_id
    join public.profiles p on p.id = a.candidate_id
    where a.job_id = p_job_id and a.status in ('received', 'viewed', 'in_review', 'shortlisted', 'interview')
    for update of a
  loop
    update public.applications
    set status = 'job_closed', status_changed_at = now(), closed_at = now(),
        rejection_message = v_message,
        feedback_skills = coalesce(p_skills, '{}'),
        feedback_criteria = coalesce(p_criteria, '{}')
    where id = v_application.id;
    insert into public.application_events (application_id, from_status, to_status, actor_type, actor_id)
    values (v_application.id, v_application.status, 'job_closed', 'system', (select auth.uid()));
    if v_application.email is not null then
      perform public.enqueue_email(
        v_application.email,
        v_application.candidate_id,
        'application_status',
        v_application.locale,
        jsonb_build_object(
          'jobTitle', v_job.title,
          'companyName', v_company_name,
          'status', 'job_closed',
          'endReason', p_reason,
          'message', v_message,
          'skills', to_jsonb(coalesce(p_skills, '{}')),
          'criteria', to_jsonb(coalesce(p_criteria, '{}'))
        ),
        'status:' || v_application.id || ':job_closed'
      );
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke execute on function public.close_open_applications(uuid, public.search_end_reason, text, text[], text[]) from public, anon, authenticated;

-- "Finalizar búsqueda" con devolución. Si se cubrió el puesto y había gente en proceso, pide qué se
-- priorizó (1 a 5); si se canceló, solo el mensaje. Devuelve cuántas postulaciones se cerraron.
create function public.finish_job_search(
  p_job_id uuid,
  p_reason public.search_end_reason,
  p_message text,
  p_skills text[],
  p_criteria text[]
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.jobs%rowtype;
  v_closed integer;
  v_error text;
begin
  select * into v_job from public.jobs where id = p_job_id and deleted_at is null for update;
  if not found or not public.can_edit_job(p_job_id) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if p_reason is null then
    raise exception 'reason_required' using errcode = 'P0001';
  end if;
  if v_job.ended_at is not null or v_job.status not in ('published', 'closed') then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  if char_length(trim(coalesce(p_message, ''))) > 1000 then
    raise exception 'message_too_long' using errcode = 'P0001';
  end if;
  if p_reason = 'cancelled' then
    -- Cancelar no es sobre las personas: no lleva criterios.
    if cardinality(coalesce(p_skills, '{}')) + cardinality(coalesce(p_criteria, '{}')) > 0 then
      raise exception 'invalid_feedback' using errcode = 'P0001';
    end if;
  elsif exists (select 1 from public.applications
                where job_id = p_job_id and status in ('received', 'viewed', 'in_review', 'shortlisted', 'interview')) then
    v_error := public.feedback_error(p_skills, p_criteria);
    if v_error is not null then
      raise exception '%', v_error using errcode = 'P0001';
    end if;
  end if;

  update public.jobs set status = 'ended', ended_at = now(), end_reason = p_reason where id = p_job_id;
  v_closed := public.close_open_applications(
    p_job_id, p_reason, p_message,
    case when p_reason = 'filled' then p_skills else '{}' end,
    case when p_reason = 'filled' then p_criteria else '{}' end
  );
  perform public.write_audit_log('job.ended', 'job', p_job_id::text, jsonb_build_object('title', v_job.title, 'reason', p_reason, 'closed', v_closed));
  return v_closed;
end;
$$;

revoke execute on function public.finish_job_search(uuid, public.search_end_reason, text, text[], text[]) from public, anon;
grant execute on function public.finish_job_search(uuid, public.search_end_reason, text, text[], text[]) to authenticated;
