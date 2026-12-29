begin;
\ir ../support/helpers.inc

select plan(111);

-- ---------------------------------------------------------------------------------------------------------------------
-- Armado: dos empresas (la primera con dueña y dos integrantes), una oferta con ocho postulantes, otra con cinco, una
-- eliminada, una externa y una de la otra empresa.
-- ---------------------------------------------------------------------------------------------------------------------
select tests.create_user('rrhh@masivas.pgtap.test') as o1 \gset
select tests.authenticate_as(:'o1');
select public.create_company('Masivas SA', 'https://masivas.pgtap.test', 'es') as c1 \gset
reset role;
select tests.create_profile('m1@masivas.pgtap.test', 'recruiter') as m1 \gset
select tests.create_profile('m2@masivas.pgtap.test', 'recruiter') as m2 \gset
select tests.create_profile('susp@masivas.pgtap.test', 'recruiter') as susp \gset
insert into public.company_members (company_id, user_id, member_role)
values (:'c1', :'m1', 'member'), (:'c1', :'m2', 'member'), (:'c1', :'susp', 'member');
insert into public.people (user_id, first_name, last_name) values (:'o1', 'Olga', 'Dueña'), (:'m1', 'Mario', 'Uno'), (:'m2', 'Mara', 'Dos');
update public.profiles set suspended_at = now() where id = :'susp';
select tests.create_profile('admin@masivas.pgtap.test', 'admin') as adm \gset
insert into public.company_members (company_id, user_id, member_role) values (public.official_company_id(), :'adm', 'owner');

select tests.create_user('rrhh@otra-masivas.pgtap.test') as o2 \gset
select tests.authenticate_as(:'o2');
select public.create_company('Otra Masivas SA', 'https://otra-masivas.pgtap.test', 'es') as c2 \gset
reset role;

insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, salary_min, salary_max,
  salary_currency, salary_period, salary_basis, valid_through, status)
values (:'c1', 'Oferta masiva', 'es', 'junior', 'full_time', 'remote', 1000, 1500, 'USD', 'month', 'gross', now() + interval '30 days', 'published')
returning id as j1 \gset
insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, salary_min, salary_max,
  salary_currency, salary_period, salary_basis, valid_through, status)
values (:'c2', 'Oferta de la otra', 'es', 'junior', 'full_time', 'remote', 1000, 1500, 'USD', 'month', 'gross', now() + interval '30 days', 'published')
returning id as j2 \gset
insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, salary_min, salary_max,
  salary_currency, salary_period, salary_basis, valid_through, status)
values (public.official_company_id(), 'Oferta externa', 'es', 'junior', 'full_time', 'remote', 1000, 1500, 'USD', 'month', 'gross', now() + interval '30 days', 'published')
returning id as j3 \gset
insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, salary_min, salary_max,
  salary_currency, salary_period, salary_basis, valid_through, status)
values (public.official_company_id(), 'Oferta oficial común', 'es', 'junior', 'full_time', 'remote', 1000, 1500, 'USD', 'month', 'gross', now() + interval '30 days', 'published')
returning id as j3b \gset
insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, salary_min, salary_max,
  salary_currency, salary_period, salary_basis, valid_through, status)
values (:'c1', 'Oferta eliminada', 'es', 'junior', 'full_time', 'remote', 1000, 1500, 'USD', 'month', 'gross', now() + interval '30 days', 'published')
returning id as j4 \gset
insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, salary_min, salary_max,
  salary_currency, salary_period, salary_basis, valid_through, status)
values (:'c1', 'Oferta de mensajes', 'es', 'junior', 'full_time', 'remote', 1000, 1500, 'USD', 'month', 'gross', now() + interval '30 days', 'published')
returning id as j5 \gset
update public.jobs set source = 'imported', external_url = 'https://externa.pgtap.test/oferta', external_provider = 'manual', external_employer = true, employer_name = 'Externa SA' where id = :'j3';
update public.jobs set deleted_at = now() where id = :'j4';

