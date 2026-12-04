begin;
\ir ../support/helpers.inc

select plan(7);

select tests.create_user('rrhh@lect.pgtap.test') as owner \gset
select tests.authenticate_as(:'owner');
select public.create_company('Lect', 'https://lect.pgtap.test', 'es') as company \gset

-- 10 por día por empresa.
select is((select count(*)::int from (select public.take_job_import_slot() as r from generate_series(1, 10)) s where r = 'ok'), 10, 'la empresa tiene 10 lecturas por día');
select is(public.take_job_import_slot(), 'company_limit', 'la 11ª ya no');
reset role;

-- Pasado un día, se liberan.
update public.job_imports set created_at = now() - interval '25 hours' where company_id = :'company';
select tests.authenticate_as(:'owner');
select is(public.take_job_import_slot(), 'ok', 'al otro día vuelve a tener');
reset role;

-- El tope del sitio (200 por día) frena a cualquier empresa.
insert into public.job_imports (company_id) select :'company' from generate_series(1, 199);
select tests.create_user('rrhh@otra-lect.pgtap.test') as other \gset
select tests.authenticate_as(:'other');
select public.create_company('Otra Lect', 'https://otra-lect.pgtap.test', 'es');
select is(public.take_job_import_slot(), 'site_limit', 'con el tope del sitio, otra empresa tampoco');
reset role;

-- Solo para empresas; la tabla no se ve desde afuera.
select tests.create_user('cand@lect.pgtap.test') as cand \gset
select tests.authenticate_as(:'cand');
select public.onboard_candidate('Cand', '', 'Lect', 'Dev', 'es');
select throws_ok('select public.take_job_import_slot()', 'P0001', 'not_authorized', 'una candidata no puede');
select throws_ok('select count(*) from public.job_imports', '42501', null, 'ni leer la tabla');
reset role;
select tests.authenticate_as_anon();
select throws_ok('select public.take_job_import_slot()', '42501', null, 'sin sesión, tampoco');
reset role;

select * from finish();
rollback;
