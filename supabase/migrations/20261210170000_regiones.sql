-- Regiones (LATAM, Europa, Asia…) para decir dónde es una oferta sin elegir país por país.
-- - jobs.regions guarda la región, no sus países: la tarjeta dice "LATAM" y no hay tope de 30 países.
-- - region_countries dice qué países tiene cada región (la misma lista que src/lib/regions.ts; un test
--   las compara). La búsqueda por país también encuentra las ofertas de sus regiones (Perú → LATAM).
-- - Las tarjetas devuelven las regiones; los tableros sincronizados pueden traerlas ("Remote - LATAM").

create table public.region_countries (
  region text not null,
  country text not null check (country ~ '^[A-Z]{2}$'),
  primary key (region, country)
);
alter table public.region_countries enable row level security;
revoke all on public.region_countries from anon, authenticated;
grant select on public.region_countries to anon, authenticated;
grant all on public.region_countries to service_role;
-- Datos de referencia, iguales para todos (solo lectura).
create policy region_countries_read on public.region_countries for select to anon, authenticated using (true);
create index region_countries_country_idx on public.region_countries (country);

insert into public.region_countries (region, country) values
  ('latam', 'AR'),
  ('latam', 'BO'),
  ('latam', 'BR'),
  ('latam', 'CL'),
  ('latam', 'CO'),
  ('latam', 'CR'),
  ('latam', 'CU'),
  ('latam', 'DO'),
  ('latam', 'EC'),
  ('latam', 'GT'),
  ('latam', 'HN'),
  ('latam', 'HT'),
  ('latam', 'MX'),
  ('latam', 'NI'),
  ('latam', 'PA'),
  ('latam', 'PE'),
  ('latam', 'PR'),
  ('latam', 'PY'),
  ('latam', 'SV'),
  ('latam', 'UY'),
  ('latam', 'VE'),
  ('north_america', 'CA'),
  ('north_america', 'MX'),
  ('north_america', 'US'),
  ('europe', 'AD'),
  ('europe', 'AL'),
  ('europe', 'AT'),
  ('europe', 'BA'),
  ('europe', 'BE'),
  ('europe', 'BG'),
  ('europe', 'BY'),
  ('europe', 'CH'),
  ('europe', 'CY'),
  ('europe', 'CZ'),
  ('europe', 'DE'),
  ('europe', 'DK'),
  ('europe', 'EE'),
  ('europe', 'ES'),
  ('europe', 'FI'),
  ('europe', 'FR'),
  ('europe', 'GB'),
  ('europe', 'GR'),
  ('europe', 'HR'),
  ('europe', 'HU'),
  ('europe', 'IE'),
  ('europe', 'IS'),
  ('europe', 'IT'),
  ('europe', 'LI'),
  ('europe', 'LT'),
  ('europe', 'LU'),
  ('europe', 'LV'),
  ('europe', 'MC'),
  ('europe', 'MD'),
  ('europe', 'ME'),
  ('europe', 'MK'),
  ('europe', 'MT'),
  ('europe', 'NL'),
  ('europe', 'NO'),
  ('europe', 'PL'),
  ('europe', 'PT'),
  ('europe', 'RO'),
  ('europe', 'RS'),
  ('europe', 'RU'),
  ('europe', 'SE'),
  ('europe', 'SI'),
  ('europe', 'SK'),
  ('europe', 'SM'),
  ('europe', 'UA'),
  ('europe', 'VA'),
  ('middle_east', 'AE'),
  ('middle_east', 'BH'),
  ('middle_east', 'EG'),
  ('middle_east', 'IL'),
  ('middle_east', 'IQ'),
  ('middle_east', 'IR'),
  ('middle_east', 'JO'),
  ('middle_east', 'KW'),
  ('middle_east', 'LB'),
  ('middle_east', 'OM'),
  ('middle_east', 'PS'),
  ('middle_east', 'QA'),
  ('middle_east', 'SA'),
  ('middle_east', 'SY'),
  ('middle_east', 'TR'),
  ('middle_east', 'YE'),
  ('asia', 'AF'),
  ('asia', 'AM'),
  ('asia', 'AZ'),
  ('asia', 'BD'),
  ('asia', 'BN'),
  ('asia', 'BT'),
  ('asia', 'CN'),
  ('asia', 'GE'),
  ('asia', 'HK'),
  ('asia', 'ID'),
  ('asia', 'IN'),
  ('asia', 'JP'),
  ('asia', 'KG'),
  ('asia', 'KH'),
  ('asia', 'KP'),
  ('asia', 'KR'),
  ('asia', 'KZ'),
  ('asia', 'LA'),
  ('asia', 'LK'),
  ('asia', 'MM'),
  ('asia', 'MN'),
  ('asia', 'MO'),
  ('asia', 'MV'),
  ('asia', 'MY'),
  ('asia', 'NP'),
  ('asia', 'PH'),
  ('asia', 'PK'),
  ('asia', 'SG'),
  ('asia', 'TH'),
  ('asia', 'TJ'),
  ('asia', 'TL'),
  ('asia', 'TM'),
  ('asia', 'TW'),
  ('asia', 'UZ'),
  ('asia', 'VN'),
  ('africa', 'AO'),
  ('africa', 'BF'),
  ('africa', 'BI'),
  ('africa', 'BJ'),
  ('africa', 'BW'),
  ('africa', 'CD'),
  ('africa', 'CF'),
  ('africa', 'CG'),
  ('africa', 'CI'),
  ('africa', 'CM'),
  ('africa', 'CV'),
  ('africa', 'DJ'),
  ('africa', 'DZ'),
  ('africa', 'EG'),
  ('africa', 'ER'),
  ('africa', 'ET'),
  ('africa', 'GA'),
  ('africa', 'GH'),
  ('africa', 'GM'),
  ('africa', 'GN'),
  ('africa', 'GQ'),
  ('africa', 'GW'),
  ('africa', 'KE'),
  ('africa', 'KM'),
  ('africa', 'LR'),
  ('africa', 'LS'),
  ('africa', 'LY'),
  ('africa', 'MA'),
  ('africa', 'MG'),
  ('africa', 'ML'),
  ('africa', 'MR'),
  ('africa', 'MU'),
  ('africa', 'MW'),
  ('africa', 'MZ'),
  ('africa', 'NA'),
  ('africa', 'NE'),
  ('africa', 'NG'),
  ('africa', 'RW'),
  ('africa', 'SC'),
  ('africa', 'SD'),
  ('africa', 'SL'),
  ('africa', 'SN'),
  ('africa', 'SO'),
  ('africa', 'SS'),
  ('africa', 'ST'),
  ('africa', 'SZ'),
  ('africa', 'TD'),
  ('africa', 'TG'),
  ('africa', 'TN'),
  ('africa', 'TZ'),
  ('africa', 'UG'),
  ('africa', 'ZA'),
  ('africa', 'ZM'),
  ('africa', 'ZW'),
  ('oceania', 'AU'),
  ('oceania', 'FJ'),
  ('oceania', 'FM'),
  ('oceania', 'KI'),
  ('oceania', 'MH'),
  ('oceania', 'NR'),
  ('oceania', 'NZ'),
  ('oceania', 'PG'),
  ('oceania', 'PW'),
  ('oceania', 'SB'),
  ('oceania', 'TO'),
  ('oceania', 'TV'),
  ('oceania', 'VU'),
  ('oceania', 'WS');