select tests.create_user('ana@masivas.pgtap.test') as ana \gset
select tests.authenticate_as(:'ana');
select public.onboard_candidate('Ana', '', 'Pérez', '', 'es');
select public.apply_to_job(:'j1', '{}') as a1 \gset
select public.apply_to_job(:'j5', '{}') as b1 \gset
reset role;
select tests.create_user('beto@masivas.pgtap.test') as beto \gset
select tests.authenticate_as(:'beto');
select public.onboard_candidate('Beto', '', 'Gómez', '', 'es');
select public.apply_to_job(:'j1', '{}') as a2 \gset
select public.apply_to_job(:'j5', '{}') as b2 \gset
reset role;
select tests.create_user('carla@masivas.pgtap.test') as carla \gset
select tests.authenticate_as(:'carla');
select public.onboard_candidate('Carla', '', 'Ruiz', '', 'es');
select public.apply_to_job(:'j1', '{}') as a3 \gset
select public.apply_to_job(:'j5', '{}') as b3 \gset
reset role;
select tests.create_user('dani@masivas.pgtap.test') as dani \gset
select tests.authenticate_as(:'dani');
select public.onboard_candidate('Dani', '', 'Sosa', '', 'es');
select public.apply_to_job(:'j1', '{}') as a4 \gset
select public.apply_to_job(:'j5', '{}') as b4 \gset
reset role;
select tests.create_user('eli@masivas.pgtap.test') as eli \gset
select tests.authenticate_as(:'eli');
select public.onboard_candidate('Eli', '', 'Paz', '', 'es');
select public.apply_to_job(:'j1', '{}') as a5 \gset
select public.apply_to_job(:'j5', '{}') as b5 \gset
reset role;
select tests.create_user('fede@masivas.pgtap.test') as fede \gset
select tests.authenticate_as(:'fede');
select public.onboard_candidate('Fede', '', 'Luna', '', 'es');
select public.apply_to_job(:'j1', '{}') as a6 \gset
reset role;
select tests.create_user('gus@masivas.pgtap.test') as gus \gset
select tests.authenticate_as(:'gus');
select public.onboard_candidate('Gus', '', 'Rey', '', 'es');
select public.apply_to_job(:'j2', '{}') as ax \gset
reset role;
-- Dos personas más que se postulan a la primera oferta (para simular que una abre la conversación justo antes).
select tests.create_user('hugo@masivas.pgtap.test') as hugo \gset
select tests.authenticate_as(:'hugo');
select public.onboard_candidate('Hugo', '', 'Vera', '', 'es');
select public.apply_to_job(:'j1', '{}') as a7 \gset
reset role;
select tests.create_user('ines@masivas.pgtap.test') as ines \gset
select tests.authenticate_as(:'ines');
select public.onboard_candidate('Ines', '', 'Gil', '', 'es');
select public.apply_to_job(:'j1', '{}') as a8 \gset
reset role;
-- Una persona que nunca se postuló a Masivas SA y a quien se le puede escribir (perfil público).
select tests.create_user('zoe@masivas.pgtap.test') as zoe \gset
select tests.authenticate_as(:'zoe');
select public.onboard_candidate('Zoe', '', 'Mar', '', 'es');
reset role;
update public.candidates set visibility = 'public' where user_id = :'zoe';

-- La cola local puede traer emails de otras corridas: el test arranca con una vacía (todo se deshace al final).
delete from public.email_outbox;

-- ---------------------------------------------------------------------------------------------------------------------
-- 1) Permisos de lo nuevo: las tres funciones, solo para cuentas; lo interno y la bandera, para nadie desde afuera.
-- ---------------------------------------------------------------------------------------------------------------------
select is(
  (select count(*)::int from unnest(array[
      'public.bulk_change_application_status(uuid,uuid[],public.application_status)',
      'public.bulk_reject_applications(uuid,uuid[],text,text[],text[])',
      'public.bulk_message_applicants(uuid,uuid[],text)']) as f
   where has_function_privilege('anon', f, 'EXECUTE')),
  0, 'un visitante no llama ninguna de las tres funciones masivas');
select is(
  (select count(*)::int from unnest(array[
      'public.bulk_change_application_status(uuid,uuid[],public.application_status)',
      'public.bulk_reject_applications(uuid,uuid[],text,text[],text[])',
      'public.bulk_message_applicants(uuid,uuid[],text)']) as f
   where has_function_privilege('authenticated', f, 'EXECUTE')),
  3, 'una cuenta sí (la base decide después si le corresponde)');
select is(
  (select count(*)::int from unnest(array['public.bulk_check(uuid,uuid[])', 'public.flag_enabled(text)', 'public.applied_to_company(uuid,uuid)']) as f
   where has_function_privilege('anon', f, 'EXECUTE') or has_function_privilege('authenticated', f, 'EXECUTE')),
  0, 'la validación común, la lectura de la bandera y la regla de postulación son internas: ni cuentas ni visitantes');
select is(
  (select count(*)::int from unnest(array['anon', 'authenticated']) as r, unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) as p
   where has_table_privilege(r, 'public.app_flags', p)),
  0, 'ni un visitante ni una cuenta tocan las banderas');
select ok((select relrowsecurity from pg_class where oid = 'public.app_flags'::regclass), 'app_flags con RLS activado');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'app_flags'), 0, 'y sin políticas');
select is((select enabled from public.app_flags where name = 'status_emails'), false, 'la migración deja la bandera de emails de etapa apagada');
select is(public.flag_enabled('status_emails'), false, 'flag_enabled la lee apagada');
select is(public.flag_enabled('no_existe'), false, 'una bandera que no existe está apagada');

