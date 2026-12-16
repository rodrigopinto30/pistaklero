-- "Mis ofertas" del admin no listaba las ofertas que importó a mano (quedan a nombre de la empresa que
-- busca, no de la suya): al ocultar una desaparecía de la vista. Ahora las puede pedir junto con las
-- propias, en cualquier estado. Para una empresa no cambia nada.

drop function public.company_job_stats(text, text, uuid, public.work_mode, text, int, int, uuid);

create function public.company_job_stats(
  p_query text default null,
  p_status text default null,
  p_creator uuid default null,
  p_mode public.work_mode default null,
  p_sort text default 'recent',
  p_limit int default 20,
  p_offset int default 0,
  p_job_id uuid default null,
  p_include_imported boolean default false
)
returns table (
  id uuid, slug text, title text, status public.job_status, work_mode public.work_mode,
  seniority public.seniority, created_at timestamptz, published_at timestamptz, valid_through timestamptz,
  created_by uuid, creator_name text, external boolean, views bigint, views_7d bigint,
  applications bigint, by_status jsonb, external_clicks bigint, total_count bigint,
  imported boolean, employer_name text, employer_confidential boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_company uuid := public.my_company_id();
  v_needle text := public.like_needle(p_query);
  v_imported boolean := coalesce(p_include_imported, false) and public.is_admin();
begin
  if v_company is null then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  return query
  with base as (
    select j.*,
      (select count(*) from public.applications a where a.job_id = j.id) as apps
    from public.jobs j
    where (j.company_id = v_company or (v_imported and j.source = 'imported' and j.external_provider = 'manual'))
      and j.deleted_at is null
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
    count(*) over (),
    -- "Importada" es la de otra empresa que ve el admin; la que ya es de quien mira, una más.
    b.source = 'imported' and b.company_id <> v_company,
    case when b.source = 'imported' and b.company_id <> v_company then c.name end,
    b.source = 'imported' and b.company_id <> v_company and c.is_confidential
  from base b
  join public.companies c on c.id = b.company_id
  left join public.people pe on pe.user_id = b.created_by
  order by
    case when p_sort = 'applications' then b.apps end desc nulls last,
    b.created_at desc,
    b.id
  limit least(greatest(p_limit, 1), 50)
  offset greatest(p_offset, 0);
end;
$$;

revoke execute on function public.company_job_stats(text, text, uuid, public.work_mode, text, int, int, uuid, boolean) from public, anon;
grant execute on function public.company_job_stats(text, text, uuid, public.work_mode, text, int, int, uuid, boolean) to authenticated;
