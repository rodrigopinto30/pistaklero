-- El admin importa ofertas de LinkedIn (empleos y posteos) sin ser la empresa (2026-12-10):
-- 1. Empresa confidencial: una sola empresa interna (is_confidential) para los posteos que no dicen qué
--    empresa busca. No tiene página ni aparece en Empresas; la oferta dice "Empresa confidencial".
-- 2. jobs.external_is_post: el enlace para postularse es un posteo de una red (LinkedIn, X, Facebook,
--    Instagram, Threads). El botón dice "Ver la publicación original" en vez de "Postularme".
--    Las tarjetas de empleo lo devuelven como external_post.

-- 1 ------------------------------------------------------------------------------------------------------

alter table public.companies add column is_confidential boolean not null default false;
create unique index companies_one_confidential on public.companies (is_confidential) where is_confidential;

-- La empresa confidencial (la crea la primera vez). Solo el admin.
create function public.admin_confidential_company()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  select id into v_id from public.companies where is_confidential;
  if v_id is null then
    insert into public.companies (slug, name, status, created_by, is_confidential)
    values ('empresa-confidencial', 'Empresa confidencial', 'unclaimed', (select auth.uid()), true)
    returning id into v_id;
    perform public.write_audit_log('company.imported', 'company', v_id::text, '{}'::jsonb);
  end if;
  return v_id;
end;
$$;

revoke execute on function public.admin_confidential_company() from public, anon;
grant execute on function public.admin_confidential_company() to authenticated;