-- ---------------------------------------------------------------------------------------------------------------------
-- 2) Quién no puede: visitante, candidata, otra empresa, cuenta suspendida. Sin tocar nada.
-- ---------------------------------------------------------------------------------------------------------------------
select tests.authenticate_as_anon();
select throws_ok(format($$select * from public.bulk_change_application_status(%L, array[%L]::uuid[], 'interview')$$, :'j1', :'a1'),
  '42501', null, 'un visitante no mueve postulantes en masa');
select throws_ok(format($$select * from public.bulk_reject_applications(%L, array[%L]::uuid[], 'x', array['Python'], '{}')$$, :'j1', :'a1'),
  '42501', null, 'ni descarta');
select throws_ok(format($$select * from public.bulk_message_applicants(%L, array[%L]::uuid[], 'Hola')$$, :'j1', :'a1'),
  '42501', null, 'ni escribe');
reset role;

select tests.authenticate_as(:'ana');
select throws_ok(format($$select * from public.bulk_change_application_status(%L, array[%L]::uuid[], 'interview')$$, :'j1', :'a1'),
  'P0001', 'not_found', 'una candidata no mueve ni su propia postulación');
select throws_ok(format($$select * from public.bulk_reject_applications(%L, array[%L]::uuid[], 'x', array['Python'], '{}')$$, :'j1', :'a1'),
  'P0001', 'not_found', 'ni descarta');
select throws_ok(format($$select * from public.bulk_message_applicants(%L, array[%L]::uuid[], 'Hola')$$, :'j1', :'a1'),
  'P0001', 'not_found', 'ni escribe');
reset role;

select tests.authenticate_as(:'susp');
select throws_ok(format($$select * from public.bulk_change_application_status(%L, array[%L]::uuid[], 'interview')$$, :'j1', :'a1'),
  'P0001', 'not_found', 'una cuenta suspendida de la empresa no puede');
reset role;

-- La otra empresa: con su propia oferta y ids ajenos no cambia nada; con la oferta ajena, tampoco.
select tests.authenticate_as(:'o2');
select throws_ok(format($$select * from public.bulk_change_application_status(%L, array[%L]::uuid[], 'interview')$$, :'j1', :'a1'),
  'P0001', 'not_found', 'la otra empresa no usa una oferta ajena');
create temp table res_otra as
  select * from public.bulk_change_application_status(:'j2', array[:'a1', :'a2']::uuid[], 'interview');
select throws_ok(format($$select * from public.bulk_message_applicants(%L, array[%L]::uuid[], 'Hola')$$, :'j1', :'a1'),
  'P0001', 'not_found', 'ni escribe a postulantes ajenos');
reset role;
select is((select count(*)::int from res_otra where result = 'not_found'), 2, 'con su oferta y ids de otra, cada id vuelve not_found');
select is((select count(*)::int from public.applications where id in (:'a1', :'a2') and status = 'received'), 2, 'y nada cambió');

-- Lo mismo al escribir y al descartar con ids ajenos, y con ids de otra oferta de la propia empresa.
select tests.authenticate_as(:'o2');
create temp table res_otra_msg as
  select * from public.bulk_message_applicants(:'j2', array[:'a1', :'a2']::uuid[], 'Hola');
create temp table res_otra_rej as
  select * from public.bulk_reject_applications(:'j2', array[:'a1', :'a2']::uuid[], 'Gracias', array['Python'], '{}');
reset role;
select is((select count(*)::int from res_otra_msg where result = 'not_found'), 2, 'la otra empresa, con su oferta y ids ajenos, al escribir: cada id vuelve not_found');
select is((select count(*)::int from res_otra_rej where result = 'not_found'), 2, 'y al descartar también');
select is((select count(*)::int from public.conversations where started_by = :'o2'), 0, 'no se creó ninguna conversación');
select is((select count(*)::int from public.applications where id in (:'a1', :'a2') and status = 'received'), 2, 'y nadie quedó descartado');
select tests.authenticate_as(:'o1');
create temp table res_ofer_msg as
  select * from public.bulk_message_applicants(:'j1', array[:'b1', :'b2']::uuid[], 'Hola');
create temp table res_ofer_rej as
  select * from public.bulk_reject_applications(:'j1', array[:'b1', :'b2']::uuid[], 'Gracias', array['Python'], '{}');
create temp table res_ofer_mov as
  select * from public.bulk_change_application_status(:'j1', array[:'b1', :'b2']::uuid[], 'interview');
