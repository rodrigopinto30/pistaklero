-- Requisitos de la oferta (tanda 8): reemplazan a la lista fija de tecnologías (job_skills).
-- Cada requisito es un texto libre con años opcionales: "Python" + 8 → "Python · 8+ años"; "RAG", sin años.
-- Sirven para cualquier rubro (no solo IT); la forma de trabajo y el resto van en la descripción.

create table public.job_requirements (
  job_id uuid not null references public.jobs (id) on delete cascade,
  position smallint not null check (position between 1 and 15),
  name text not null check (char_length(trim(name)) between 1 and 60 and name = trim(name)),
  years smallint check (years between 1 and 40),
  primary key (job_id, position)
);

create trigger job_requirements_limit before insert on public.job_requirements
  for each row execute function public.enforce_row_limit('15', 'job_id');

-- Las tecnologías que ya tenían las ofertas pasan a ser requisitos (en el idioma de la oferta).
insert into public.job_requirements (job_id, position, name)
select js.job_id,
       row_number() over (partition by js.job_id order by s.slug),
       case j.language when 'en' then s.name_en else s.name_es end
from public.job_skills js
join public.skills s on s.id = js.skill_id
join public.jobs j on j.id = js.job_id;

alter table public.job_requirements enable row level security;
revoke all on public.job_requirements from anon, authenticated;
grant select on public.job_requirements to anon, authenticated;
grant insert, delete on public.job_requirements to authenticated;
grant select, insert, update, delete on public.job_requirements to service_role;

create policy "job_requirements: visibles con la oferta" on public.job_requirements
  for select to anon, authenticated using (exists (select 1 from public.jobs j where j.id = job_id));
create policy "job_requirements: los agrega quien edita la oferta" on public.job_requirements
  for insert to authenticated with check ((select public.can_edit_job(job_id)));
create policy "job_requirements: los quita quien edita la oferta" on public.job_requirements
  for delete to authenticated using ((select public.can_edit_job(job_id)));

-- La búsqueda encuentra las ofertas por sus requisitos (con el mismo peso que el nombre de la empresa).
create or replace function public.refresh_job_search_vector(p_job_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_config regconfig;
begin
  select case j.language when 'en' then 'pg_catalog.english'::regconfig else 'pg_catalog.spanish'::regconfig end
  into v_config from public.jobs j where j.id = p_job_id;

  update public.jobs j
  set search_vector =
    setweight(to_tsvector(v_config, extensions.unaccent(j.title)), 'A')
    || setweight(to_tsvector(v_config, extensions.unaccent(coalesce(c.name, ''))), 'B')
    || setweight(to_tsvector(v_config, extensions.unaccent(coalesce((
         select string_agg(r.name, ' ') from public.job_requirements r where r.job_id = j.id), ''))), 'B')
    || setweight(to_tsvector(v_config, extensions.unaccent(regexp_replace(j.description, '<[^>]+>', ' ', 'g') || ' ' || j.summary)), 'C')
  from public.companies c
  where j.id = p_job_id and c.id = j.company_id;
end;
$$;

create function public.job_requirements_after_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.refresh_job_search_vector(coalesce(new.job_id, old.job_id));
  return null;
end;
$$;

revoke execute on function public.job_requirements_after_write() from public, anon, authenticated;

create trigger job_requirements_after_write after insert or delete on public.job_requirements
  for each row execute function public.job_requirements_after_write();

-- El aviso diario de empleos para vos: coinciden si un requisito se llama como una de tus habilidades.
create or replace function public.notify_job_matches()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
  v_total int := 0;
begin
  for v_row in
    select cs.candidate_id, count(distinct j.id) as jobs
    from public.candidate_skills cs
    join public.skills s on s.id = cs.skill_id
    join public.job_requirements r
      on lower(extensions.unaccent(r.name)) in (lower(extensions.unaccent(s.name_es)), lower(extensions.unaccent(s.name_en)))
    join public.jobs j on j.id = r.job_id
    join public.profiles p on p.id = cs.candidate_id and p.suspended_at is null
    where j.status = 'published' and j.valid_through > now() and j.published_at > now() - interval '24 hours'
      and not exists (select 1 from public.candidate_blocked_companies b where b.candidate_id = cs.candidate_id and b.company_id = j.company_id)
      and not exists (select 1 from public.applications a where a.candidate_id = cs.candidate_id and a.job_id = j.id)
    group by cs.candidate_id
  loop
    perform public.notify(v_row.candidate_id, 'job_matches', jsonb_build_object('count', v_row.jobs),
      'matches:' || to_char(now(), 'YYYY-MM-DD'));
    v_total := v_total + 1;
  end loop;
  return v_total;
end;
$$;

-- Las tarjetas muestran los primeros tres requisitos (en vez de las tecnologías).
drop function public.search_jobs(text, public.work_mode[], public.seniority[], public.employment_type[], public.currency, boolean, public.app_locale, text, int, int);
drop function public.company_job_cards(uuid);
drop function public.saved_job_cards();

drop table public.job_skills;
drop function public.job_skills_after_write();

-- Recalcula el índice de búsqueda de todas las ofertas con sus requisitos.
select public.refresh_job_search_vector(id) from public.jobs;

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
  company_logo_path text, company_verified boolean, company_badge public.response_badge, requirements jsonb, total_count bigint,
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
           select jsonb_agg(jsonb_build_object('name', r.name, 'years', r.years) order by r.position)
           from (select * from public.job_requirements where job_id = m.id order by position limit 3) r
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
  company_logo_path text, company_verified boolean, company_badge public.response_badge, requirements jsonb, total_count bigint,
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
           select jsonb_agg(jsonb_build_object('name', r.name, 'years', r.years) order by r.position)
           from (select * from public.job_requirements where job_id = j.id order by position limit 3) r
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
  company_logo_path text, company_verified boolean, company_badge public.response_badge, requirements jsonb, total_count bigint,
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
           select jsonb_agg(jsonb_build_object('name', r.name, 'years', r.years) order by r.position)
           from (select * from public.job_requirements where job_id = j.id order by position limit 3) r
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
