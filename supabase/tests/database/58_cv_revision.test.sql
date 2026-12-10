begin;
\ir ../support/helpers.inc

select plan(21);

-- Arreglos de la revisión de seguridad del CV: nombres seguros, "Mi CV" que no toma una copia enviada,
-- check_can_apply y la cola de archivos para borrar.
select tests.create_user('rrhh@cv-rev.pgtap.test') as owner \gset
select tests.authenticate_as(:'owner');
select public.create_company('CV Rev', 'https://cv-rev.pgtap.test', 'es') as company \gset
reset role;
insert into public.jobs (company_id, title, language, area, seniority, employment_type, work_mode, valid_through, status)
values (:'company', 'Rev uno', 'es', 'technology', 'junior', 'full_time', 'remote', now() + interval '30 days', 'published'),
       (:'company', 'Rev dos', 'es', 'technology', 'junior', 'full_time', 'remote', now() + interval '30 days', 'published'),
       (:'company', 'Rev borrador', 'es', 'technology', 'junior', 'full_time', 'remote', now() + interval '30 days', 'draft');
select id as job from public.jobs where company_id = :'company' and title = 'Rev uno' \gset
select id as job_dos from public.jobs where company_id = :'company' and title = 'Rev dos' \gset
select id as draft from public.jobs where company_id = :'company' and title = 'Rev borrador' \gset

select tests.create_user('ana@cv-rev.pgtap.test') as ana \gset
select tests.authenticate_as(:'ana');
select public.onboard_candidate('Ana', '', 'Pérez', 'Frontend', 'es');
select format('%s/%s.pdf', :'ana', md5('uno')) as path_uno \gset
select format('%s/%s.pdf', :'ana', md5('dos')) as path_dos \gset
select format('%s/%s.pdf', :'ana', md5('mio')) as path_mio \gset

-- Nombres de archivo: siempre .pdf, sin barras, comillas ni caracteres de control.
select ok(public.is_safe_cv_file_name('CV Ana Pérez.pdf'), 'un nombre común');
select ok(not public.is_safe_cv_file_name('CV.html'), 'otra extensión, no');
select ok(not public.is_safe_cv_file_name('a/b.pdf'), 'con barra, no');
select ok(not public.is_safe_cv_file_name(E'cv\n.pdf'), 'con salto de línea, no');
select ok(not public.is_safe_cv_file_name(repeat('a', 117) || '.pdf'), 'más de 120 caracteres, no');
select ok(not public.is_safe_cv_file_name(E'CV_\u202Efdp.exe.pdf'), 'con un carácter que da vuelta el texto, no');
select throws_ok(format($$select public.apply_to_job(%L, '{}', %L, 'CV.html')$$, :'job', :'path_uno'), 'P0001', 'invalid_cv', 'postularse con un nombre que no es .pdf, no');
select throws_ok(format($$select public.set_my_cv(%L, 'CV.svg')$$, :'path_mio'), 'P0001', 'invalid_name', 'Mi CV con un nombre que no es .pdf, no');

-- check_can_apply: los mismos errores que apply_to_job, antes de subir nada.
select lives_ok(format($$select public.check_can_apply(%L)$$, :'job'), 'puede postularse');
-- Con una pregunta obligatoria: sin respuesta no pasa (así no se sube el PDF de una postulación que va a fallar).
reset role;
insert into public.job_questions (job_id, position, type, prompt, options, required)
values (:'job_dos', 1, 'single_choice', '¿Tenés auto?', array['Sí', 'No'], true);
select id as question from public.job_questions where job_id = :'job_dos' \gset
select tests.authenticate_as(:'ana');
select throws_ok(format($$select public.check_can_apply(%L, '{}')$$, :'job_dos'), 'P0001', 'answer_required', 'falta una respuesta obligatoria');
select throws_ok(format($$select public.check_can_apply(%L, %L)$$, :'job_dos', jsonb_build_object(:'question', 5)), 'P0001', 'invalid_answer', 'una opción que no existe');
select throws_ok(format($$select public.check_can_apply(%L)$$, :'draft'), 'P0001', 'job_not_available', 'un borrador, no');
select public.apply_to_job(:'job', '{}', :'path_uno', 'CV uno.pdf') as app \gset
select throws_ok(format($$select public.check_can_apply(%L)$$, :'job'), 'P0001', 'already_applied', 'ya se postuló');

-- "Mi CV" no puede tomar la copia que ya recibió la empresa.
select throws_ok(format($$select public.set_my_cv(%L, 'cv.pdf')$$, :'path_uno'), 'P0001', 'invalid_path', 'Mi CV no toma una copia enviada');
reset role;

select tests.authenticate_as(:'owner');
select throws_ok(format($$select public.check_can_apply(%L)$$, :'job'), 'P0001', 'not_candidate', 'una empresa no se postula');
reset role;

-- Nadie más que el servidor ve la cola.
select tests.authenticate_as(:'ana');
select throws_ok('select count(*) from public.storage_cleanup', '42501', null, 'la cola no se lee desde la API');
select public.apply_to_job(:'job_dos', jsonb_build_object(:'question', 0), :'path_dos', 'CV dos.pdf') as app_dos \gset
reset role;

-- Al borrar la postulación (con la oferta), su archivo queda en la cola; el de otra postulación, no.
select is((select count(*) from public.storage_cleanup where path in (:'path_uno', :'path_dos'))::int, 0, 'cola vacía al principio');
delete from public.jobs where id = :'job';
select is((select array_agg(path) from public.storage_cleanup where path in (:'path_uno', :'path_dos')), array[:'path_uno'], 'el archivo de la postulación borrada, a la cola');
select is((select count(*) from public.application_cvs where application_id = :'app_dos')::int, 1, 'la otra postulación sigue con su CV');

-- Una oferta eliminada por la empresa (archivada) deja de dejar bajar sus CV.
select tests.authenticate_as(:'owner');
select ok(public.can_download_application_cv(:'app_dos'), 'la empresa puede bajar el CV');
reset role;
update public.jobs set deleted_at = now() where id = :'job_dos';
select tests.authenticate_as(:'owner');
select ok(not public.can_download_application_cv(:'app_dos'), 'con la oferta eliminada, ya no');
reset role;

select * from finish();
rollback;