reset role;
select is((select count(*)::int from res_ofer_msg where result = 'not_found'), 2, 'con una oferta de su empresa e ids de otra oferta, al escribir: not_found');
select is((select count(*)::int from res_ofer_rej where result = 'not_found'), 2, 'al descartar: not_found');
select is((select count(*)::int from res_ofer_mov where result = 'not_found'), 2, 'al mover: not_found');
select is((select count(*)::int from public.conversations where started_by = :'o1'), 0, 'no se creó ninguna conversación');
select is((select count(*)::int from public.applications where id in (:'b1', :'b2') and status = 'received'), 2, 'y nadie cambió de etapa');

-- Una empresa suspendida no usa las acciones masivas y su regla de postulantes propios deja de valer; tampoco vale si
-- la candidata bloqueó a la empresa. En esos casos rige el tope de siempre.
select is(public.applied_to_company(:'ana', :'c1'), true, 'ana se postuló a Masivas SA');
update public.companies set status = 'suspended' where id = :'c1';
select is(public.applied_to_company(:'ana', :'c1'), false, 'con la empresa suspendida, la regla de postulantes propios no vale');
select tests.authenticate_as(:'o1');
select throws_ok(format($$select * from public.bulk_change_application_status(%L, array[%L]::uuid[], 'interview')$$, :'j1', :'a1'),
  'P0001', 'not_found', 'una empresa suspendida no mueve en masa');
select throws_ok(format($$select * from public.bulk_reject_applications(%L, array[%L]::uuid[], 'x', array['Python'], '{}')$$, :'j1', :'a1'),
  'P0001', 'not_found', 'ni descarta');
select throws_ok(format($$select * from public.bulk_message_applicants(%L, array[%L]::uuid[], 'Hola')$$, :'j1', :'a1'),
  'P0001', 'not_found', 'ni escribe');
reset role;
update public.companies set status = 'active' where id = :'c1';
insert into public.candidate_blocked_companies (candidate_id, company_id) values (:'ana', :'c1');
select is(public.applied_to_company(:'ana', :'c1'), false, 'quien bloqueó a la empresa tampoco cuenta como postulante propio');
delete from public.candidate_blocked_companies where candidate_id = :'ana' and company_id = :'c1';

-- ---------------------------------------------------------------------------------------------------------------------
-- 3) La selección y la oferta se validan antes de tocar a nadie.
-- ---------------------------------------------------------------------------------------------------------------------
select tests.authenticate_as(:'o1');
select throws_ok(format($$select * from public.bulk_change_application_status(%L, '{}'::uuid[], 'interview')$$, :'j1'),
  'P0001', 'invalid_selection', 'cero postulaciones: rechazado');
select throws_ok(format($$select * from public.bulk_change_application_status(%L, array(select gen_random_uuid() from generate_series(1, 51)), 'interview')$$, :'j1'),
  'P0001', 'invalid_selection', '51 postulaciones: rechazado (el tope es 50)');
select throws_ok(format($$select * from public.bulk_change_application_status(%L, array[%L, %L]::uuid[], 'interview')$$, :'j1', :'a1', :'a1'),
  'P0001', 'invalid_selection', 'ids repetidos: rechazado');
select throws_ok(format($$select * from public.bulk_change_application_status(%L, array[%L, null]::uuid[], 'interview')$$, :'j1', :'a1'),
  'P0001', 'invalid_selection', 'un id nulo: rechazado');
select throws_ok(format($$select * from public.bulk_change_application_status(%L, null, 'interview')$$, :'j1'),
  'P0001', 'invalid_selection', 'sin lista: rechazado');
select lives_ok(format($$select * from public.bulk_message_applicants(%L, array(select gen_random_uuid() from generate_series(1, 50)), 'Hola')$$, :'j1'),
  'con 50 ids (aunque ninguno sea de la oferta) se acepta: cada uno vuelve not_found');
select throws_ok(format($$select * from public.bulk_change_application_status(%L, array[%L]::uuid[], 'interview')$$, :'j4', :'a1'),
  'P0001', 'not_found', 'ni una oferta eliminada');
select throws_ok(format($$select * from public.bulk_change_application_status(%L, array[%L]::uuid[], 'interview')$$, gen_random_uuid(), :'a1'),
  'P0001', 'not_found', 'ni una oferta que no existe');
select throws_ok(format($$select * from public.bulk_change_application_status(%L, array[%L]::uuid[], 'hired')$$, :'j1', :'a1'),
  'P0001', 'invalid_transition', 'contratar en masa no existe');
select throws_ok(format($$select * from public.bulk_change_application_status(%L, array[%L]::uuid[], 'rejected')$$, :'j1', :'a1'),
  'P0001', 'invalid_transition', 'ni descartar por esta vía (se descarta con la devolución)');
reset role;
select tests.authenticate_as(:'adm');
select throws_ok(format($$select * from public.bulk_change_application_status(%L, array[%L]::uuid[], 'interview')$$, :'j3', gen_random_uuid()),
  'P0001', 'not_found', 'una oferta externa no admite acciones masivas, ni siquiera para la empresa oficial');
