begin;
\ir ../support/helpers.inc

-- Lo que alguien puede hacer con la clave pública de Supabase, sin cuenta, pegándole directo a la API
-- (mapeo de la base, descarga masiva, inyección, llenar la base). Las listas están escritas a mano a
-- propósito: si una migración expone algo nuevo a los visitantes, este test falla hasta que se agregue
-- acá, revisado.
select plan(24);

-- 1) Un visitante no escribe en ninguna tabla (ni completa, ni por columnas).
select is(
  (select count(*)::int from information_schema.role_table_grants
   where grantee = 'anon' and table_schema = 'public' and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')),
  0, 'un visitante no puede escribir en ninguna tabla');
select is(
  (select count(*)::int from information_schema.column_privileges
   where grantee = 'anon' and table_schema = 'public' and privilege_type in ('INSERT', 'UPDATE')),
  0, 'ni en ninguna columna');

-- 2) Solo lee estas tablas (y RLS decide qué filas: ofertas publicadas…). Las personas no están: los perfiles se leen
--    solo con sesión (`candidates`, `candidate_*` y `people`); la muestra de Talento y el autor de cada publicación
--    llegan por funciones `security definer` (`talent_cards`, `post_cards`).
select is(
  (select array_agg(distinct table_name::text order by table_name::text) from information_schema.role_table_grants
   where grantee = 'anon' and table_schema = 'public' and privilege_type = 'SELECT'),
  array['companies', 'company_response_stats', 'company_skills', 'job_questions', 'job_requirements',
        'jobs', 'posts', 'region_countries', 'skills'],
  'un visitante solo lee las tablas públicas');
-- Lo mismo, dicho a las claras: ninguna tabla de personas, aunque el perfil sea público.
select is(
  (select count(*)::int from unnest(array['candidates', 'candidate_skills', 'candidate_experiences', 'candidate_education',
     'candidate_certifications', 'candidate_projects', 'candidate_achievements', 'people']) as t
   where has_table_privilege('anon', 'public.' || t, 'SELECT')),
  0, 'un visitante no lee perfiles de personas con la clave pública');
select is(
  (select count(*)::int from pg_policies
   where schemaname = 'public' and roles && array['anon', 'public']::name[] and (tablename in ('candidates', 'people') or tablename like 'candidate\_%')),
  0, 'y esas tablas no tienen políticas abiertas a visitantes (ni sin rol, que también los alcanza)');

-- 3) Solo llama estas funciones (las de trigger no se pueden llamar sueltas). Ninguna escribe.
--    Las del perfil (`can_view_candidate`, `visible_candidate_id`, `register_profile_view`) son solo para quien ingresó.
--    talent_cards (Talento para todos): a un visitante le devuelve solo perfiles públicos, 8 filas como máximo, sin
--    desplazamiento y con el total tapado (lo prueba 29_talent).
select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prorettype <> 'trigger'::regtype and has_function_privilege('anon', p.oid, 'EXECUTE')),
  array['applied_to_job', 'auth_role', 'clean_post_tags', 'company_cards', 'company_job_cards', 'distinct_options',
        'domain_from_url', 'email_matches_domain', 'feedback_error', 'is_admin', 'is_free_email_domain', 'is_job_public', 'is_safe_cv_file_name',
        'is_suspended', 'job_poster', 'job_salary_estimate', 'languages_valid', 'like_needle', 'my_company_id', 'normalize_post_tag',
        'plain_inline', 'post_cards', 'prefix_tsquery', 'random_slug', 'round_salary', 'salary_reference', 'search_jobs', 'short_labels', 'slugify', 'talent_cards', 'valid_post_tags'],
  'un visitante solo llama las funciones públicas');

-- 4) Las funciones nuevas no nacen ejecutables por visitantes.
create function public.pgtap_funcion_nueva() returns int language sql as 'select 1';
select ok(not has_function_privilege('anon', 'public.pgtap_funcion_nueva()', 'EXECUTE'), 'una función nueva no la llama un visitante');
-- Las cuentas y el servidor sí, en cualquier entorno (no depende de lo que traiga la base al crearse).
select ok(has_function_privilege('authenticated', 'public.pgtap_funcion_nueva()', 'EXECUTE')
          and has_function_privilege('service_role', 'public.pgtap_funcion_nueva()', 'EXECUTE'),
  'pero sí una cuenta y el servidor');

-- 5) Toda función security definer fija search_path vacío (si no, se la puede engañar con objetos propios).
select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c = 'search_path=""')),
  null, 'las funciones security definer fijan search_path vacío');