-- Al importar con un nombre, nunca reusar la confidencial (aunque alguien escriba "Empresa confidencial").
-- Con un dominio, solo una empresa sin reclamar de ese dominio.
create or replace function public.admin_upsert_unclaimed_company(p_name text, p_website_url text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text := nullif(trim(p_website_url), '');
  v_domain text := public.domain_from_url(v_url);
  v_id uuid;
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if v_url is not null and v_url !~ '^https://' then
    raise exception 'invalid_url' using errcode = 'P0001';
  end if;

  if v_domain is not null then
    -- Solo se reusa una empresa sin reclamar. Si el dominio ya es de una empresa real (activa, oficial
    -- o suspendida), no se le cuelgan ofertas de terceros: un posteo falso no puede usar su nombre.
    select id into v_id from public.companies
    where domain = v_domain and status = 'unclaimed' and not is_official and not is_confidential;
    if v_id is null and exists (select 1 from public.companies where domain = v_domain) then
      raise exception 'company_exists' using errcode = 'P0001';
    end if;
  else
    select id into v_id from public.companies
    where lower(name) = lower(trim(p_name)) and status = 'unclaimed' and not is_confidential limit 1;
  end if;
  if v_id is not null then
    return v_id;
  end if;

  insert into public.companies (slug, name, domain, website_url, status, created_by)
  values (public.random_slug(p_name), trim(p_name), v_domain, v_url, 'unclaimed', (select auth.uid()))
  returning id into v_id;
  perform public.write_audit_log('company.imported', 'company', v_id::text, '{}'::jsonb);
  return v_id;
end;
$$;

-- La moderación no suspende la confidencial (escondería todas sus ofertas de golpe): se ocultan de a una.
create or replace function public.admin_set_company_status(p_company_id uuid, p_status public.company_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if p_company_id = public.official_company_id() then
    raise exception 'official_company' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.companies where id = p_company_id and is_confidential) then
    raise exception 'confidential_company' using errcode = 'P0001';
  end if;
  update public.companies set status = p_status where id = p_company_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  perform public.write_audit_log('company.' || p_status, 'company', p_company_id::text, '{}'::jsonb);
end;
$$;

-- Empresas: la confidencial no se lista (no tiene página).
create or replace function public.company_cards(
  p_query text default null,
  p_saved_only boolean default false,
  p_company_id uuid default null,
  p_limit int default 24,
  p_offset int default 0
)
returns table (
  id uuid, slug text, name text, industry text, city text, country text, cover_path text, logo_path text,
  verified boolean, likes_count int, open_jobs bigint, liked boolean, saved boolean, total_count bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with q as (select public.like_needle(p_query) as needle),
  open_jobs as (
    select j.company_id, count(*) as n
    from public.jobs j
    where j.status = 'published' and j.valid_through > now()
    group by j.company_id
  )
  select c.id, c.slug::text, c.name, c.industry, c.city, c.country, c.cover_path, c.logo_path,
         c.verified_at is not null, c.likes_count, coalesce(oj.n, 0),
         exists (select 1 from public.company_likes l where l.company_id = c.id and l.user_id = (select auth.uid())),
         exists (select 1 from public.saved_companies s where s.company_id = c.id and s.user_id = (select auth.uid())),
         count(*) over ()
  from public.companies c
  left join open_jobs oj on oj.company_id = c.id
  cross join q
  where c.status <> 'suspended'
    and not c.is_confidential
    and (p_company_id is null or c.id = p_company_id)
    -- En el listado, las sin reclamar solo si tienen ofertas (las importadas): una página vacía no suma.
    and (c.status = 'active' or coalesce(oj.n, 0) > 0 or p_company_id is not null)
    and (not p_saved_only or exists (select 1 from public.saved_companies s where s.company_id = c.id and s.user_id = (select auth.uid())))
    and (q.needle is null
         or lower(extensions.unaccent(c.name)) like '%' || q.needle || '%'
         or lower(extensions.unaccent(coalesce(c.industry, ''))) like '%' || q.needle || '%')
  order by (coalesce(oj.n, 0) > 0) desc, c.created_at desc, c.id
  limit least(greatest(p_limit, 1), 60)
  offset greatest(p_offset, 0);
$$;

-- "Empresas sin reclamar": la confidencial no se lista ni se transfiere (no es de nadie).
create or replace function public.admin_unclaimed_companies()
returns table (id uuid, name text, domain text, slug text, jobs bigint, clicks bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  return query
    select c.id, c.name, c.domain::text, c.slug::text,
           (select count(*) from public.jobs j where j.company_id = c.id),
           (select count(*) from public.external_apply_clicks k join public.jobs j on j.id = k.job_id where j.company_id = c.id)
    from public.companies c
    where c.status = 'unclaimed' and not c.is_confidential
    order by 6 desc, c.created_at desc
    limit 100;
end;
$$;

create or replace function public.admin_transfer_company(p_company_id uuid, p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.companies where id = p_company_id and status = 'unclaimed' and not is_confidential) then
    raise exception 'not_unclaimed' using errcode = 'P0001';
  end if;
  select id into v_user_id from auth.users where lower(email) = lower(trim(p_email)) and email_confirmed_at is not null;
  if v_user_id is null then
    raise exception 'user_not_found' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.profiles where id = v_user_id) then
    raise exception 'already_onboarded' using errcode = 'P0001';
  end if;

  insert into public.profiles (id, role) values (v_user_id, 'recruiter');
  insert into public.company_members (company_id, user_id, member_role) values (p_company_id, v_user_id, 'owner');
  update public.companies
  set status = 'active',
      verified_at = case when public.email_matches_domain(p_email, domain) then now() end
  where id = p_company_id;
  perform public.write_audit_log('company.transferred', 'company', p_company_id::text, jsonb_build_object('user_id', v_user_id));
end;
$$;

-- 2 ------------------------------------------------------------------------------------------------------

-- ¿El enlace es un posteo de una red social (y no una oferta con formulario)? Solo cambia el texto del botón.
create function public.is_social_post_url(p_url text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_url ~* ('^https://([a-z0-9-]+\.)*('
    || 'linkedin\.com/(posts|feed/update|pulse)/'
    || '|(x|twitter)\.com/[^/?#]+/status/'
    || '|facebook\.com/([^?#]+/posts/|permalink\.php|share/p/)'
    || '|instagram\.com/(p|reel)/'
    || '|threads\.(net|com)/@[^/?#]+/post/)'), false)
$$;

revoke execute on function public.is_social_post_url(text) from public, anon;
grant execute on function public.is_social_post_url(text) to authenticated, service_role;

alter table public.jobs add column external_is_post boolean generated always as (public.is_social_post_url(external_url)) stored;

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
  select j.id, j.slug::text, j.title, j.source, j.language, j.seniority, j.employment_type, j.work_mode,
         j.countries, j.is_global, j.city, j.salary_min, j.salary_max, j.salary_currency, j.salary_period, j.salary_basis, j.salary_negotiable,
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
  select j.id, j.slug::text, j.title, j.source, j.language, j.seniority, j.employment_type, j.work_mode,
         j.countries, j.is_global, j.city, j.salary_min, j.salary_max, j.salary_currency, j.salary_period, j.salary_basis, j.salary_negotiable,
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