select lives_ok(format($$select * from public.bulk_change_application_status(%L, array[%L]::uuid[], 'interview')$$, :'j3b', gen_random_uuid()),
  'control: una oferta común de la misma empresa oficial sí pasa la validación (la que frena es la externa)');
reset role;
select is((select count(*)::int from public.applications where job_id = :'j1' and status = 'received'), 8, 'ninguna de esas llamadas cambió nada');

-- ---------------------------------------------------------------------------------------------------------------------
-- 4) Mover de etapa: cada persona por separado, avisos en la campana y ningún email de etapa (bandera apagada).
-- ---------------------------------------------------------------------------------------------------------------------
select tests.authenticate_as(:'o1');
create temp table res_mover as
  select * from public.bulk_change_application_status(:'j1', array[:'a1', :'a2', :'a3']::uuid[], 'interview');
reset role;
select is((select count(*)::int from res_mover where result = 'ok'), 3, 'mover a Entrevista: las tres salen ok');
select is((select count(*)::int from public.applications where id in (:'a1', :'a2', :'a3') and status = 'interview'), 3, 'y las tres quedaron en Entrevista');
select is((select count(*)::int from public.application_events where application_id in (:'a1', :'a2', :'a3') and to_status = 'interview' and actor_type = 'recruiter'), 3, 'con su evento de la empresa');
select is((select count(*)::int from public.notifications where kind = 'application_status' and user_id = :'ana'), 1, 'cada una tiene su aviso en la campana');
select is((select count(*)::int from public.email_outbox where template = 'application_status'), 0, 'y no se encoló ningún email de etapa (bandera apagada)');
select is(current_setting('pistaklero.bulk', true), 'off', 'la marca de masivo no queda prendida al terminar');

-- Éxito parcial: una se retiró, otra es de otra oferta.
update public.applications set status = 'withdrawn' where id = :'a4';
select tests.authenticate_as(:'o1');
create temp table res_parcial as
  select * from public.bulk_change_application_status(:'j1', array[:'a4', :'a5', :'ax']::uuid[], 'shortlisted');
reset role;
select is((select result from res_parcial where application_id = :'a4'), 'invalid_transition', 'la retirada se saltea y se informa');
select is((select result from res_parcial where application_id = :'a5'), 'ok', 'quien se podía mover, se movió');
select is((select result from res_parcial where application_id = :'ax'), 'not_found', 'un id de otra oferta vuelve not_found');
select is((select status::text from public.applications where id = :'a4'), 'withdrawn', 'la retirada sigue igual');
select is((select status::text from public.applications where id = :'ax'), 'received', 'y la de otra oferta no se tocó');

-- Dos personas del equipo a la vez: la segunda se entera de quién ya había cambiado.
select tests.authenticate_as(:'m1');
create temp table res_segunda as
  select * from public.bulk_change_application_status(:'j1', array[:'a1', :'a6']::uuid[], 'interview');
reset role;
select is((select result from res_segunda where application_id = :'a1'), 'invalid_transition', 'quien ya estaba en Entrevista vuelve invalid_transition');
select is((select result from res_segunda where application_id = :'a6'), 'ok', 'y la otra se mueve');

-- Con la bandera prendida, el email sale y es masivo; de a una, normal; apagada de nuevo, los pendientes no salen.
update public.app_flags set enabled = true where name = 'status_emails';
select tests.authenticate_as(:'m1');
select lives_ok(format($$select * from public.bulk_change_application_status(%L, array[%L]::uuid[], 'interview')$$, :'j1', :'a5'),
  'con la bandera prendida se puede mover');
reset role;
select is((select bulk from public.email_outbox where dedupe_key = 'status:' || :'a5' || ':interview'), true, 'el email de una acción masiva queda marcado como masivo');
select tests.authenticate_as(:'o1');
select public.change_application_status(:'a6', 'hired');
reset role;
select is((select bulk from public.email_outbox where dedupe_key = 'status:' || :'a6' || ':hired'), false, 'el de a una, no');
-- Un email masivo vencido no sale: a5 pasó a Entrevista en masa y después la descartaron de a una.
select tests.authenticate_as(:'o1');
select public.change_application_status(:'a5', 'rejected', null, 'other_profile');
reset role;
select is((select count(*)::int from public.claim_email_batch(100) where dedupe_key = 'status:' || :'a5' || ':rejected'), 1, 'sale el email del descarte');
select is((select count(*)::int from public.email_outbox where dedupe_key = 'status:' || :'a5' || ':interview'), 0, 'y el masivo de Entrevista, que quedó vencido, se borró sin salir');
-- Apagada otra vez, los pendientes de etapa no salen.
select public.enqueue_email('pendiente@masivas.pgtap.test', null, 'application_status', 'es', '{}', 'status:pendiente:1');
update public.app_flags set enabled = false where name = 'status_emails';
select is((select count(*)::int from public.claim_email_batch(100) where template = 'application_status'), 0, 'apagada otra vez, los pendientes de etapa no salen');
select is((select count(*)::int from public.email_outbox where dedupe_key = 'status:pendiente:1'), 0, 'y se borran');

