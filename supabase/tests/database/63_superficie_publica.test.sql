begin;
\ir ../support/helpers.inc

-- Lo que alguien puede hacer con la clave pública de Supabase, sin cuenta, pegándole directo a la API
-- (mapeo de la base, descarga masiva, inyección). Las listas están escritas a mano a propósito: si una
-- migración expone algo nuevo a los visitantes, este test falla hasta que se agregue acá, revisado.
select plan(7);

-- 1) Un visitante no escribe en ninguna tabla (ni completa, ni por columnas).
select is(
  (select count(*)::int from information_schema.role_table_grants
   where grantee = 'anon' and table_schema = 'public' and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')),
  0, 'un visitante no puede escribir en ninguna tabla');
select is(
  (select count(*)::int from information_schema.column_privileges
   where grantee = 'anon' and table_schema = 'public' and privilege_type in ('INSERT', 'UPDATE')),
  0, 'ni en ninguna columna');

-- 2) Solo lee estas tablas (y RLS decide qué filas: perfiles públicos, ofertas publicadas…).
select is(
  (select array_agg(distinct table_name::text order by table_name::text) from information_schema.role_table_grants
   where grantee = 'anon' and table_schema = 'public' and privilege_type = 'SELECT'),
  array['candidate_achievements', 'candidate_certifications', 'candidate_education', 'candidate_experiences', 'candidate_projects',
        'candidate_skills', 'candidates', 'companies', 'company_response_stats', 'company_skills', 'job_questions', 'job_requirements',
        'jobs', 'people', 'posts', 'region_countries', 'skills'],
  'un visitante solo lee las tablas públicas');

-- 3) Solo llama estas funciones (las de trigger no se pueden llamar sueltas).
select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prorettype <> 'trigger'::regtype and has_function_privilege('anon', p.oid, 'EXECUTE')),
  array['applied_to_job', 'auth_role', 'can_edit_job', 'can_view_application', 'can_view_candidate', 'clean_post_tags', 'company_cards',
        'company_job_cards', 'distinct_options', 'domain_from_url', 'email_matches_domain', 'feedback_error', 'is_admin', 'is_company_owner',
        'is_free_email_domain', 'is_job_public', 'is_safe_cv_file_name', 'is_suspended', 'job_poster', 'job_salary_estimate', 'languages_valid',
        'like_needle', 'my_company_id', 'my_survey_status', 'normalize_post_tag', 'plain_inline', 'post_cards', 'prefix_tsquery', 'random_slug',
        'record_external_click', 'register_profile_view', 'round_salary', 'saved_job_cards', 'search_jobs', 'short_labels', 'slugify',
        'unread_notifications_count', 'valid_post_tags', 'visible_candidate_id'],
  'un visitante solo llama las funciones públicas');

-- 4) Toda función security definer fija su search_path (si no, se la puede engañar con objetos propios).
select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')),
  null, 'las funciones security definer fijan search_path');

-- 5) Nadie sube archivos directo a Storage: pasan por el servidor, que verifica y recodifica.
select is(
  (select count(*)::int from pg_policies where schemaname = 'storage' and tablename = 'objects' and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')),
  0, 'no hay subidas ni cambios directos a Storage');

-- 6) Texto de inyección donde va una búsqueda o un identificador: se toma como texto, no como SQL.
select tests.authenticate_as_anon();
select is(
  (select count(*)::int from public.search_jobs(p_query => $$' or '1'='1$$)) + (select count(*)::int from public.search_jobs(p_query => '{"$ne":null}')),
  0, 'la inyección en la búsqueda no trae nada');
reset role;

select * from finish();
rollback;
