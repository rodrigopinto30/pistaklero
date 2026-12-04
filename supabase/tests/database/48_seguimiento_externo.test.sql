begin;
\ir ../support/helpers.inc

select plan(14);

select tests.create_user('rrhh@ext.pgtap.test') as owner \gset
select tests.authenticate_as(:'owner');
select public.create_company('Ext', 'https://ext.pgtap.test', 'es') as company \gset
reset role;
insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, salary_min, salary_max,
  salary_currency, salary_period, salary_basis, valid_through, status, external_url)
values
  (:'company', 'Externa uno', 'es', 'junior', 'full_time', 'remote', 1000, 1500, 'USD', 'month', 'gross', now() + interval '30 days', 'published', 'https://ext.pgtap.test/uno'),
  (:'company', 'Externa dos', 'es', 'junior', 'full_time', 'remote', 1000, 1500, 'USD', 'month', 'gross', now() + interval '30 days', 'published', 'https://ext.pgtap.test/dos');
select id as job from public.jobs where title = 'Externa uno' \gset
select id as job2 from public.jobs where title = 'Externa dos' \gset

select tests.create_user('ana@ext-candidata.pgtap.test') as ana \gset
select tests.authenticate_as(:'ana');
select public.onboard_candidate('Ana', '', 'Pérez', 'Frontend', 'es');
select public.record_external_application(:'job');
select public.record_external_application(:'job2');

select is((select stage from public.external_applications where job_id = :'job'), 'applied'::public.external_stage, 'arranca en "Me postulé"');
select lives_ok(format($$select public.set_external_stage(%L, 'interview')$$, :'job'), 'la persona marca su etapa');
select is((select stage from public.external_applications where job_id = :'job'), 'interview'::public.external_stage, 'y queda guardada');
select is((select count(*)::int from public.external_application_events where job_id = :'job'), 1, 'con su evento para la línea de tiempo');
select lives_ok(format($$select public.set_external_stage(%L, 'interview')$$, :'job'), 'repetir la misma etapa no falla');
select is((select count(*)::int from public.external_application_events where job_id = :'job'), 1, 'ni duplica el evento');
select throws_ok(format($$select public.set_external_stage(%L, 'offer')$$, gen_random_uuid()), 'P0001', 'not_found', 'no se marca una postulación que no existe');
reset role;

-- Es privado: ni la empresa ni otra persona lo ven, ni pueden cambiarlo.
select tests.authenticate_as(:'owner');
select is((select count(*)::int from public.external_applications), 0, 'la empresa no ve el seguimiento');
select is((select count(*)::int from public.external_application_events), 0, 'ni su historial');
select throws_ok(format($$select public.set_external_stage(%L, 'rejected')$$, :'job'), 'P0001', 'not_found', 'ni puede cambiarlo');
reset role;

-- Recordatorios: a los 14 días sin novedades, y a los 30 la sugerencia de "Sin respuesta" (una sola vez).
update public.external_applications set stage_changed_at = now() - interval '15 days' where job_id = :'job';
update public.external_applications set stage_changed_at = now() - interval '31 days' where job_id = :'job2';
-- (La base de desarrollo puede tener otras postulaciones viejas: se miran solo las de Ana.)
select public.external_followups();
select is(
  (select array_agg(kind::text order by kind::text) from public.notifications where user_id = :'ana' and kind in ('external_followup', 'external_stale')),
  array['external_followup', 'external_stale'], 'un recordatorio de 14 días y una sugerencia de 30'
);
select ok(exists (select 1 from public.notifications where user_id = :'ana' and kind = 'external_followup' and data->>'job_title' = 'Externa uno'), 'le llega el recordatorio');
select ok(exists (select 1 from public.notifications where user_id = :'ana' and kind = 'external_stale' and data->>'job_title' = 'Externa dos'), 'y la sugerencia de "Sin respuesta"');
select public.external_followups();
select is((select count(*)::int from public.notifications where user_id = :'ana' and kind in ('external_followup', 'external_stale')), 2, 'no se repiten');

select * from finish();
rollback;