-- ---------------------------------------------------------------------------------------------------------------------
-- 5) Descartar con la misma devolución.
-- ---------------------------------------------------------------------------------------------------------------------
select tests.authenticate_as(:'o1');
select throws_ok(format($$select * from public.bulk_reject_applications(%L, array[%L, %L]::uuid[], 'Gracias', '{}', '{}')$$, :'j1', :'a1', :'a2'),
  'P0001', 'feedback_required', 'sin tildar nada: feedback_required');
select throws_ok(format($$select * from public.bulk_reject_applications(%L, array[%L, %L]::uuid[], 'Gracias', '{}', array['bogus'])$$, :'j1', :'a1', :'a2'),
  'P0001', 'invalid_feedback', 'un criterio que no existe: invalid_feedback');
select throws_ok(format($$select * from public.bulk_reject_applications(%L, array[%L, %L]::uuid[], %L, array['Python'], '{}')$$, :'j1', :'a1', :'a2', repeat('x', 1001)),
  'P0001', 'message_too_long', 'un mensaje de más de 1000 caracteres: message_too_long');
reset role;
select is((select count(*)::int from public.applications where id in (:'a1', :'a2') and status = 'interview'), 2, 'ninguno de esos errores descartó a nadie');

select tests.authenticate_as(:'o1');
create temp table res_descarte as
  select * from public.bulk_reject_applications(:'j1', array[:'a1', :'a2']::uuid[], 'Gracias por postularte', array['Python', 'SQL'], array['experience']);
reset role;
select is((select count(*)::int from res_descarte where result = 'ok'), 2, 'descartar a dos con la misma devolución: las dos ok');
select is((select count(distinct (rejection_message, feedback_skills, feedback_criteria))::int from public.applications where id in (:'a1', :'a2')), 1,
  'las dos guardan exactamente el mismo mensaje y las mismas etiquetas');
select is((select feedback_skills from public.applications where id = :'a1'), array['Python', 'SQL'], 'con lo que se tildó');
select is((select count(*)::int from public.applications where id in (:'a1', :'a2') and status = 'rejected' and closed_at is not null), 2, 'y quedaron cerradas');
select is((select count(*)::int from public.notifications where kind = 'application_status' and user_id = :'beto'), 2, 'Beto tiene sus dos avisos en la campana (entrevista y descarte)');
select is((select count(*)::int from public.email_outbox where dedupe_key in ('status:' || :'a1' || ':rejected', 'status:' || :'a2' || ':rejected')), 0, 'y ningún email de etapa');

select tests.authenticate_as(:'ana');
select is((select rejection_message from public.applications where id = :'a1'), 'Gracias por postularte', 'la persona ve la devolución en Mis postulaciones');
reset role;

select tests.authenticate_as(:'o1');
create temp table res_descarte2 as
  select * from public.bulk_reject_applications(:'j1', array[:'a2', :'a3']::uuid[], 'Gracias', array['Python'], '{}');
reset role;
select is((select result from res_descarte2 where application_id = :'a2'), 'invalid_transition', 'quien ya estaba descartado se saltea');
select is((select result from res_descarte2 where application_id = :'a3'), 'ok', 'y la otra se descarta');

-- ---------------------------------------------------------------------------------------------------------------------
-- 6) Escribir a varios: cada uno en su propia conversación, sin solicitud y sin ver a los demás.
-- ---------------------------------------------------------------------------------------------------------------------
select tests.authenticate_as(:'o1');
select throws_ok(format($$select * from public.bulk_message_applicants(%L, array[%L]::uuid[], '   ')$$, :'j5', :'b1'),
  'P0001', 'invalid_body', 'un mensaje vacío: invalid_body');
select throws_ok(format($$select * from public.bulk_message_applicants(%L, array[%L]::uuid[], %L)$$, :'j5', :'b1', repeat('x', 2001)),
  'P0001', 'invalid_body', 'uno de más de 2000 caracteres: invalid_body');
create temp table res_msg as
  select * from public.bulk_message_applicants(:'j5', array[:'b1', :'b2']::uuid[], 'Hola, queremos charlar con vos');
