begin;
\ir ../support/helpers.inc

select plan(13);

-- Dos empresas: una recibe la postulación y la otra no.
select tests.create_user('rrhh@cv-si.pgtap.test') as owner \gset
select tests.authenticate_as(:'owner');
select public.create_company('CV Sí', 'https://cv-si.pgtap.test', 'es') as company \gset
reset role;
select tests.create_user('rrhh@cv-no.pgtap.test') as other_owner \gset
select tests.authenticate_as(:'other_owner');
select public.create_company('CV No', 'https://cv-no.pgtap.test', 'es') as other_company \gset
reset role;
insert into public.jobs (company_id, title, language, area, seniority, employment_type, work_mode, valid_through, status)
values (:'company', 'Con CV', 'es', 'technology', 'junior', 'full_time', 'remote', now() + interval '30 days', 'published');
select id as job from public.jobs where company_id = :'company' \gset

select tests.create_user('ana@cv-candidata.pgtap.test') as ana \gset
select tests.create_user('bea@cv-candidata.pgtap.test') as bea \gset
select tests.authenticate_as(:'bea');
select public.onboard_candidate('Bea', '', 'Gómez', 'Backend', 'es');
reset role;
select tests.authenticate_as(:'ana');
select public.onboard_candidate('Ana', '', 'Pérez', 'Frontend', 'es');
select format('%s/%s.pdf', :'ana', md5('cv')) as path \gset

select throws_ok(format($$select public.set_my_cv(%L, 'cv.pdf')$$, :'bea' || '/' || md5('cv') || '.pdf'), 'P0001', 'invalid_path', 'solo en la carpeta propia');
select throws_ok($$select public.set_my_cv('../otro.pdf', 'cv.pdf')$$, 'P0001', 'invalid_path', 'sin rutas raras');
select lives_ok(format($$select public.set_my_cv(%L, 'CV Ana.pdf')$$, :'path'), 'guarda su CV');
select is((select file_name from public.candidate_cvs), 'CV Ana.pdf', 'lo ve ella');
reset role;
-- El archivo (lo sube el servidor).
insert into storage.objects (bucket_id, name, owner) values ('cvs', :'path', :'ana');

-- Todavía no se postuló: nadie más lo ve.
select tests.authenticate_as(:'owner');
select is((select count(*) from public.candidate_cvs)::int, 0, 'la empresa no lo ve sin postulación');
reset role;

select tests.authenticate_as(:'ana');
select public.apply_to_job(:'job') as app \gset
reset role;

select tests.authenticate_as(:'owner');
select is((select file_name from public.candidate_cvs where candidate_id = :'ana'), 'CV Ana.pdf', 'la empresa donde se postuló ve el CV');
select is((select count(*) from storage.objects where bucket_id = 'cvs' and name = :'path')::int, 1, 'y puede leer el archivo');
reset role;

select tests.authenticate_as(:'other_owner');
select is((select count(*) from public.candidate_cvs)::int, 0, 'otra empresa no lo ve');
select is((select count(*) from storage.objects where bucket_id = 'cvs')::int, 0, 'ni el archivo');
reset role;

select tests.authenticate_as(:'bea');
select is((select count(*) from storage.objects where bucket_id = 'cvs')::int, 0, 'otra persona tampoco');
reset role;

-- Si bloquea a la empresa, deja de verlo.
insert into public.candidate_blocked_companies (candidate_id, company_id) values (:'ana', :'company');
select tests.authenticate_as(:'owner');
select is((select count(*) from storage.objects where bucket_id = 'cvs')::int, 0, 'bloqueada, no lo ve');
reset role;
delete from public.candidate_blocked_companies where candidate_id = :'ana';

-- Si retira la postulación, tampoco.
select tests.authenticate_as(:'ana');
select public.withdraw_application(:'app');
reset role;
select tests.authenticate_as(:'owner');
select is((select count(*) from public.candidate_cvs)::int, 0, 'retirada, no lo ve');
reset role;

-- Borrarlo quita la fila.
select tests.authenticate_as(:'ana');
select public.set_my_cv('', '');
select is((select count(*) from public.candidate_cvs)::int, 0, 'borrado');
reset role;

select * from finish();
rollback;
