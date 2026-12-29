begin;
\ir ../support/helpers.inc

select plan(18);

select tests.create_user('rrhh@fin.pgtap.test') as owner \gset
select tests.authenticate_as(:'owner');
select public.create_company('Fin', 'https://fin.pgtap.test', 'es') as company \gset
reset role;
insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, salary_min, salary_max,
  salary_currency, salary_period, salary_basis, valid_through, status)
values
  (:'company', 'Oferta a finalizar', 'es', 'junior', 'full_time', 'remote', 1000, 1500, 'USD', 'month', 'gross', now() + interval '30 days', 'published'),
  (:'company', 'Oferta a eliminar', 'es', 'junior', 'full_time', 'remote', 1000, 1500, 'USD', 'month', 'gross', now() + interval '30 days', 'published');
select id as job from public.jobs where title = 'Oferta a finalizar' \gset
select id as job2 from public.jobs where title = 'Oferta a eliminar' \gset

-- Dos candidatas: una sigue en carrera y otra ya fue descartada.
select tests.create_user('ana@fin-candidata.pgtap.test') as ana \gset
select tests.authenticate_as(:'ana');
select public.onboard_candidate('Ana', '', 'Pérez', 'Frontend', 'es');
select public.apply_to_job(:'job') as open_app \gset
select public.apply_to_job(:'job2') as open_app2 \gset
reset role;
select tests.create_user('bea@fin-candidata.pgtap.test') as bea \gset
select tests.authenticate_as(:'bea');
select public.onboard_candidate('Bea', '', 'Gómez', 'Backend', 'es');
select public.apply_to_job(:'job') as rejected_app \gset
reset role;
select tests.authenticate_as(:'owner');
select public.change_application_status(:'rejected_app', 'rejected', '', 'skills');

select throws_ok(format($$select public.end_job_search(%L, null)$$, :'job'), 'P0001', 'reason_required', 'finalizar pide cómo terminó');
reset role;

select tests.authenticate_as(:'ana');
select throws_ok(format($$select public.end_job_search(%L, 'filled')$$, :'job'), 'P0001', 'not_authorized', 'solo la empresa la finaliza');
reset role;

-- Con la bandera de emails de etapa prendida (dentro de esta transacción), el cierre manda su email con cómo terminó.
update public.app_flags set enabled = true where name = 'status_emails';
select tests.authenticate_as(:'owner');
select is(public.end_job_search(:'job', 'filled'), 1, 'cierra solo las postulaciones abiertas');
select is((select status from public.jobs where id = :'job'), 'ended'::public.job_status, 'la oferta queda finalizada');
select throws_ok(format($$select public.end_job_search(%L, 'cancelled')$$, :'job'), 'P0001', 'invalid_transition', 'no se finaliza dos veces');
-- Volver a publicarla no la reabre.
update public.jobs set status = 'published' where id = :'job';
select is((select status from public.jobs where id = :'job'), 'ended'::public.job_status, 'una búsqueda finalizada no se reabre');
reset role;

select is((select status from public.applications where id = :'open_app'), 'job_closed'::public.application_status, 'la abierta pasa a Búsqueda finalizada');
select is((select status from public.applications where id = :'rejected_app'), 'rejected'::public.application_status, 'la descartada queda como estaba');
select is((select actor_type from public.application_events where application_id = :'open_app' and to_status = 'job_closed'), 'system'::public.actor_type, 'queda en el historial');
select ok(exists (select 1 from public.notifications where user_id = :'ana' and kind = 'application_status' and data->>'status' = 'job_closed'), 'le llega el aviso en la campana');
select is((select payload->>'endReason' from public.email_outbox where dedupe_key = 'status:' || :'open_app' || ':job_closed'), 'filled', 'y el email, con cómo terminó');
select ok(not exists (select 1 from public.notifications where user_id = :'bea' and data->>'status' = 'job_closed'), 'a quien ya estaba descartada no se le avisa');

-- Quien se postuló sigue viendo la oferta (con su título) en su historial; otra persona no.
select tests.authenticate_as(:'ana');
select is((select title from public.jobs where id = :'job'), 'Oferta a finalizar', 'la postulante ve la oferta finalizada');
reset role;
select tests.create_user('otra@fin.pgtap.test') as otra \gset
select tests.authenticate_as(:'otra');
select is((select count(*)::int from public.jobs where id = :'job'), 0, 'quien no se postuló no la ve');
reset role;

-- Eliminar una oferta también finaliza la búsqueda (como cancelada). Con la bandera como la deja la migración
-- (apagada) no sale ningún email: la persona se entera por la campana.
update public.app_flags set enabled = false where name = 'status_emails';
select tests.authenticate_as(:'owner');
select public.delete_my_job(:'job2');
reset role;
select is((select status from public.applications where id = :'open_app2'), 'job_closed'::public.application_status, 'eliminar la oferta cierra sus postulaciones');
select is((select end_reason from public.jobs where id = :'job2'), 'cancelled'::public.search_end_reason, 'y la búsqueda queda cancelada');
select is((select count(*)::int from public.email_outbox where dedupe_key = 'status:' || :'open_app2' || ':job_closed'), 0, 'con la bandera apagada, sin email');
select ok(exists (select 1 from public.notifications where user_id = :'ana' and kind = 'application_status' and data->>'status' = 'job_closed' and data->>'job_title' <> ''),
  'pero le llega el aviso en la campana');

select * from finish();
rollback;
