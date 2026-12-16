-- Las tarjetas muestran dos requisitos y "+N" con los que faltan: la búsqueda, la página de empresa y
-- Guardados pasan a devolver todos (hasta 15), no solo los tres primeros. Mismas firmas y permisos.

CREATE OR REPLACE FUNCTION public.search_jobs(p_query text DEFAULT NULL::text, p_work_modes work_mode[] DEFAULT NULL::work_mode[], p_seniorities seniority[] DEFAULT NULL::seniority[], p_employment_types employment_type[] DEFAULT NULL::employment_type[], p_currency currency DEFAULT NULL::currency, p_salary_visible boolean DEFAULT false, p_language app_locale DEFAULT NULL::app_locale, p_country text DEFAULT NULL::text, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, slug text, title text, source job_source, language app_locale, seniority seniority, employment_type employment_type, work_mode work_mode, countries text[], is_global boolean, regions text[], city text, salary_min numeric, salary_max numeric, salary_currency currency, salary_period salary_period, salary_basis salary_basis, salary_negotiable boolean, published_at timestamp with time zone, company_name text, company_slug text, company_logo_path text, company_verified boolean, company_badge response_badge, requirements jsonb, total_count bigint, external_apply boolean, external_post boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
      -- Un país también encuentra las ofertas de las regiones que lo incluyen (Perú → LATAM) y las globales.
      and (
        p_country is null
        or p_country = any (j.countries)
        or j.is_global
        or exists (select 1 from public.region_countries rc where rc.region = any (j.regions) and rc.country = p_country)
      )
  )
  select m.id, m.slug::text, m.title, m.source, m.language, m.seniority, m.employment_type, m.work_mode,
         m.countries, m.is_global, m.regions, m.city, m.salary_min, m.salary_max, m.salary_currency, m.salary_period, m.salary_basis, m.salary_negotiable,
         m.published_at, m.c_name, m.c_slug::text, m.c_logo, m.c_verified is not null, m.c_badge,
         coalesce((
           select jsonb_agg(jsonb_build_object('name', r.name, 'years', r.years) order by r.position)
           from (select * from public.job_requirements where job_id = m.id order by position ) r
         ), '[]'::jsonb),
         count(*) over (),
         m.external_url is not null,
         m.external_is_post
  from matches m
  order by m.rank desc, m.published_at desc, m.id
  limit least(greatest(p_limit, 1), 100)
  offset greatest(p_offset, 0);
$function$;

CREATE OR REPLACE FUNCTION public.company_job_cards(p_company_id uuid)
 RETURNS TABLE(id uuid, slug text, title text, source job_source, language app_locale, seniority seniority, employment_type employment_type, work_mode work_mode, countries text[], is_global boolean, regions text[], city text, salary_min numeric, salary_max numeric, salary_currency currency, salary_period salary_period, salary_basis salary_basis, salary_negotiable boolean, published_at timestamp with time zone, company_name text, company_slug text, company_logo_path text, company_verified boolean, company_badge response_badge, requirements jsonb, total_count bigint, external_apply boolean, external_post boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select j.id, j.slug::text, j.title, j.source, j.language, j.seniority, j.employment_type, j.work_mode,
         j.countries, j.is_global, j.regions, j.city, j.salary_min, j.salary_max, j.salary_currency, j.salary_period, j.salary_basis, j.salary_negotiable,
         j.published_at, c.name, c.slug::text, c.logo_path, c.verified_at is not null, coalesce(st.badge, 'new'),
         coalesce((
           select jsonb_agg(jsonb_build_object('name', r.name, 'years', r.years) order by r.position)
           from (select * from public.job_requirements where job_id = j.id order by position ) r
         ), '[]'::jsonb),
         count(*) over (),
         j.external_url is not null,
         j.external_is_post
  from public.jobs j
  join public.companies c on c.id = j.company_id
  left join public.company_response_stats st on st.company_id = c.id
  where j.company_id = p_company_id
    and j.status = 'published'
    and j.valid_through > now()
    and c.status <> 'suspended'
  order by j.published_at desc, j.id
  limit 100;
$function$;

CREATE OR REPLACE FUNCTION public.saved_job_cards()
 RETURNS TABLE(id uuid, slug text, title text, source job_source, language app_locale, seniority seniority, employment_type employment_type, work_mode work_mode, countries text[], is_global boolean, regions text[], city text, salary_min numeric, salary_max numeric, salary_currency currency, salary_period salary_period, salary_basis salary_basis, salary_negotiable boolean, published_at timestamp with time zone, company_name text, company_slug text, company_logo_path text, company_verified boolean, company_badge response_badge, requirements jsonb, total_count bigint, external_apply boolean, external_post boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select j.id, j.slug::text, j.title, j.source, j.language, j.seniority, j.employment_type, j.work_mode,
         j.countries, j.is_global, j.regions, j.city, j.salary_min, j.salary_max, j.salary_currency, j.salary_period, j.salary_basis, j.salary_negotiable,
         j.published_at, c.name, c.slug::text, c.logo_path, c.verified_at is not null, coalesce(st.badge, 'new'),
         coalesce((
           select jsonb_agg(jsonb_build_object('name', r.name, 'years', r.years) order by r.position)
           from (select * from public.job_requirements where job_id = j.id order by position ) r
         ), '[]'::jsonb),
         count(*) over (),
         j.external_url is not null,
         j.external_is_post
  from public.saved_jobs sj
  join public.jobs j on j.id = sj.job_id
  join public.companies c on c.id = j.company_id
  left join public.company_response_stats st on st.company_id = c.id
  where sj.user_id = (select auth.uid())
    and j.status = 'published'
    and j.valid_through > now()
    and c.status <> 'suspended'
  order by sj.created_at desc, j.id
  limit 500;
$function$;