alter table public.jobs add column regions text[] not null default '{}';
alter table public.jobs
  add constraint jobs_regions_valid check (
    cardinality(regions) <= 7
    and array_position(regions, null) is null
    and regions <@ array['latam', 'north_america', 'europe', 'middle_east', 'asia', 'africa', 'oceania']::text[]
  );
-- Global es cualquier país: sin países ni regiones.
alter table public.jobs drop constraint jobs_global_without_countries;
alter table public.jobs add constraint jobs_global_without_countries
  check (not is_global or (cardinality(countries) = 0 and cardinality(regions) = 0));

-- Lo que puede escribir una empresa (como countries).
grant insert (regions) on public.jobs to authenticated;
grant update (regions) on public.jobs to authenticated;

-- Las tarjetas devuelven las regiones: cambia el tipo de retorno, así que se borran y se rehacen.
drop function public.search_jobs(text, public.work_mode[], public.seniority[], public.employment_type[], public.currency, boolean, public.app_locale, text, int, int);
drop function public.company_job_cards(uuid);
drop function public.saved_job_cards();

create function public.search_jobs(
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
  employment_type public.employment_type, work_mode public.work_mode, countries text[], is_global boolean, regions text[], city text,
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

grant execute on function public.search_jobs(text, public.work_mode[], public.seniority[], public.employment_type[],
  public.currency, boolean, public.app_locale, text, int, int) to anon, authenticated;

create function public.company_job_cards(p_company_id uuid)
returns table (
  id uuid, slug text, title text, source public.job_source, language public.app_locale, seniority public.seniority,
  employment_type public.employment_type, work_mode public.work_mode, countries text[], is_global boolean, regions text[], city text,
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
  select j.id, j.slug::text, j.title, j.source, j.language, j.seniority, j.employment_type, j.work_mode,
         j.countries, j.is_global, j.regions, j.city, j.salary_min, j.salary_max, j.salary_currency, j.salary_period, j.salary_basis, j.salary_negotiable,
         j.published_at, c.name, c.slug::text, c.logo_path, c.verified_at is not null, coalesce(st.badge, 'new'),
         coalesce((
           select jsonb_agg(jsonb_build_object('name', r.name, 'years', r.years) order by r.position)
           from (select * from public.job_requirements where job_id = j.id order by position limit 3) r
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
$$;

grant execute on function public.company_job_cards(uuid) to anon, authenticated;

create function public.saved_job_cards()
returns table (
  id uuid, slug text, title text, source public.job_source, language public.app_locale, seniority public.seniority,
  employment_type public.employment_type, work_mode public.work_mode, countries text[], is_global boolean, regions text[], city text,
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
  select j.id, j.slug::text, j.title, j.source, j.language, j.seniority, j.employment_type, j.work_mode,
         j.countries, j.is_global, j.regions, j.city, j.salary_min, j.salary_max, j.salary_currency, j.salary_period, j.salary_basis, j.salary_negotiable,
         j.published_at, c.name, c.slug::text, c.logo_path, c.verified_at is not null, coalesce(st.badge, 'new'),
         coalesce((
           select jsonb_agg(jsonb_build_object('name', r.name, 'years', r.years) order by r.position)
           from (select * from public.job_requirements where job_id = j.id order by position limit 3) r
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
$$;

grant execute on function public.saved_job_cards() to authenticated;

-- Tableros: las regiones que traiga la oferta. Misma firma: se reemplaza.
create or replace function public.sync_import_source(p_source_id uuid, p_jobs jsonb, p_skipped int default 0)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source public.import_sources%rowtype;
  v_job jsonb;
  v_external_id text;
  v_ids text[] := '{}';
  v_inserted boolean;
  v_created int := 0;
  v_updated int := 0;
  v_skipped int := greatest(coalesce(p_skipped, 0), 0);
  v_closed int := 0;
  v_result jsonb;
begin
  select * into v_source from public.import_sources where id = p_source_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_jobs) is distinct from 'array' then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  for v_job in select value from jsonb_array_elements(p_jobs) limit 500 loop
    begin
      v_external_id := lower(v_source.board_token) || ':' || (v_job ->> 'externalId');
      v_inserted := null;
      insert into public.jobs (company_id, source, status, title, summary, language, seniority, employment_type, work_mode,
        countries, regions, city, salary_min, salary_max, salary_currency, salary_period, salary_basis, valid_through,
        external_url, external_provider, external_id, import_source_id)
      values (
        v_source.company_id, 'imported', 'published', v_job ->> 'title', coalesce(v_job ->> 'summary', ''),
        (v_job ->> 'language')::public.app_locale, (v_job ->> 'seniority')::public.seniority,
        (v_job ->> 'employmentType')::public.employment_type, (v_job ->> 'workMode')::public.work_mode,
        case
          when jsonb_typeof(v_job -> 'countries') = 'array'
            -- Sin vacíos ni repetidos, en el orden en que llegan.
            then array(
              select c from jsonb_array_elements_text(v_job -> 'countries') with ordinality as e(c, i)
              where c is not null group by c order by min(i) limit 30
            )
          else coalesce(array_remove(array[v_job ->> 'country'], null), '{}')
        end,
        -- Regiones ("Remote - LATAM"): solo las que existen, sin repetir.
        array(
          select r from jsonb_array_elements_text(case when jsonb_typeof(v_job -> 'regions') = 'array' then v_job -> 'regions' else '[]' end)
            with ordinality as e(r, i)
          where r in (select distinct rc.region from public.region_countries rc)
          group by r order by min(i)
        ),
        v_job ->> 'city',
        (v_job ->> 'salaryMin')::numeric, (v_job ->> 'salaryMax')::numeric,
        (v_job ->> 'salaryCurrency')::public.currency, (v_job ->> 'salaryPeriod')::public.salary_period,
        case when v_job ->> 'salaryMin' is not null then 'gross'::public.salary_basis end,
        now() + interval '30 days', v_job ->> 'url', v_source.provider, v_external_id, v_source.id
      )
      on conflict (external_provider, external_id) do update set
        title = excluded.title,
        summary = excluded.summary,
        language = excluded.language,
        seniority = excluded.seniority,
        employment_type = excluded.employment_type,
        work_mode = excluded.work_mode,
        countries = excluded.countries,
        regions = excluded.regions,
        city = excluded.city,
        salary_min = excluded.salary_min,
        salary_max = excluded.salary_max,
        salary_currency = excluded.salary_currency,
        salary_period = excluded.salary_period,
        salary_basis = excluded.salary_basis,
        external_url = excluded.external_url,
        -- Una oferta dura como mucho 90 días desde que se creó.
        valid_through = least(excluded.valid_through, public.jobs.created_at + interval '90 days'),
        -- Si reaparece en el tablero, vuelve a publicarse; lo que ocultó la moderación sigue oculto.
        status = case
          when public.jobs.status = 'hidden' then public.jobs.status
          when least(excluded.valid_through, public.jobs.created_at + interval '90 days') <= now() then public.jobs.status
          else 'published'::public.job_status
        end,
        updated_at = now()
      -- Nunca pisa una oferta de otro tablero.
      where public.jobs.import_source_id = v_source.id
      returning (xmax = 0) into v_inserted;

      if v_inserted is null then
        v_skipped := v_skipped + 1;
      else
        v_ids := v_ids || v_external_id;
        if v_inserted then v_created := v_created + 1; else v_updated := v_updated + 1; end if;
      end if;
    exception
      when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range
           or string_data_right_truncation or raise_exception then
        v_skipped := v_skipped + 1;
    end;
  end loop;

  update public.jobs set status = 'closed'
  where import_source_id = v_source.id and status = 'published' and not (external_id = any (v_ids));
  get diagnostics v_closed = row_count;

  v_result := jsonb_build_object('created', v_created, 'updated', v_updated, 'skipped', v_skipped, 'closed', v_closed);
  update public.import_sources
  set last_attempt_at = now(), last_synced_at = now(), last_error = null, last_result = v_result
  where id = v_source.id;
  return v_result;
end;
$$;
