begin;
\ir ../support/helpers.inc

select plan(8);

select tests.create_user('rrhh@historial.pgtap.test') as owner \gset
select tests.authenticate_as(:'owner');
select public.create_company('Historiada', 'https://historial.pgtap.test', 'es') as company \gset
reset role;
insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, salary_min, salary_max,
  salary_currency, salary_period, salary_basis, valid_through, status)
values (:'company', 'Oferta historiada', 'es', 'junior', 'full_time', 'remote', 1000, 1500, 'USD', 'month', 'gross', now() + interval '30 days', 'published')
returning id as job \gset
select tests.create_profile('ana@historial.pgtap.test', 'candidate') as ana \gset
select tests.create_profile('admin@historial.pgtap.test', 'admin') as admin \gset

-- El admin modera: oculta y borra una oferta, suspende la empresa y una cuenta.
select tests.authenticate_as(:'admin');
select public.admin_set_job_hidden(:'job', true);
select public.admin_delete_job(:'job');
select public.admin_set_company_status(:'company', 'suspended');
select public.admin_set_user_suspended(:'ana', true);

-- Lo más nuevo primero, con quién lo hizo y sobre qué (lo borrado, con el título que se guardó).
select is(
  (select array_agg(action) from public.admin_moderation_log()
   where actor_email = 'admin@historial.pgtap.test'),
  array['user.suspended', 'company.suspended', 'job.deleted', 'job.hidden'],
  'las acciones del admin, de la más nueva a la más vieja'
);
select is((select target_label from public.admin_moderation_log() where action = 'job.deleted' and actor_email = 'admin@historial.pgtap.test'),
  'Oferta historiada', 'la oferta borrada se sigue nombrando');
select is((select target_slug from public.admin_moderation_log() where action = 'job.deleted' and actor_email = 'admin@historial.pgtap.test'),
  null, 'pero ya no tiene enlace');
select is((select target_label from public.admin_moderation_log() where action = 'user.suspended' and actor_email = 'admin@historial.pgtap.test'),
  'ana@historial.pgtap.test', 'una cuenta se nombra por su email');

-- Lo que no es moderación (crear la empresa) no aparece.
select is((select count(*)::int from public.admin_moderation_log() where action = 'company.created'), 0, 'solo acciones de moderación');

-- Filtrar por tipo y paginar.
select is(
  (select array_agg(action) from public.admin_moderation_log('job') where actor_email = 'admin@historial.pgtap.test'),
  array['job.deleted', 'job.hidden'], 'filtra por tipo (ofertas)'
);
select is(
  (select count(*)::int from public.admin_moderation_log(null, (select max(id) from public.admin_moderation_log() where action = 'job.hidden' and actor_email = 'admin@historial.pgtap.test'), 50)
   where actor_email = 'admin@historial.pgtap.test'),
  0, '"Ver más" trae solo lo anterior'
);
reset role;

-- Solo el admin lo ve.
select tests.authenticate_as(:'owner');
select throws_ok('select * from public.admin_moderation_log()', 'P0001', 'not_authorized', 'nadie más ve el historial');
reset role;

select * from finish();
rollback;