reset role;
select is((select count(*)::int from res_msg where result = 'ok'), 2, 'el mensaje sale a las dos personas');
select is((select count(*)::int from public.conversations where started_by = :'o1'), 2, 'cada una en su propia conversación');
select is((select count(*)::int from public.messages where sender_id = :'o1' and body = 'Hola, queremos charlar con vos'), 2, 'con un mensaje en cada una');
select is((select state::text from public.conversation_members cm join public.conversations c on c.id = cm.conversation_id
           where cm.user_id = :'ana' and c.started_by = :'o1'), 'accepted', 'sin solicitud: la postulación las une');
select cm.conversation_id as conv_ana from public.conversation_members cm join public.conversations c on c.id = cm.conversation_id
where cm.user_id = :'ana' and c.started_by = :'o1' \gset
select tests.authenticate_as(:'ana');
select is((select count(*)::int from public.conversation_messages(:'conv_ana') where body = 'Hola, queremos charlar con vos'), 1, 'Ana lee su mensaje');
reset role;
select tests.authenticate_as(:'beto');
select is((select count(*)::int from public.conversation_messages(:'conv_ana')), 0, 'y Beto no ve el que le llegó a Ana: no ven los de los demás');
reset role;
select is((select count(*)::int from public.email_outbox where template = 'new_message' and bulk and to_user_id in (:'ana', :'beto')), 2,
  'el aviso por email de cada mensaje queda marcado como masivo');

-- Repetir el mismo pedido no duplica.
select tests.authenticate_as(:'o1');
create temp table res_msg2 as
  select * from public.bulk_message_applicants(:'j5', array[:'b1', :'b2']::uuid[], 'Hola, queremos charlar con vos');
reset role;
select is((select count(*)::int from res_msg2 where result = 'ok'), 2, 'repetir el pedido vuelve ok');
select is((select count(*)::int from public.messages where sender_id = :'o1' and body = 'Hola, queremos charlar con vos'), 2, 'pero no se duplica el mensaje');

-- Cerradas, bloqueos y límites de a uno.
select tests.authenticate_as(:'o1');
select is((select result from public.bulk_message_applicants(:'j1', array[:'a1']::uuid[], 'Hola')), 'closed', 'una postulación cerrada se saltea');
reset role;
insert into public.candidate_blocked_companies (candidate_id, company_id) values (:'carla', :'c1');
insert into public.user_blocks (blocker_id, blocked_id) values (:'dani', :'o1');
select tests.authenticate_as(:'o1');
create temp table res_bloqueos as
  select * from public.bulk_message_applicants(:'j5', array[:'b3', :'b4']::uuid[], 'Hola');
reset role;
select is((select result from res_bloqueos where application_id = :'b3'), 'unavailable', 'quien bloqueó a la empresa: unavailable, sin decir por qué');
select is((select result from res_bloqueos where application_id = :'b4'), 'unavailable', 'quien bloqueó a la persona: igual');
select is((select count(*)::int from public.conversations where started_by = :'o1'), 2, 'y no se creó ninguna conversación');
delete from public.candidate_blocked_companies where candidate_id = :'carla';
delete from public.user_blocks where blocker_id = :'dani';

select tests.authenticate_as(:'m1');
select is((select result from public.bulk_message_applicants(:'j5', array[:'b1']::uuid[], 'Soy otra persona del equipo')), 'ok', 'otra persona del equipo también puede escribir');
reset role;
select is(current_setting('pistaklero.bulk', true), 'off', 'la marca de masivo queda apagada también después de escribir');

-- ---------------------------------------------------------------------------------------------------------------------
-- 7) Topes: 20 conversaciones nuevas por día con desconocidos (los postulantes propios no cuentan) y 60 mensajes por hora.
-- ---------------------------------------------------------------------------------------------------------------------
select tests.create_profile('m3@masivas.pgtap.test', 'recruiter') as m3 \gset
insert into public.company_members (company_id, user_id, member_role) values (:'c1', :'m3', 'member');
insert into public.people (user_id, first_name, last_name) values (:'m3', 'Marta', 'Tres');
-- m2 ya empezó 20 conversaciones hoy con desconocidos.
insert into public.conversations (pair_key, started_by)
select 'relleno:' || g, :'m2' from generate_series(1, 20) g;
select tests.authenticate_as(:'m2');
create temp table res_tope as
  select * from public.bulk_message_applicants(:'j5', array[:'b1', :'b2', :'b3', :'b4', :'b5']::uuid[], 'Hola, un saludo del equipo');
select throws_ok(format($$select public.start_conversation(%L, 'Hola')$$, :'zoe'), 'P0001', 'rate_limited',
  'con 20 conversaciones con desconocidos, otra persona que no se postuló recibe rate_limited');
reset role;
select is((select count(*)::int from res_tope where result = 'ok'), 5, 'pero a los 5 postulantes de su empresa les escribe igual');

