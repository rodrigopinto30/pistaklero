begin;
\ir ../support/helpers.inc

select plan(19);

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
values (:'company', 'Con CV', 'es', 'technology', 'junior', 'full_time', 'remote', now() + interval '30 days', 'published'),
       (:'company', 'Sin CV', 'es', 'technology', 'junior', 'full_time', 'remote', now() + interval '30 days', 'published');
select id as job from public.jobs where company_id = :'company' and title = 'Con CV' \gset
select id as job_sin from public.jobs where company_id = :'company' and title = 'Sin CV' \gset

select tests.create_user('ana@cv-candidata.pgtap.test') as ana \gset
select tests.create_user('bea@cv-candidata.pgtap.test') as bea \gset
select tests.authenticate_as(:'bea');
select public.onboard_candidate('Bea', '', 'Gómez', 'Backend', 'es');
reset role;
select tests.authenticate_as(:'ana');
select public.onboard_candidate('Ana', '', 'Pérez', 'Frontend', 'es');
select format('%s/%s.pdf', :'ana', md5('cv')) as path \gset
select format('%s/%s.pdf', :'ana', md5('postulacion')) as app_path \gset

-- "Mi CV".
select throws_ok(format($$select public.set_my_cv(%L, 'cv.pdf')$$, :'bea' || '/' || md5('cv') || '.pdf'), 'P0001', 'invalid_path', 'solo en la carpeta propia');
select throws_ok($$select public.set_my_cv('../otro.pdf', 'cv.pdf')$$, 'P0001', 'invalid_path', 'sin rutas raras');
select lives_ok(format($$select public.set_my_cv(%L, 'CV Ana.pdf')$$, :'path'), 'guarda su CV');
select is((select file_name from public.candidate_cvs), 'CV Ana.pdf', 'lo ve ella');
reset role;
-- Los archivos (los sube el servidor).
insert into storage.objects (bucket_id, name, owner) values ('cvs', :'path', :'ana'), ('cvs', :'app_path', :'ana');

-- El CV adjunto tiene que ser una copia en la carpeta propia (nunca el archivo de "Mi CV").
select tests.authenticate_as(:'ana');
select throws_ok(format($$select public.apply_to_job(%L, '{}', %L, 'cv.pdf')$$, :'job', :'path'), 'P0001', 'invalid_cv', 'no el archivo de Mi CV');
select throws_ok(format($$select public.apply_to_job(%L, '{}', %L, 'cv.pdf')$$, :'job', :'bea' || '/' || md5('x') || '.pdf'), 'P0001', 'invalid_cv', 'no en otra carpeta');
select public.apply_to_job(:'job', '{}', :'app_path', 'CV para la oferta.pdf') as app \gset
select public.apply_to_job(:'job_sin') as app_sin \gset
select is((select file_name from public.application_cvs where application_id = :'app'), 'CV para la oferta.pdf', 've el CV que adjuntó');
reset role;

-- La empresa: solo el CV adjunto a la postulación, nunca "Mi CV".
select tests.authenticate_as(:'owner');
select is((select count(*) from public.candidate_cvs)::int, 0, 'la empresa no ve Mi CV');
select is((select file_name from public.application_cvs where application_id = :'app'), 'CV para la oferta.pdf', 've el CV adjunto');
select is((select count(*) from public.application_cvs where application_id = :'app_sin')::int, 0, 'sin CV adjunto, nada');
select is((select array_agg(name) from storage.objects where bucket_id = 'cvs'), array[:'app_path'], 'solo puede leer el archivo adjunto');
select ok(public.can_download_application_cv(:'app'), 'puede descargarlo');
reset role;

select tests.authenticate_as(:'other_owner');
select is((select count(*) from public.application_cvs)::int, 0, 'otra empresa no lo ve');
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
select is((select count(*) from public.application_cvs)::int, 0, 'retirada, no lo ve');
reset role;

-- Borrar "Mi CV" quita la fila (el adjunto queda).
select tests.authenticate_as(:'ana');
select public.set_my_cv('', '');
select is((select count(*) from public.candidate_cvs)::int, 0, 'borrado');
select is((select count(*) from public.application_cvs)::int, 1, 'el adjunto sigue');
reset role;

select * from finish();
rollback;
