begin;
\ir ../support/helpers.inc

select plan(18);

select tests.create_user('rrhh@devolucion.pgtap.test') as owner \gset
select tests.authenticate_as(:'owner');
select public.create_company('Devolución', 'https://devolucion.pgtap.test', 'es') as company \gset
reset role;
insert into public.jobs (company_id, title, language, area, seniority, employment_type, work_mode, salary_min, salary_max,
  salary_currency, salary_period, salary_basis, valid_through, status)
values
  (:'company', 'Full Stack', 'es', 'technology', 'junior', 'full_time', 'remote', 1000, 1500, 'USD', 'month', 'gross', now() + interval '30 days', 'published'),
  (:'company', 'Cubierta', 'es', 'technology', 'junior', 'full_time', 'remote', 1000, 1500, 'USD', 'month', 'gross', now() + interval '30 days', 'published'),
  (:'company', 'Cancelada', 'es', 'technology', 'junior', 'full_time', 'remote', 1000, 1500, 'USD', 'month', 'gross', now() + interval '30 days', 'published');
select id as job from public.jobs where title = 'Full Stack' and company_id = :'company' \gset
select id as filled_job from public.jobs where title = 'Cubierta' and company_id = :'company' \gset
select id as cancelled_job from public.jobs where title = 'Cancelada' and company_id = :'company' \gset

select tests.create_user('ana@devolucion-candidata.pgtap.test') as ana \gset
select tests.authenticate_as(:'ana');
select public.onboard_candidate('Ana', '', 'Pérez', 'Frontend', 'es');
select public.apply_to_job(:'job') as app \gset
select public.apply_to_job(:'filled_job') as filled_app \gset
select public.apply_to_job(:'cancelled_job') as cancelled_app \gset
reset role;

-- Descartar. Con la bandera de emails de etapa prendida (dentro de esta transacción, que se deshace) el descarte
-- manda su email con lo priorizado; apagada, que es como la deja la migración, solo avisa la campana (más abajo).
update public.app_flags set enabled = true where name = 'status_emails';
select tests.authenticate_as(:'ana');
select throws_ok(format($$select public.reject_application(%L, 'x', '{React}', '{}')$$, :'app'), 'P0001', 'not_authorized', 'solo la empresa descarta');
reset role;
select tests.authenticate_as(:'owner');
select throws_ok(format($$select public.reject_application(%L, 'x', '{}', '{}')$$, :'app'), 'P0001', 'feedback_required', 'pide al menos una opción');
select throws_ok(format($$select public.reject_application(%L, 'x', '{a,b,c}', '{experience,leadership,salary}')$$, :'app'), 'P0001', 'feedback_required', 'como mucho 5');
select throws_ok(format($$select public.reject_application(%L, 'x', '{React}', '{simpatia}')$$, :'app'), 'P0001', 'invalid_feedback', 'solo criterios de la lista');
select throws_ok(format($$select public.reject_application(%L, 'x', '{React,React}', '{}')$$, :'app'), 'P0001', 'invalid_feedback', 'sin repetidos');
select throws_ok(format($$select public.reject_application(%L, 'x', %L, '{}')$$, :'app', array[repeat('a', 61)]), 'P0001', 'invalid_feedback', 'habilidades cortas');
select throws_ok(format($$select public.reject_application(%L, %L, '{React}', '{}')$$, :'app', repeat('a', 1001)), 'P0001', 'message_too_long', 'mensaje hasta 1000');
select lives_ok(format($$select public.reject_application(%L, 'Gracias por postularte', '{React.js,TypeScript}', '{leadership}')$$, :'app'), 'descarta con la devolución');
select throws_ok(format($$select public.reject_application(%L, 'x', '{React}', '{}')$$, :'app'), 'P0001', 'invalid_transition', 'no se descarta dos veces');
reset role;

select results_eq(
  format($$select status::text, feedback_skills, feedback_criteria, rejection_message, rejection_reason::text from public.applications where id = %L$$, :'app'),
  $$values ('rejected', '{React.js,TypeScript}'::text[], '{leadership}'::text[], 'Gracias por postularte', null::text)$$,
  'guarda la devolución y el mensaje'
);
select is(
  (select payload->'skills' from public.email_outbox where dedupe_key = 'status:' || :'app' || ':rejected'),
  '["React.js", "TypeScript"]'::jsonb,
  'el email lleva lo priorizado'
);

-- Finalizar con el puesto cubierto: la misma devolución para quienes seguían en proceso.
update public.app_flags set enabled = false where name = 'status_emails';
select tests.authenticate_as(:'owner');
select throws_ok(format($$select public.finish_job_search(%L, 'filled', 'x', '{}', '{}')$$, :'filled_job'), 'P0001', 'feedback_required', 'cubierto con gente en proceso pide qué se priorizó');
select is(public.finish_job_search(:'filled_job', 'filled', 'Ya cubrimos el puesto', '{SQL}', '{experience}'), 1, 'cierra la postulación abierta');
-- Cancelada: sin criterios, solo el mensaje.
select throws_ok(format($$select public.finish_job_search(%L, 'cancelled', 'x', '{SQL}', '{}')$$, :'cancelled_job'), 'P0001', 'invalid_feedback', 'cancelar no lleva criterios');
select is(public.finish_job_search(:'cancelled_job', 'cancelled', 'Cancelamos la búsqueda', '{}', '{}'), 1, 'cancela con mensaje');
reset role;

select is((select count(*)::int from public.email_outbox where dedupe_key in ('status:' || :'filled_app' || ':job_closed', 'status:' || :'cancelled_app' || ':job_closed')), 0,
  'con la bandera apagada, finalizar la búsqueda no manda ningún email');
select is((select count(*)::int from public.notifications where user_id = :'ana' and kind = 'application_status' and data->>'status' = 'job_closed'), 2,
  'pero la devolución llega a la campana y se ve en Mis postulaciones');
select results_eq(
  format($$select status::text, feedback_skills, feedback_criteria, rejection_message from public.applications where id in (%L, %L) order by rejection_message desc$$, :'filled_app', :'cancelled_app'),
  $$values ('job_closed', '{SQL}'::text[], '{experience}'::text[], 'Ya cubrimos el puesto'), ('job_closed', '{}'::text[], '{}'::text[], 'Cancelamos la búsqueda')$$,
  'cada postulación cerrada lleva su devolución'
);

select * from finish();
rollback;