-- Los postulantes propios no suman al tope: con 25 conversaciones con postulantes, escribirle a alguien que no se postuló sale.
select tests.create_profile('m4@masivas.pgtap.test', 'recruiter') as m4 \gset
insert into public.company_members (company_id, user_id, member_role) values (:'c1', :'m4', 'member');
insert into public.people (user_id, first_name, last_name) values (:'m4', 'Mica', 'Cuatro');
insert into public.conversations (pair_key, started_by) select 'con-postulantes:' || g, :'m4' from generate_series(1, 25) g;
insert into public.conversation_members (conversation_id, user_id, state)
select c.id, u, 'accepted' from public.conversations c, unnest(array[:'m4', :'ana']::uuid[]) u where c.pair_key like 'con-postulantes:%';
select tests.authenticate_as(:'m4');
select lives_ok(format($$select public.start_conversation(%L, 'Hola, Zoe')$$, :'zoe'),
  'con 25 conversaciones con postulantes propios, a alguien que no se postuló todavía le puede escribir');
select public.start_conversation(:'fede', 'Hola, Fede') as conv_fede \gset
reset role;
select is((select count(*)::int from public.conversations where started_by = :'m4' and pair_key not like 'con-postulantes:%'), 2, 'y las dos conversaciones nuevas existen');
-- El aviso por email entra en el cupo de los masivos solo si es con un postulante propio (de a uno también).
select is((select bulk from public.email_outbox where to_user_id = :'fede' and template = 'new_message'), true,
  'el aviso de la conversación nueva con un postulante propio, escrita de a uno, es masivo');
select is((select bulk from public.email_outbox where to_user_id = :'zoe' and template = 'new_message'), false,
  'el de alguien que no se postuló es común');

-- La excepción es de la empresa hacia quien se postuló: una candidata con 20 conversaciones sigue limitada.
insert into public.conversations (pair_key, started_by)
select 'relleno-ana:' || g, :'ana' from generate_series(1, 20) g;
select tests.authenticate_as(:'ana');
select throws_ok(format($$select public.start_conversation(%L, 'Hola')$$, :'m3'), 'P0001', 'rate_limited',
  'una candidata con 20 conversaciones nuevas sigue limitada aunque escriba a la empresa donde se postuló');
reset role;

-- 60 mensajes por hora: con 58 ya enviados, salen 2 y 3 vuelven rate_limited.
insert into public.conversations (pair_key, started_by) values ('horas:m3', :'m3') returning id as conv_horas \gset
insert into public.conversation_members (conversation_id, user_id, state) values (:'conv_horas', :'m3', 'accepted');
insert into public.messages (conversation_id, sender_id, body)
select :'conv_horas', :'m3', 'relleno ' || g from generate_series(1, 58) g;
select tests.authenticate_as(:'m3');
create temp table res_hora as
  select * from public.bulk_message_applicants(:'j5', array[:'b1', :'b2', :'b3', :'b4', :'b5']::uuid[], 'Hola desde Marta');
reset role;
select is((select count(*)::int from res_hora where result = 'ok'), 2, 'con 58 mensajes en la última hora salen 2');
select is((select count(*)::int from res_hora where result = 'rate_limited'), 3, 'y 3 vuelven rate_limited');

-- Si una persona abre la conversación en ese mismo instante, solo se la saltea: las demás siguen (no se cae toda la tanda).
select set_config('pgtap.hugo', :'hugo', true);
create function public.pgtap_carrera() returns trigger language plpgsql as $$
begin
  if new.pair_key like '%' || current_setting('pgtap.hugo') || '%' then
    raise exception 'carrera' using errcode = '23505';
  end if;
  return new;
end;
$$;
create trigger pgtap_carrera before insert on public.conversations for each row execute function public.pgtap_carrera();
select tests.authenticate_as(:'m4');
create temp table res_carrera as
  select * from public.bulk_message_applicants(:'j1', array[:'a7', :'a8']::uuid[], 'Hola a los dos');
reset role;
drop trigger pgtap_carrera on public.conversations;
select is((select result from res_carrera where application_id = :'a7'), 'unavailable', 'a quien abrió la conversación justo antes se la saltea');
select is((select result from res_carrera where application_id = :'a8'), 'ok', 'y la otra persona recibe el mensaje igual');

-- ---------------------------------------------------------------------------------------------------------------------
-- 8) Lo que cambió en la cola de emails: los normales van antes que los masivos.
-- ---------------------------------------------------------------------------------------------------------------------
delete from public.email_outbox;
select public.enqueue_email('uno@masivas.pgtap.test', null, 'team_invitation', 'es', '{}', 'pgtap:normal');
select is((select bulk from public.email_outbox where dedupe_key = 'pgtap:normal'), false, 'un email común no es masivo');
select is((select count(*)::int from public.claim_email_batch(100)), 1, 'y sale en el lote');

select * from finish();
rollback;
