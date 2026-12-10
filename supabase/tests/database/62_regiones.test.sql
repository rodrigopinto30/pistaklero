begin;
\ir ../support/helpers.inc

select plan(10);

select tests.create_profile('admin@regiones.pgtap.test', 'admin') as admin \gset
select tests.authenticate_as(:'admin');
select public.admin_upsert_unclaimed_company('Regiones SA', 'https://regiones.pgtap.test') as company \gset
reset role;

-- Una oferta remota desde LATAM (la región, no sus países) y otra desde Europa.
insert into public.jobs (company_id, source, status, title, summary, language, seniority, employment_type, work_mode, valid_through,
                         external_url, external_provider, regions)
values (:'company', 'imported', 'published', 'Regionzeta latam', 'Resumen breve.', 'es', 'senior', 'full_time', 'remote',
        now() + interval '30 days', 'https://regiones.pgtap.test/1', 'manual', array['latam'])
returning id as latam \gset
insert into public.jobs (company_id, source, status, title, summary, language, seniority, employment_type, work_mode, valid_through,
                         external_url, external_provider, regions, countries)
values (:'company', 'imported', 'published', 'Regionzeta europa', 'Resumen breve.', 'es', 'senior', 'full_time', 'remote',
        now() + interval '30 days', 'https://regiones.pgtap.test/2', 'manual', array['europe'], array['AR'])
returning id as europe \gset

select tests.authenticate_as_anon();
select ok(exists (select 1 from public.search_jobs(p_query => 'Regionzeta', p_country => 'PE') where id = :'latam'), 'filtrar por Perú encuentra la de LATAM');
select ok(not exists (select 1 from public.search_jobs(p_query => 'Regionzeta', p_country => 'PE') where id = :'europe'), 'y no la de Europa');
select ok(exists (select 1 from public.search_jobs(p_query => 'Regionzeta', p_country => 'ES') where id = :'europe'), 'filtrar por España encuentra la de Europa');
select ok(exists (select 1 from public.search_jobs(p_query => 'Regionzeta', p_country => 'AR') where id = :'europe'), 'un país elegido además de la región también cuenta');
select is((select regions from public.search_jobs(p_query => 'Regionzeta latam') where id = :'latam'), array['latam'], 'la tarjeta trae la región');
select ok(exists (select 1 from public.region_countries where region = 'latam' and country = 'PE'), 'las regiones se pueden leer');
select throws_ok($$insert into public.region_countries values ('latam', 'ZZ')$$, '42501', null, 'pero nadie las cambia');
reset role;

select throws_ok(format($$update public.jobs set regions = array['mars'] where id = %L$$, :'latam'), '23514', null, 'solo regiones que existen');
select throws_ok(format($$update public.jobs set is_global = true where id = %L$$, :'latam'), '23514', null, 'global no lleva regiones');

-- Un tablero con "Remote - LATAM": guarda la región (las que no existen, afuera).
select tests.authenticate_as(:'admin');
select public.admin_add_import_source('Regiones Tablero', 'https://regionestablero.pgtap.test', 'greenhouse', 'regiones') as source \gset
reset role;
set local role service_role;
select public.sync_import_source(:'source', '[
  {"externalId": "1", "title": "Frontend Engineer", "url": "https://boards.pgtap.test/r1", "summary": "React.", "language": "en",
   "seniority": "senior", "employmentType": "full_time", "workMode": "remote", "countries": [], "regions": ["latam", "mars", "latam"], "city": null}
]'::jsonb);
reset role;
select is((select regions from public.jobs where external_id = 'regiones:1'), array['latam'], 'el tablero guarda la región');

select * from finish();
rollback;