-- 6) Storage: nadie sube directo (pasa por el servidor, que verifica y recodifica); solo estos buckets
--    son públicos (imágenes recodificadas) y los CV se leen solo con permiso.
select is(
  (select count(*)::int from pg_policies where schemaname = 'storage' and tablename = 'objects' and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')),
  0, 'no hay subidas ni cambios directos a Storage');
select is(
  (select array_agg(id order by id) from storage.buckets where public),
  array['avatars', 'candidate-covers', 'company-covers', 'company-logos', 'project-previews'],
  'solo las imágenes son públicas (los CV no)');
select is(
  (select array_agg(policyname::text || ' ' || roles::text order by policyname) from pg_policies where schemaname = 'storage' and tablename = 'objects'),
  array['cvs: la persona o las empresas donde se postuló {authenticated}'],
  'la única lectura con política es la de los CV, solo para cuentas');

-- 7) Texto de inyección en la búsqueda: se toma como texto. Hay una oferta que la palabra real encuentra.
select tests.create_profile('admin@superficie.pgtap.test', 'admin') as admin \gset
select tests.authenticate_as(:'admin');
select public.admin_upsert_unclaimed_company('Superficie SA', 'https://superficie.pgtap.test') as company \gset
reset role;
insert into public.jobs (company_id, source, status, title, summary, language, seniority, employment_type, work_mode, valid_through,
                         external_url, external_provider)
values (:'company', 'imported', 'published', 'Inyectazeta analista', 'Resumen breve.', 'es', 'senior', 'full_time', 'remote',
        now() + interval '30 days', 'https://superficie.pgtap.test/1', 'manual')
returning id as job \gset

select tests.authenticate_as_anon();
select is((select count(*)::int from public.search_jobs(p_query => 'Inyectazeta')), 1, 'la palabra real encuentra la oferta');
select is(
  (select count(*)::int from public.search_jobs(p_query => $$' or '1'='1$$))
  + (select count(*)::int from public.search_jobs(p_query => '{"$ne":null}'))
  + (select count(*)::int from public.search_jobs(p_query => $$x%' or title like '%$$)),
  0, 'la inyección sola no trae nada');
select is((select count(*)::int from public.search_jobs(p_query => $$Inyectazeta' or '1'='1$$)), 1,
  'con la palabra real trae solo esa oferta, no todas');

-- 8) Clics en "Ver la publicación original": un visitante no puede registrar en bucle.
select throws_ok(format($$select public.register_external_click(%L, %L)$$, :'job', repeat('a', 64)), '42501', null,
  'un visitante no llama la función que registra clics');
reset role;
select is(to_regprocedure('public.record_external_click(uuid)'), null, 'la versión vieja (escribía sin límite) ya no existe');

set local role service_role;
select public.register_external_click(:'job', repeat('a', 64)) from generate_series(1, 5);
select public.register_external_click(:'job', repeat('b', 64));
select public.register_external_click(:'job', 'bot');
reset role;
select is((select count(*)::int from public.external_apply_clicks where job_id = :'job'), 2, 'una vez por visitante y día; los robots no cuentan');

select ok(not has_function_privilege('authenticated', 'public.register_external_click(uuid,text,uuid)', 'EXECUTE'),
  'una cuenta tampoco (podría inventar visitantes o atribuirle clics a otra persona)');

-- Tope por oferta y día: con 1999 el siguiente cuenta; con 2000, ya no.
insert into public.external_apply_clicks (job_id, visitor)
select :'job', encode(sha256(i::text::bytea), 'hex') from generate_series(1, 1997) i;
set local role service_role;
select public.register_external_click(:'job', repeat('c', 64));
reset role;
select is((select count(*)::int from public.external_apply_clicks where job_id = :'job'), 2000, 'el clic 2000 de la oferta cuenta');
set local role service_role;
select public.register_external_click(:'job', repeat('d', 64));
reset role;
select is((select count(*)::int from public.external_apply_clicks where job_id = :'job'), 2000, 'el 2001 ya no');

-- Tope de todo el sitio por día (20 000): el relleno va a la primera oferta y el clic a otra sin clics.
insert into public.jobs (company_id, source, status, title, summary, language, seniority, employment_type, work_mode, valid_through,
                         external_url, external_provider)
values (:'company', 'imported', 'published', 'Inyectazeta otra', 'Resumen breve.', 'es', 'senior', 'full_time', 'remote',
        now() + interval '30 days', 'https://superficie.pgtap.test/2', 'manual')
returning id as other \gset
insert into public.external_apply_clicks (job_id, visitor)
select :'job', encode(sha256(('o' || i)::bytea), 'hex') from generate_series(1, 19999 - (select count(*)::int from public.external_apply_clicks where clicked_on = current_date)) i;
set local role service_role;
select public.register_external_click(:'other', repeat('e', 64));
select public.register_external_click(:'other', repeat('f', 64));
reset role;
select is((select count(*)::int from public.external_apply_clicks where clicked_on = current_date), 20000, 'hasta 20 000 clics por día en todo el sitio');

-- La limpieza diaria olvida la clave del visitante de los días anteriores (el clic queda contado).
update public.external_apply_clicks set clicked_on = current_date - 1 where job_id = :'job' and visitor = repeat('a', 64);
set local role service_role;
select public.purge_job_view_keys();
reset role;
select is((select visitor from public.external_apply_clicks where job_id = :'job' and clicked_on = current_date - 1), null,
  'la clave del visitante se borra al día siguiente');
select isnt((select count(*)::int from public.external_apply_clicks where job_id = :'job' and visitor is not null), 0, 'las de hoy quedan');

select * from finish();
rollback;
