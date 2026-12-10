-- Salario con un solo extremo en las ofertas importadas: los posteos dicen "Hasta USD 7K" o "Desde
-- USD 4K". Alcanza con el mínimo o con el máximo (con moneda, período y bruto/neto). Las ofertas que
-- publican las empresas siguen con el rango completo (o sin salario).
-- - "Con salario" en la búsqueda y el salario estimado miran si la oferta informa salario (la moneda),
--   no el mínimo. Para estimar solo se usan ofertas con el rango completo.

alter table public.jobs drop constraint jobs_salary_complete;
alter table public.jobs drop constraint jobs_salary_range;

alter table public.jobs
  -- Moneda, período y bruto/neto van juntos, y con al menos un monto.
  add constraint jobs_salary_complete check (
    (salary_currency is null) = (salary_period is null)
    and (salary_currency is null) = (salary_basis is null)
    and (salary_currency is null) = (salary_min is null and salary_max is null)
  ),
  -- Un solo extremo, solo en las importadas.
  add constraint jobs_salary_both_ends check (source = 'imported' or (salary_min is null) = (salary_max is null)),
  -- Rangos coherentes: sin "de 1 a 1.000.000".
  add constraint jobs_salary_range check (
    (salary_min is null or salary_min > 0)
    and (salary_max is null or salary_max > 0)
    and (salary_min is null or salary_max is null or (salary_min <= salary_max and salary_max <= salary_min * 3))
  );

create or replace function public.job_salary_estimate(p_job_id uuid)
returns table (
  salary_low numeric,
  salary_median numeric,
  salary_high numeric,
  currency public.currency,
  period public.salary_period,
  basis public.salary_basis,
  sample int
)
language sql
stable
security definer
set search_path = ''
as $$
  with target as (
    select j.id, j.seniority, lower(extensions.unaccent(j.title)) as title, j.countries
    from public.jobs j
    where j.id = p_job_id and j.status = 'published' and j.salary_currency is null
  ),
  comparable as (
    select c.company_id, c.salary_currency, c.salary_period, c.salary_basis, (c.salary_min + c.salary_max) / 2 as mid
    from target t
    join public.jobs c
      on c.id <> t.id
      and c.seniority = t.seniority
      and c.salary_min is not null
      and c.salary_max is not null
      and c.status in ('published', 'closed', 'ended')
      and c.published_at >= now() - interval '12 months'
      and extensions.similarity(lower(extensions.unaccent(c.title)), t.title) >= 0.45
      and case when cardinality(t.countries) > 0 then c.countries && t.countries else cardinality(c.countries) = 0 end
  ),
  grouped as (
    select
      salary_currency,
      salary_period,
      salary_basis,
      count(*)::int as n,
      count(distinct company_id) as companies,
      percentile_cont(0.25) within group (order by mid) as p25,
      percentile_cont(0.5) within group (order by mid) as p50,
      percentile_cont(0.75) within group (order by mid) as p75
    from comparable
    group by salary_currency, salary_period, salary_basis
  )
  select
    public.round_salary(p25::numeric),
    public.round_salary(p50::numeric),
    public.round_salary(p75::numeric),
    salary_currency,
    salary_period,
    salary_basis,
    n
  from grouped
  where n >= 5 and companies >= 3
  order by n desc, companies desc, salary_currency, salary_period, salary_basis
  limit 1;
$$;

-- "Con salario": cualquier oferta que lo informe (también "Hasta X"). Misma firma: se reemplaza.
create or replace function public.search_jobs(
  p_query text default null,
  p_work_modes public.work_mode[] default null,
  p_seniorities public.seniority[] default null,
  p_employment_types public.employment_type[] default null,
  p_currency public.currency default null,
  p_salary_visible boolean default false,
  p_language public.app_locale default null,
  p_country text default null,
  p_limit int default 20,
  p_offset int default 0
)
returns table (
  id uuid, slug text, title text, source public.job_source, language public.app_locale, seniority public.seniority,
  employment_type public.employment_type, work_mode public.work_mode, countries text[], is_global boolean, city text,
  salary_min numeric, salary_max numeric, salary_currency public.currency, salary_period public.salary_period,
  salary_basis public.salary_basis, salary_negotiable boolean, published_at timestamptz, company_name text, company_slug text,
  company_logo_path text, company_verified boolean, company_badge public.response_badge, requirements jsonb, total_count bigint,
  external_apply boolean, external_post boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  with query as (
    select
      case
        when nullif(trim(coalesce(p_query, '')), '') is null then null
        else websearch_to_tsquery('pg_catalog.spanish', extensions.unaccent(left(p_query, 200)))
          || websearch_to_tsquery('pg_catalog.english', extensions.unaccent(left(p_query, 200)))
      end as tsq,
      public.prefix_tsquery(p_query) as ptsq,
      public.like_needle(p_query) as needle
  ),
  matches as (
    select j.*, c.name as c_name, c.slug as c_slug, c.logo_path as c_logo, c.verified_at as c_verified,
           coalesce(s.badge, 'new') as c_badge,
           case
             when query.needle is null then 0
             when lower(extensions.unaccent(j.title)) like query.needle || '%' then 3
             when lower(extensions.unaccent(j.title)) like '%' || query.needle || '%' then 2
             else coalesce(ts_rank(j.search_vector, query.tsq), 0)
               + coalesce(ts_rank(j.search_vector, query.ptsq), 0)
           end as rank
    from public.jobs j
    join public.companies c on c.id = j.company_id
    left join public.company_response_stats s on s.company_id = c.id
    cross join query
    where j.status = 'published'
      and j.valid_through > now()
      and c.status <> 'suspended'
      and (
        query.needle is null
        or j.search_vector @@ query.tsq
        or j.search_vector @@ query.ptsq
        or lower(extensions.unaccent(j.title)) like '%' || query.needle || '%'
        or lower(extensions.unaccent(c.name)) like '%' || query.needle || '%'
      )
      and (p_work_modes is null or j.work_mode = any (p_work_modes))
      and (p_seniorities is null or j.seniority = any (p_seniorities))
      and (p_employment_types is null or j.employment_type = any (p_employment_types))
      and (p_currency is null or j.salary_currency = p_currency)
      and (not coalesce(p_salary_visible, false) or j.salary_currency is not null)
      and (p_language is null or j.language = p_language)
      and (p_country is null or p_country = any (j.countries) or j.is_global)
  )
  select m.id, m.slug::text, m.title, m.source, m.language, m.seniority, m.employment_type, m.work_mode,
         m.countries, m.is_global, m.city, m.salary_min, m.salary_max, m.salary_currency, m.salary_period, m.salary_basis, m.salary_negotiable,
         m.published_at, m.c_name, m.c_slug::text, m.c_logo, m.c_verified is not null, m.c_badge,
         coalesce((
           select jsonb_agg(jsonb_build_object('name', r.name, 'years', r.years) order by r.position)
           from (select * from public.job_requirements where job_id = m.id order by position limit 3) r
         ), '[]'::jsonb),
         count(*) over (),
         m.external_url is not null,
         m.external_is_post
  from matches m
  order by m.rank desc, m.published_at desc, m.id
  limit least(greatest(p_limit, 1), 100)
  offset greatest(p_offset, 0);
$$;
