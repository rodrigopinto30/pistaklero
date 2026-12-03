-- Descartar a alguien pide un motivo (obligatorio) de una lista corta: es la devolución mínima que
-- recibe la persona, en su línea de tiempo y en el email. El mensaje sigue siendo opcional.
create type public.rejection_reason as enum (
  'experience',    -- buscan más experiencia
  'skills',        -- buscan otras habilidades o tecnologías
  'other_profile', -- avanzaron con perfiles más cercanos
  'location',      -- no coincide la ubicación o la modalidad
  'salary',        -- no coinciden las expectativas salariales
  'filled'         -- el puesto ya se cubrió
);

alter table public.applications add column rejection_reason public.rejection_reason;

drop function public.change_application_status(uuid, public.application_status, text);

create function public.change_application_status(
  p_application_id uuid,
  p_to public.application_status,
  p_message text default null,
  p_reason public.rejection_reason default null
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
begin
  select a.* into v_application from public.applications a where a.id = p_application_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  select j.* into v_job from public.jobs j where j.id = v_application.job_id;
  if v_job.company_id is distinct from public.my_company_id() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  -- "Vista" la marca el sistema; "Sin respuesta", el anti-ghosting; "Retirada", la candidata.
  if not (
    (v_application.status in ('received', 'viewed', 'in_review') and p_to in ('shortlisted', 'interview', 'hired', 'rejected'))
    or (v_application.status = 'shortlisted' and p_to in ('interview', 'hired', 'rejected'))
    or (v_application.status = 'interview' and p_to in ('hired', 'rejected'))
  ) then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  -- Descartar pide siempre un motivo: es la devolución mínima que recibe la persona.
  if p_to = 'rejected' and p_reason is null then
    raise exception 'reason_required' using errcode = 'P0001';
  end if;
  if char_length(v_message) > 1000 then
    raise exception 'message_too_long' using errcode = 'P0001';
  end if;

  update public.applications
  set status = p_to,
      status_changed_at = now(),
      viewed_at = coalesce(viewed_at, now()),
      first_response_at = coalesce(first_response_at, now()),
      closed_at = case when p_to in ('hired', 'rejected') then now() end,
      rejection_message = case when p_to = 'rejected' then v_message end,
      rejection_reason = case when p_to = 'rejected' then p_reason end
  where id = p_application_id;

  insert into public.application_events (application_id, from_status, to_status, actor_type, actor_id)
  values (p_application_id, v_application.status, p_to, 'recruiter', (select auth.uid()));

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
        'status', p_to,
        'message', case when p_to = 'rejected' then v_message end,
        'reason', case when p_to = 'rejected' then p_reason end
      ),
      'status:' || p_application_id || ':' || p_to
    );
  end if;
end;
$$;

revoke execute on function public.change_application_status(uuid, public.application_status, text, public.rejection_reason) from public, anon;
grant execute on function public.change_application_status(uuid, public.application_status, text, public.rejection_reason) to authenticated;
