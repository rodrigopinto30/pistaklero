-- Finalizar la búsqueda (tanda 10): distinto de pausar.
-- - Pausar (status 'closed'): se puede volver a publicar; las postulaciones siguen abiertas.
-- - Finalizar (status 'ended'): definitivo. Se elige si se cubrió el puesto o se canceló, y las
--   postulaciones abiertas pasan a "Búsqueda finalizada" con aviso y email en el momento, en vez de
--   esperar 30 días al "Sin respuesta". Eliminar una oferta también finaliza su búsqueda.

create type public.search_end_reason as enum ('filled', 'cancelled');

alter table public.jobs
  add column ended_at timestamptz,
  add column end_reason public.search_end_reason;

-- Una búsqueda finalizada no se reabre: ni la empresa ni una moderación que la restaure la vuelven a publicar.
create function public.keep_job_ended()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.ended_at is not null then
    new.ended_at := old.ended_at;
    new.end_reason := old.end_reason;
  end if;
  if new.ended_at is not null and new.status in ('published', 'closed') then
    new.status := 'ended';
  end if;
  return new;
end;
$$;

create trigger jobs_keep_ended before update on public.jobs
  for each row execute function public.keep_job_ended();

-- Quien se postuló sigue viendo la oferta (pausada o finalizada) en su historial, con su título.
create function public.applied_to_job(p_job_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.applications where job_id = p_job_id and candidate_id = (select auth.uid()));
$$;

-- También anon: la regla de lectura de ofertas la evalúa para todos (sin sesión devuelve false).
revoke execute on function public.applied_to_job(uuid) from public;
grant execute on function public.applied_to_job(uuid) to anon, authenticated;

drop policy "jobs: públicas, de mi empresa o admin" on public.jobs;
create policy "jobs: públicas, de mi empresa, de mis postulaciones o admin" on public.jobs
  for select to anon, authenticated
  using (
    (select public.is_job_public(jobs))
    or (company_id = (select public.my_company_id()) and deleted_at is null)
    or (deleted_at is null and status <> 'draft' and (select public.applied_to_job(id)))
    or (select public.is_admin())
  );

-- Cierra las postulaciones que seguían abiertas de una oferta: pasan a "Búsqueda finalizada", con
-- su historial, el aviso en la campana (por el trigger de eventos) y el email.
create function public.close_open_applications(p_job_id uuid, p_reason public.search_end_reason)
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
    set status = 'job_closed', status_changed_at = now(), closed_at = now()
    where id = v_application.id;
    insert into public.application_events (application_id, from_status, to_status, actor_type, actor_id)
    values (v_application.id, v_application.status, 'job_closed', 'system', (select auth.uid()));
    if v_application.email is not null then
      perform public.enqueue_email(
        v_application.email,
        v_application.candidate_id,
        'application_status',
        v_application.locale,
        jsonb_build_object('jobTitle', v_job.title, 'companyName', v_company_name, 'status', 'job_closed', 'endReason', p_reason),
        'status:' || v_application.id || ':job_closed'
      );
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke execute on function public.close_open_applications(uuid, public.search_end_reason) from public, anon, authenticated;

-- "Finalizar búsqueda": la empresa dice si cubrió el puesto o la canceló. Devuelve cuántas
-- postulaciones se cerraron.
create function public.end_job_search(p_job_id uuid, p_reason public.search_end_reason)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.jobs%rowtype;
  v_closed integer;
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
  update public.jobs set status = 'ended', ended_at = now(), end_reason = p_reason where id = p_job_id;
  v_closed := public.close_open_applications(p_job_id, p_reason);
  perform public.write_audit_log('job.ended', 'job', p_job_id::text, jsonb_build_object('title', v_job.title, 'reason', p_reason, 'closed', v_closed));
  return v_closed;
end;
$$;

revoke execute on function public.end_job_search(uuid, public.search_end_reason) from public, anon;
grant execute on function public.end_job_search(uuid, public.search_end_reason) to authenticated;

