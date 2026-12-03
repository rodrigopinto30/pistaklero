-- La oferta, más flexible (tanda 8):
-- - Países: uno o varios, "Global" (abierta a cualquier país) o sin especificar. Reemplaza a jobs.country.
-- - Salario: opcional también en las ofertas nativas ("a convenir" si no está) y con la marca
--   "aproximado" (salary_negotiable): el rango es una referencia y se puede negociar.
-- - Las tarjetas y la búsqueda devuelven los países; el filtro por país incluye las ofertas globales.

alter table public.jobs
  add column countries text[] not null default '{}',
  add column is_global boolean not null default false,
  add column salary_negotiable boolean not null default false;

update public.jobs set countries = array[country] where country is not null;

alter table public.jobs
  add constraint jobs_countries_valid check (
    cardinality(countries) <= 30 and array_to_string(countries, ',') ~ '^([A-Z]{2}(,[A-Z]{2})*)?$'
  ),
  add constraint jobs_global_without_countries check (not is_global or cardinality(countries) = 0),
  add constraint jobs_negotiable_needs_salary check (not salary_negotiable or salary_min is not null);

alter table public.jobs drop constraint jobs_location;
-- Las importadas siguen la regla de antes: si no es remota, tiene que traer el país (si no, se saltea).
alter table public.jobs add constraint jobs_imported_location
  check (source = 'native' or work_mode = 'remote' or cardinality(countries) > 0);
alter table public.jobs drop constraint jobs_native_rules;

-- Las funciones que devuelven la columna vieja se rehacen más abajo; primero se borran.
drop function public.search_jobs(text, public.work_mode[], public.seniority[], public.employment_type[], public.currency, boolean, public.app_locale, text, int, int);
drop function public.company_job_cards(uuid);
drop function public.saved_job_cards();


alter table public.jobs drop column country;

-- Lo que puede escribir una empresa (la columna nueva hereda el select de la tabla, no el insert/update por columna).
grant insert (countries, is_global, salary_negotiable) on public.jobs to authenticated;
grant update (countries, is_global, salary_negotiable) on public.jobs to authenticated;

-- Ofertas importadas de un ATS: el país que traen pasa a la lista.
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
        countries, city, salary_min, salary_max, salary_currency, salary_period, salary_basis, valid_through,
        external_url, external_provider, external_id, import_source_id)
      values (
        v_source.company_id, 'imported', 'published', v_job ->> 'title', coalesce(v_job ->> 'summary', ''),
        (v_job ->> 'language')::public.app_locale, (v_job ->> 'seniority')::public.seniority,
        (v_job ->> 'employmentType')::public.employment_type, (v_job ->> 'workMode')::public.work_mode,
        coalesce(array_remove(array[v_job ->> 'country'], null), '{}'), v_job ->> 'city',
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
  employment_type public.employment_type, work_mode public.work_mode, countries text[], is_global boolean, city text,
  salary_min numeric, salary_max numeric, salary_currency public.currency, salary_period public.salary_period,
  salary_basis public.salary_basis, salary_negotiable boolean, published_at timestamptz, company_name text, company_slug text,
  company_logo_path text, company_verified boolean, company_badge public.response_badge, skills jsonb, total_count bigint,
  external_apply boolean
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
      and (not coalesce(p_salary_visible, false) or j.salary_min is not null)
      and (p_language is null or j.language = p_language)
      and (p_country is null or p_country = any (j.countries) or j.is_global)
  )
  select m.id, m.slug::text, m.title, m.source, m.language, m.seniority, m.employment_type, m.work_mode,
         m.countries, m.is_global, m.city, m.salary_min, m.salary_max, m.salary_currency, m.salary_period, m.salary_basis, m.salary_negotiable,
         m.published_at, m.c_name, m.c_slug::text, m.c_logo, m.c_verified is not null, m.c_badge,
         coalesce((
           select jsonb_agg(jsonb_build_object('es', s.name_es, 'en', s.name_en) order by s.slug)
           from (select s.* from public.job_skills js join public.skills s on s.id = js.skill_id
                 where js.job_id = m.id order by s.slug limit 3) s
         ), '[]'::jsonb),
         count(*) over (),
         m.external_url is not null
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
  employment_type public.employment_type, work_mode public.work_mode, countries text[], is_global boolean, city text,
  salary_min numeric, salary_max numeric, salary_currency public.currency, salary_period public.salary_period,
  salary_basis public.salary_basis, salary_negotiable boolean, published_at timestamptz, company_name text, company_slug text,
  company_logo_path text, company_verified boolean, company_badge public.response_badge, skills jsonb, total_count bigint,
  external_apply boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select j.id, j.slug::text, j.title, j.source, j.language, j.seniority, j.employment_type, j.work_mode,
         j.countries, j.is_global, j.city, j.salary_min, j.salary_max, j.salary_currency, j.salary_period, j.salary_basis, j.salary_negotiable,
         j.published_at, c.name, c.slug::text, c.logo_path, c.verified_at is not null, coalesce(st.badge, 'new'),
         coalesce((
           select jsonb_agg(jsonb_build_object('es', s.name_es, 'en', s.name_en) order by s.slug)
           from (select s.* from public.job_skills js join public.skills s on s.id = js.skill_id
                 where js.job_id = j.id order by s.slug limit 3) s
         ), '[]'::jsonb),
         count(*) over (),
         j.external_url is not null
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
  employment_type public.employment_type, work_mode public.work_mode, countries text[], is_global boolean, city text,
  salary_min numeric, salary_max numeric, salary_currency public.currency, salary_period public.salary_period,
  salary_basis public.salary_basis, salary_negotiable boolean, published_at timestamptz, company_name text, company_slug text,
  company_logo_path text, company_verified boolean, company_badge public.response_badge, skills jsonb, total_count bigint,
  external_apply boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select j.id, j.slug::text, j.title, j.source, j.language, j.seniority, j.employment_type, j.work_mode,
         j.countries, j.is_global, j.city, j.salary_min, j.salary_max, j.salary_currency, j.salary_period, j.salary_basis, j.salary_negotiable,
         j.published_at, c.name, c.slug::text, c.logo_path, c.verified_at is not null, coalesce(st.badge, 'new'),
         coalesce((
           select jsonb_agg(jsonb_build_object('es', s.name_es, 'en', s.name_en) order by s.slug)
           from (select s.* from public.job_skills js join public.skills s on s.id = js.skill_id
                 where js.job_id = j.id order by s.slug limit 3) s
         ), '[]'::jsonb),
         count(*) over (),
         j.external_url is not null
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
