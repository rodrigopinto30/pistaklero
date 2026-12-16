-- Importar una oferta ya no crea una empresa. La oferta queda a nombre de la empresa oficial (Pistaklero)
-- y lleva escrito de qué empresa es (o ninguno: "Empresa confidencial"). Para quien mira es de una
-- empresa externa: sin página, logo ni enlace, y sin mencionar a Pistaklero. Las empresas que la
-- importación manual había creado pasan a ese formato y sus fichas se borran.

alter table public.jobs
  add column external_employer boolean not null default false,
  add column employer_name text check (char_length(employer_name) between 2 and 80),
  add column employer_website text check (employer_website ~ '^https://' and char_length(employer_website) <= 300),
  add constraint jobs_external_employer check (
    case when external_employer then source = 'imported' and external_provider is not distinct from 'manual'
         else employer_name is null and employer_website is null end
  );

-- Se cargan solo al crear (RLS: una oferta importada la crea únicamente el admin).
grant insert (external_employer, employer_name, employer_website) on public.jobs to authenticated;

-- No se importa a nombre de una empresa registrada en el sitio (por el dominio de su web).
create function public.admin_employer_registered(p_website_url text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  return exists (
    select 1 from public.companies
    where domain = public.domain_from_url(p_website_url) and status <> 'unclaimed'
  );
end;
$$;

revoke execute on function public.admin_employer_registered(text) from public, anon;
grant execute on function public.admin_employer_registered(text) to authenticated;

-- La empresa escrita a mano es solo de las que importa el equipo (queda en la oficial).
CREATE OR REPLACE FUNCTION public.jobs_before_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_system boolean := coalesce(current_setting('pistaklero.system', true), '') = 'on';
begin
  if tg_op = 'INSERT' then
    new.slug := public.random_slug(new.title);
    new.created_by := coalesce(new.created_by, (select auth.uid()));
  end if;

  -- La empresa escrita a mano (sin ficha) es solo de las ofertas que importa el equipo de Pistaklero.
  if new.external_employer and new.company_id is distinct from public.official_company_id() then
    raise exception 'invalid_company' using errcode = 'P0001';
  end if;

  -- Ocultar (moderación) es solo del admin o del sistema, y una oferta oculta solo la liberan ellos.
  if (new.status = 'hidden' or (tg_op = 'UPDATE' and old.status = 'hidden'))
     and new.status is distinct from (case when tg_op = 'UPDATE' then old.status end)
     and not public.is_admin()
     and not v_system
     and (select auth.uid()) is not null then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  -- El tope de las empresas sin verificar se mira cuando la oferta pasa a estar activa: al publicarla,
  -- o al darle una fecha futura (o quitársela) a una publicada que había vencido.
  if new.status = 'published' and new.valid_through > now() and new.source = 'native'
     and (tg_op = 'INSERT' or old.status <> 'published' or old.valid_through <= now())
     and (select verified_at from public.companies where id = new.company_id) is null
     and (select count(*) from public.jobs
          where company_id = new.company_id and source = 'native' and status = 'published'
            and valid_through > now() and id <> new.id) >= 20 then
    raise exception 'unverified_limit' using errcode = 'P0001';
  end if;

  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then
    if new.valid_through <= now() then
      raise exception 'expired' using errcode = 'P0001';
    end if;
    new.published_at := coalesce(new.published_at, now());
    new.closed_at := null;
  end if;

  if new.status = 'closed' and (tg_op = 'INSERT' or old.status <> 'closed') then
    new.closed_at := now();
  end if;

  return new;
end;
$function$;

-- El nombre escrito también entra en el buscador.
CREATE OR REPLACE FUNCTION public.jobs_after_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'INSERT' or new.title is distinct from old.title or new.description is distinct from old.description
     or new.summary is distinct from old.summary or new.language is distinct from old.language
     or new.employer_name is distinct from old.employer_name or new.external_employer is distinct from old.external_employer then
    perform public.refresh_job_search_vector(new.id);
  end if;
  return null;
end;
$function$;

-- Vector de búsqueda.
CREATE OR REPLACE FUNCTION public.refresh_job_search_vector(p_job_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_config regconfig;
begin
  select case j.language when 'en' then 'pg_catalog.english'::regconfig else 'pg_catalog.spanish'::regconfig end
  into v_config from public.jobs j where j.id = p_job_id;

  update public.jobs j
  set search_vector =
    setweight(to_tsvector(v_config, extensions.unaccent(j.title)), 'A')
    || setweight(to_tsvector(v_config, extensions.unaccent(case when j.external_employer then coalesce(j.employer_name, '') else c.name end)), 'B')
    || setweight(to_tsvector(v_config, extensions.unaccent(coalesce((
         select string_agg(r.name, ' ') from public.job_requirements r where r.job_id = j.id), ''))), 'B')
    || setweight(to_tsvector(v_config, extensions.unaccent(regexp_replace(j.description, '<[^>]+>', ' ', 'g') || ' ' || j.summary)), 'C')
  from public.companies c
  where j.id = p_job_id and c.id = j.company_id;
end;
$function$;

-- Empleos: nombre escrito, sin enlace, logo, verificación ni tiempos de respuesta de Pistaklero.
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
    select j.*,
           case when j.external_employer then j.employer_name else c.name end as c_name,
           case when j.external_employer then null else c.slug end as c_slug,
           case when j.external_employer then null else c.logo_path end as c_logo,
           case when j.external_employer then null else c.verified_at end as c_verified,
           case when j.external_employer then 'new'::public.response_badge else coalesce(s.badge, 'new') end as c_badge,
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
        or lower(extensions.unaccent(case when j.external_employer then coalesce(j.employer_name, '') else c.name end)) like '%' || query.needle || '%'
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

-- La página de una empresa no muestra las de empresas externas.
CREATE OR REPLACE FUNCTION public.company_job_cards(p_company_id uuid)
 RETURNS TABLE(id uuid, slug text, title text, source job_source, language app_locale, seniority seniority, employment_type employment_type, work_mode work_mode, countries text[], is_global boolean, regions text[], city text, salary_min numeric, salary_max numeric, salary_currency currency, salary_period salary_period, salary_basis salary_basis, salary_negotiable boolean, published_at timestamp with time zone, company_name text, company_slug text, company_logo_path text, company_verified boolean, company_badge response_badge, requirements jsonb, total_count bigint, external_apply boolean, external_post boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select j.id, j.slug::text, j.title, j.source, j.language, j.seniority, j.employment_type, j.work_mode,
         j.countries, j.is_global, j.regions, j.city, j.salary_min, j.salary_max, j.salary_currency, j.salary_period, j.salary_basis, j.salary_negotiable,
         j.published_at, case when j.external_employer then j.employer_name else c.name end,
         case when j.external_employer then null else c.slug::text end,
         case when j.external_employer then null else c.logo_path end,
         not j.external_employer and c.verified_at is not null,
         case when j.external_employer then 'new'::public.response_badge else coalesce(st.badge, 'new') end,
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
    and not j.external_employer
    and j.status = 'published'
    and j.valid_through > now()
    and c.status <> 'suspended'
  order by j.published_at desc, j.id
  limit 100;
$function$;

-- Guardadas.
CREATE OR REPLACE FUNCTION public.saved_job_cards()
 RETURNS TABLE(id uuid, slug text, title text, source job_source, language app_locale, seniority seniority, employment_type employment_type, work_mode work_mode, countries text[], is_global boolean, regions text[], city text, salary_min numeric, salary_max numeric, salary_currency currency, salary_period salary_period, salary_basis salary_basis, salary_negotiable boolean, published_at timestamp with time zone, company_name text, company_slug text, company_logo_path text, company_verified boolean, company_badge response_badge, requirements jsonb, total_count bigint, external_apply boolean, external_post boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select j.id, j.slug::text, j.title, j.source, j.language, j.seniority, j.employment_type, j.work_mode,
         j.countries, j.is_global, j.regions, j.city, j.salary_min, j.salary_max, j.salary_currency, j.salary_period, j.salary_basis, j.salary_negotiable,
         j.published_at, case when j.external_employer then j.employer_name else c.name end,
         case when j.external_employer then null else c.slug::text end,
         case when j.external_employer then null else c.logo_path end,
         not j.external_employer and c.verified_at is not null,
         case when j.external_employer then 'new'::public.response_badge else coalesce(st.badge, 'new') end,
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

-- Ni las cuenta como ofertas abiertas.
CREATE OR REPLACE FUNCTION public.company_cards(p_query text DEFAULT NULL::text, p_saved_only boolean DEFAULT false, p_company_id uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 24, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, slug text, name text, industry text, city text, country text, cover_path text, logo_path text, verified boolean, likes_count integer, open_jobs bigint, liked boolean, saved boolean, total_count bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with q as (select public.like_needle(p_query) as needle),
  open_jobs as (
    select j.company_id, count(*) as n
    from public.jobs j
    where j.status = 'published' and j.valid_through > now() and not j.external_employer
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
$function$;

-- Salario estimado: cada empresa escrita cuenta como una empresa distinta.
CREATE OR REPLACE FUNCTION public.job_salary_estimate(p_job_id uuid)
 RETURNS TABLE(salary_low numeric, salary_median numeric, salary_high numeric, currency currency, period salary_period, basis salary_basis, sample integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with target as (
    select j.id, j.seniority, lower(extensions.unaccent(j.title)) as title, j.countries
    from public.jobs j
    where j.id = p_job_id and j.status = 'published' and j.salary_currency is null
  ),
  comparable as (
    select case when c.external_employer then coalesce(lower(trim(c.employer_name)), c.company_id::text) else c.company_id::text end as company_id,
           c.salary_currency, c.salary_period, c.salary_basis, (c.salary_min + c.salary_max) / 2 as mid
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
$function$;

-- Avisos de seguimiento, datos descargados y panel de admin: el nombre escrito.
CREATE OR REPLACE FUNCTION public.external_followups()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_row record;
  v_followups int := 0;
  v_stale int := 0;
begin
  for v_row in
    select e.candidate_id, e.job_id, j.title, j.slug::text as slug, case when j.external_employer then coalesce(j.employer_name, 'Empresa confidencial') else c.name end as company
    from public.external_applications e
    join public.jobs j on j.id = e.job_id
    left join public.companies c on c.id = j.company_id
    where e.stage in ('applied', 'contacted') and e.stage_changed_at < now() - interval '30 days' and e.stale_sent_at is null
    for update of e skip locked
  loop
    perform public.notify(v_row.candidate_id, 'external_stale',
      jsonb_build_object('job_title', v_row.title, 'job_slug', v_row.slug, 'company', v_row.company));
    -- El de 30 días ya incluye la pregunta: no hace falta además el de 14.
    update public.external_applications set stale_sent_at = now(), followup_sent_at = coalesce(followup_sent_at, now())
    where candidate_id = v_row.candidate_id and job_id = v_row.job_id;
    v_stale := v_stale + 1;
  end loop;

  for v_row in
    select e.candidate_id, e.job_id, j.title, j.slug::text as slug, case when j.external_employer then coalesce(j.employer_name, 'Empresa confidencial') else c.name end as company
    from public.external_applications e
    join public.jobs j on j.id = e.job_id
    left join public.companies c on c.id = j.company_id
    where e.stage in ('applied', 'contacted', 'interview', 'offer') and e.stage_changed_at < now() - interval '14 days' and e.followup_sent_at is null
    for update of e skip locked
  loop
    perform public.notify(v_row.candidate_id, 'external_followup',
      jsonb_build_object('job_title', v_row.title, 'job_slug', v_row.slug, 'company', v_row.company));
    update public.external_applications set followup_sent_at = now()
    where candidate_id = v_row.candidate_id and job_id = v_row.job_id;
    v_followups := v_followups + 1;
  end loop;

  return jsonb_build_object('followups', v_followups, 'stale', v_stale);
end;
$function$;

-- Mis datos.
CREATE OR REPLACE FUNCTION public.export_my_data()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'exported_at', now(),
    'account', (select jsonb_build_object('id', u.id, 'email', u.email, 'created_at', u.created_at)
                from auth.users u where u.id = (select auth.uid())),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = (select auth.uid())),
    'person', (select jsonb_build_object('first_name', pe.first_name, 'middle_name', pe.middle_name, 'last_name', pe.last_name)
               from public.people pe where pe.user_id = (select auth.uid())),
    'candidate', (select to_jsonb(c) from public.candidates c where c.user_id = (select auth.uid())),
    'skills', coalesce((select jsonb_agg(jsonb_build_object('skill', s.slug, 'level', cs.level))
                        from public.candidate_skills cs join public.skills s on s.id = cs.skill_id
                        where cs.candidate_id = (select auth.uid())), '[]'::jsonb),
    'experiences', coalesce((select jsonb_agg(to_jsonb(e)) from public.candidate_experiences e where e.candidate_id = (select auth.uid())), '[]'::jsonb),
    'education', coalesce((select jsonb_agg(to_jsonb(e)) from public.candidate_education e where e.candidate_id = (select auth.uid())), '[]'::jsonb),
    'certifications', coalesce((select jsonb_agg(to_jsonb(e)) from public.candidate_certifications e where e.candidate_id = (select auth.uid())), '[]'::jsonb),
    'projects', coalesce((select jsonb_agg(to_jsonb(e)) from public.candidate_projects e where e.candidate_id = (select auth.uid())), '[]'::jsonb),
    'salary_expectation', (select to_jsonb(s) from public.candidate_salary_expectations s where s.candidate_id = (select auth.uid())),
    'blocked_companies', coalesce((select jsonb_agg(c.name) from public.candidate_blocked_companies b
                                   join public.companies c on c.id = b.company_id where b.candidate_id = (select auth.uid())), '[]'::jsonb),
    'applications', coalesce((select jsonb_agg(jsonb_build_object(
                                'job', j.title, 'company', co.name, 'status', a.status, 'applied_at', a.created_at,
                                'rejection_message', a.rejection_message,
                                'answers', (select jsonb_agg(jsonb_build_object('question', q.prompt, 'text', aa.answer_text, 'option', aa.answer_option))
                                            from public.application_answers aa join public.job_questions q on q.id = aa.question_id
                                            where aa.application_id = a.id),
                                'history', (select jsonb_agg(jsonb_build_object('status', ev.to_status, 'at', ev.created_at) order by ev.created_at)
                                            from public.application_events ev where ev.application_id = a.id)))
                              from public.applications a join public.jobs j on j.id = a.job_id join public.companies co on co.id = j.company_id
                              where a.candidate_id = (select auth.uid())), '[]'::jsonb),
    'company_membership', (select jsonb_build_object('company', c.name, 'role', m.member_role, 'since', m.created_at)
                           from public.company_members m join public.companies c on c.id = m.company_id
                           where m.user_id = (select auth.uid())),
    'saved_jobs', coalesce((select jsonb_agg(jsonb_build_object('job', j.title, 'saved_at', s.created_at))
                            from public.saved_jobs s join public.jobs j on j.id = s.job_id
                            where s.user_id = (select auth.uid())), '[]'::jsonb),
    'posts', coalesce((select jsonb_agg(jsonb_build_object('title', p.title, 'body', p.body, 'status', p.status, 'created_at', p.created_at))
                       from public.posts p where p.author_id = (select auth.uid())), '[]'::jsonb),
    'saved_posts', coalesce((select jsonb_agg(jsonb_build_object('post', p.title, 'saved_at', s.created_at))
                             from public.saved_posts s join public.posts p on p.id = s.post_id
                             where s.user_id = (select auth.uid())), '[]'::jsonb),
    'saved_companies', coalesce((select jsonb_agg(jsonb_build_object('company', c.name, 'saved_at', s.created_at))
                                 from public.saved_companies s join public.companies c on c.id = s.company_id
                                 where s.user_id = (select auth.uid())), '[]'::jsonb),
    'external_applications', coalesce((select jsonb_agg(jsonb_build_object('job', j.title, 'company', case when j.external_employer then coalesce(j.employer_name, 'Empresa confidencial') else co.name end, 'applied_at', x.created_at, 'stage', x.stage,
                                         'history', (select coalesce(jsonb_agg(jsonb_build_object('stage', ev.stage, 'at', ev.created_at) order by ev.created_at), '[]'::jsonb)
                                                     from public.external_application_events ev where ev.candidate_id = x.candidate_id and ev.job_id = x.job_id)))
                                       from public.external_applications x join public.jobs j on j.id = x.job_id
                                       join public.companies co on co.id = j.company_id
                                       where x.candidate_id = (select auth.uid())), '[]'::jsonb),
    'notifications', coalesce((select jsonb_agg(jsonb_build_object('kind', n.kind, 'data', n.data, 'at', n.created_at, 'read_at', n.read_at))
                               from public.notifications n where n.user_id = (select auth.uid())), '[]'::jsonb),
    'reports', coalesce((select jsonb_agg(jsonb_build_object('job_id', r.job_id, 'reason', r.reason, 'at', r.created_at))
                         from public.job_reports r where r.reporter_id = (select auth.uid())), '[]'::jsonb)
  );
$function$;

-- Ofertas ocultas.
CREATE OR REPLACE FUNCTION public.admin_hidden_jobs()
 RETURNS TABLE(id uuid, title text, slug text, company_name text, reports bigint, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  return query
    select j.id, j.title, j.slug::text, case when j.external_employer then coalesce(j.employer_name, 'Empresa confidencial') else c.name end,
      (select count(*) from public.job_reports r where r.job_id = j.id), j.updated_at
    from public.jobs j
    join public.companies c on c.id = j.company_id
    where j.status = 'hidden'
    order by j.updated_at desc
    limit 50;
end;
$function$;

-- Denuncias.
CREATE OR REPLACE FUNCTION public.admin_open_reports()
 RETURNS TABLE(job_id uuid, job_title text, job_slug text, job_status job_status, company_name text, reports bigint, reasons report_reason[], details text[], first_report_id uuid, last_reported_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  return query
    select j.id, j.title, j.slug::text, j.status, case when j.external_employer then coalesce(j.employer_name, 'Empresa confidencial') else c.name end, count(*), array_agg(distinct r.reason),
           array_remove(array_agg(nullif(r.details, '')), null), (array_agg(r.id order by r.created_at))[1], max(r.created_at)
    from public.job_reports r
    join public.jobs j on j.id = r.job_id
    join public.companies c on c.id = j.company_id
    where r.status = 'open'
    group by j.id, j.title, j.slug, j.status, c.name
    order by count(*) desc, max(r.created_at) desc;
end;
$function$;

-- Borrado.
CREATE OR REPLACE FUNCTION public.admin_delete_job(p_job_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_title text;
  v_company text;
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  select j.title, case when j.external_employer then coalesce(j.employer_name, 'Empresa confidencial') else c.name end into v_title, v_company
  from public.jobs j join public.companies c on c.id = j.company_id
  where j.id = p_job_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  delete from public.jobs where id = p_job_id;
  perform public.write_audit_log('job.deleted', 'job', p_job_id::text, jsonb_build_object('title', v_title, 'company', v_company));
end;
$function$;

-- «Mis ofertas»: las de empresas externas van con las importadas (el panel y el detalle no las listan).
CREATE OR REPLACE FUNCTION public.company_job_stats(p_query text DEFAULT NULL::text, p_status text DEFAULT NULL::text, p_creator uuid DEFAULT NULL::uuid, p_mode work_mode DEFAULT NULL::work_mode, p_sort text DEFAULT 'recent'::text, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0, p_job_id uuid DEFAULT NULL::uuid, p_include_imported boolean DEFAULT false)
 RETURNS TABLE(id uuid, slug text, title text, status job_status, work_mode work_mode, seniority seniority, created_at timestamp with time zone, published_at timestamp with time zone, valid_through timestamp with time zone, created_by uuid, creator_name text, external boolean, views bigint, views_7d bigint, applications bigint, by_status jsonb, external_clicks bigint, total_count bigint, imported boolean, employer_name text, employer_confidential boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    where ((j.company_id = v_company and (coalesce(p_include_imported, false) or not j.external_employer))
           or (v_imported and j.source = 'imported' and j.external_provider = 'manual'))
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
    -- "Importada" es la de una empresa externa o de otra ficha que ve el admin; la propia, una más.
    b.source = 'imported' and (b.external_employer or b.company_id <> v_company),
    case when b.source = 'imported' and b.external_employer then b.employer_name
         when b.source = 'imported' and b.company_id <> v_company then c.name end,
    b.source = 'imported' and case when b.external_employer then b.employer_name is null
                                   else b.company_id <> v_company and c.is_confidential end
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
$function$;

-- Bloquear a Pistaklero no es bloquear a las empresas externas que publica.
CREATE OR REPLACE FUNCTION public.notify_job_matches()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      and not exists (select 1 from public.candidate_blocked_companies b where b.candidate_id = cs.candidate_id and b.company_id = j.company_id and not j.external_employer)
      and not exists (select 1 from public.applications a where a.candidate_id = cs.candidate_id and a.job_id = j.id)
    group by cs.candidate_id
  loop
    perform public.notify(v_row.candidate_id, 'job_matches', jsonb_build_object('count', v_row.jobs),
      'matches:' || to_char(now(), 'YYYY-MM-DD'));
    v_total := v_total + 1;
  end loop;
  return v_total;
end;
$function$;

-- Las empresas que creó la importación manual (y la interna "Empresa confidencial"): sus ofertas pasan a
-- la oficial con el nombre escrito y la ficha se borra. No se toca ninguna que tenga o haya tenido dueño,
-- con tablero sincronizado o con ofertas de otro origen. Una suspendida también pasa: su oferta vuelve a
-- verse (es la decisión del equipo, que la puede ocultar desde «Mis ofertas»).
create temporary table importadas on commit drop as
select c.id,
       case when c.is_confidential then null else c.name end as name,
       case when c.is_confidential or char_length(c.website_url) > 300 then null else c.website_url end as website
from public.companies c
where not c.is_official
  and public.official_company_id() is not null
  and not exists (select 1 from public.company_members m where m.company_id = c.id)
  and not exists (select 1 from public.import_sources s where s.company_id = c.id)
  -- Reclamada o transferida alguna vez (aunque después se haya ido su gente): es de alguien.
  and c.verified_at is null
  and not exists (select 1 from public.audit_log l
                  where l.action in ('company.claimed', 'company.transferred') and l.target_id = c.id::text)
  and (c.is_confidential
       or exists (select 1 from public.audit_log l where l.action = 'company.imported' and l.target_id = c.id::text))
  and not exists (select 1 from public.jobs j
                  where j.company_id = c.id and not (j.source = 'imported' and j.external_provider = 'manual'));

update public.jobs j
set company_id = public.official_company_id(),
    external_employer = true,
    employer_name = i.name,
    employer_website = i.website
from importadas i
where j.company_id = i.id;

-- Si alguien la había bloqueado, la ficha queda (sin ofertas no se lista): así, si esa empresa se registra
-- después y la reclama, el bloqueo sigue valiendo.
delete from public.companies c using importadas i
where c.id = i.id
  and not exists (select 1 from public.candidate_blocked_companies b where b.company_id = c.id);

drop function public.admin_confidential_company();
