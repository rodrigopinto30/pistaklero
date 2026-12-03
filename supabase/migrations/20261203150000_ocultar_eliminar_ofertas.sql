-- Desde las tarjetas de sus ofertas, una empresa puede ocultarlas (pausarlas) o eliminarlas (tanda 8).
-- - Ocultar: pasa de publicada a cerrada; se puede volver a mostrar.
-- - Eliminar: la oferta se archiva (deleted_at) y desaparece del sitio, también para la empresa. Las
--   postulaciones quedan: cada postulante la ve como "oferta que ya no está". Un borrador sin
--   postulaciones se borra de verdad.
-- - En los dos casos se avisa a quienes se postularon (y siguen en carrera).

alter type public.notification_kind add value if not exists 'job_paused';
alter type public.notification_kind add value if not exists 'job_removed';

alter table public.jobs add column deleted_at timestamptz;

drop policy "jobs: públicas, de mi empresa o admin" on public.jobs;
create policy "jobs: públicas, de mi empresa o admin" on public.jobs
  for select to anon, authenticated
  using (
    (select public.is_job_public(jobs))
    or (company_id = (select public.my_company_id()) and deleted_at is null)
    or (select public.is_admin())
  );

drop policy "jobs: las editan los miembros o el admin" on public.jobs;
create policy "jobs: las editan los miembros o el admin" on public.jobs
  for update to authenticated
  using ((source = 'native' and company_id = (select public.my_company_id()) and deleted_at is null) or (select public.is_admin()))
  with check ((source = 'native' and company_id = (select public.my_company_id())) or (select public.is_admin()));

-- Una oferta eliminada no se muestra como pública aunque haya quedado publicada.
create or replace function public.is_job_public(p_job public.jobs)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_job.status = 'published'
    and p_job.deleted_at is null
    and p_job.valid_through > now()
    and exists (select 1 from public.companies c where c.id = p_job.company_id and c.status <> 'suspended');
$$;

-- "Mis ofertas" no muestra las eliminadas.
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
        or (p_status in ('draft', 'closed', 'hidden') and j.status::text = p_status))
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

-- Eliminar una oferta propia.
create function public.delete_my_job(p_job_id uuid)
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
    set deleted_at = now(), status = case when status = 'published' then 'closed'::public.job_status else status end
    where id = p_job_id;
  end if;
  perform public.write_audit_log('job.deleted', 'job', p_job_id::text, jsonb_build_object('title', v_job.title));
end;
$$;

revoke execute on function public.delete_my_job(uuid) from public, anon;
grant execute on function public.delete_my_job(uuid) to authenticated;

-- El aviso a quienes se postularon (y siguen en carrera) cuando la oferta se pausa o se elimina.
create function public.notify_applicants_job_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind public.notification_kind;
  v_company text;
  v_application record;
begin
  if new.deleted_at is not null and old.deleted_at is null then
    v_kind := 'job_removed';
  elsif old.status = 'published' and new.status = 'closed' and new.deleted_at is null then
    v_kind := 'job_paused';
  else
    return null;
  end if;

  select name into v_company from public.companies where id = new.company_id;
  for v_application in
    select candidate_id from public.applications
    where job_id = new.id and status not in ('withdrawn', 'rejected', 'hired')
  loop
    perform public.notify(v_application.candidate_id, v_kind,
      jsonb_build_object('job_title', new.title, 'company', v_company, 'job_slug', new.slug));
  end loop;
  return null;
end;
$$;

revoke execute on function public.notify_applicants_job_change() from public, anon, authenticated;

create trigger jobs_notify_applicants after update of status, deleted_at on public.jobs
  for each row execute function public.notify_applicants_job_change();