-- Eliminar una oferta también finaliza su búsqueda (como cancelada): nadie queda esperando.
create or replace function public.delete_my_job(p_job_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.jobs%rowtype;
begin
  select * into v_job from public.jobs where id = p_job_id and deleted_at is null;
  if not found or not public.can_edit_job(p_job_id) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if v_job.status = 'draft' and not exists (select 1 from public.applications where job_id = p_job_id) then
    delete from public.jobs where id = p_job_id;
  else
    update public.jobs
    set deleted_at = now(),
        status = case when status in ('published', 'closed') then 'ended'::public.job_status else status end,
        ended_at = coalesce(ended_at, now()),
        end_reason = coalesce(end_reason, 'cancelled')
    where id = p_job_id;
    perform public.close_open_applications(p_job_id, 'cancelled');
  end if;
  perform public.write_audit_log('job.deleted', 'job', p_job_id::text, jsonb_build_object('title', v_job.title));
end;
$$;

-- El aviso aparte queda solo para la pausa: al finalizar o eliminar, cada postulación avisa sola
-- con su nuevo estado ("Búsqueda finalizada").
create or replace function public.notify_applicants_job_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company text;
  v_application record;
begin
  if not (old.status = 'published' and new.status = 'closed' and new.deleted_at is null) then
    return null;
  end if;
  select name into v_company from public.companies where id = new.company_id;
  for v_application in
    select candidate_id from public.applications
    where job_id = new.id and status in ('received', 'viewed', 'in_review', 'shortlisted', 'interview')
  loop
    perform public.notify(v_application.candidate_id, 'job_paused',
      jsonb_build_object('job_title', new.title, 'company', v_company, 'job_slug', new.slug));
  end loop;
  return null;
end;
$$;

-- "Mis ofertas" puede filtrar las finalizadas.
create or replace function public.company_job_stats(
  p_query text default null,
  p_status text default null,
  p_creator uuid default null,
  p_mode public.work_mode default null,
  p_sort text default 'recent',
  p_limit int default 20,
  p_offset int default 0,
  p_job_id uuid default null
)
returns table (
  id uuid, slug text, title text, status public.job_status, work_mode public.work_mode,
  seniority public.seniority, created_at timestamptz, published_at timestamptz, valid_through timestamptz,
  created_by uuid, creator_name text, external boolean, views bigint, views_7d bigint,
  applications bigint, by_status jsonb, external_clicks bigint, total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_company uuid := public.my_company_id();
  v_needle text := public.like_needle(p_query);
begin
  if v_company is null then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  return query
  with base as (
    select j.*,
      (select count(*) from public.applications a where a.job_id = j.id) as apps
    from public.jobs j
    where j.company_id = v_company and j.deleted_at is null
      and (v_needle is null or lower(extensions.unaccent(j.title)) like '%' || v_needle || '%')
      and (p_status is null
        or (p_status = 'active' and j.status = 'published' and j.valid_through > now())
        or (p_status = 'expired' and j.status = 'published' and j.valid_through <= now())
        or (p_status in ('draft', 'closed', 'hidden', 'ended') and j.status::text = p_status))
      and (p_creator is null or j.created_by = p_creator)
      and (p_mode is null or j.work_mode = p_mode)
      and (p_job_id is null or j.id = p_job_id)
  )
  select b.id, b.slug::text, b.title, b.status, b.work_mode, b.seniority, b.created_at, b.published_at,
    b.valid_through, b.created_by, pe.full_name, (b.external_url is not null),
    coalesce((select sum(v.views) from public.job_view_days v where v.job_id = b.id), 0)::bigint,
    coalesce((select sum(v.views) from public.job_view_days v
              where v.job_id = b.id and v.day > (now() at time zone 'utc')::date - 7), 0)::bigint,
    b.apps,
    coalesce((select jsonb_object_agg(s.status, s.n)
              from (select a.status, count(*) as n from public.applications a where a.job_id = b.id group by a.status) s),
             '{}'::jsonb),
    (select count(*) from public.external_apply_clicks c where c.job_id = b.id),
    count(*) over ()
  from base b
  left join public.people pe on pe.user_id = b.created_by
  order by
    case when p_sort = 'applications' then b.apps end desc nulls last,
    b.created_at desc,
    b.id
  limit least(greatest(p_limit, 1), 50)
  offset greatest(p_offset, 0);
end;
$$;
