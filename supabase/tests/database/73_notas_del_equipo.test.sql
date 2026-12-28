begin;
\ir ../support/helpers.inc

select plan(135);

-- ---------------------------------------------------------------------------------------------------------------------
-- Armado: dos empresas, tres integrantes de la primera, tres candidatas, un admin y tres ofertas.
-- ---------------------------------------------------------------------------------------------------------------------
select tests.create_user('rrhh@notas.pgtap.test') as o1 \gset
select tests.authenticate_as(:'o1');
select public.create_company('Notas SA', 'https://notas.pgtap.test', 'es') as c1 \gset
reset role;
select tests.create_profile('m1@notas.pgtap.test', 'recruiter') as m1 \gset
select tests.create_profile('m2@notas.pgtap.test', 'recruiter') as m2 \gset
insert into public.company_members (company_id, user_id, member_role) values (:'c1', :'m1', 'member'), (:'c1', :'m2', 'member');
insert into public.people (user_id, first_name, last_name) values (:'o1', 'Olga', 'Dueña'), (:'m1', 'Mario', 'Uno'), (:'m2', 'Mara', 'Dos');

select tests.create_user('rrhh@otra-notas.pgtap.test') as o2 \gset
select tests.authenticate_as(:'o2');
select public.create_company('Otra Notas SA', 'https://otra-notas.pgtap.test', 'es') as c2 \gset
reset role;

select tests.create_profile('admin@notas.pgtap.test', 'admin') as adm \gset
insert into public.company_members (company_id, user_id, member_role) values (public.official_company_id(), :'adm', 'owner');

insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, salary_min, salary_max,
  salary_currency, salary_period, salary_basis, valid_through, status)
values (:'c1', 'Oferta con notas', 'es', 'junior', 'full_time', 'remote', 1000, 1500, 'USD', 'month', 'gross', now() + interval '30 days', 'published')
returning id as j1 \gset
insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, salary_min, salary_max,
  salary_currency, salary_period, salary_basis, valid_through, status)
values (:'c2', 'Oferta de la otra', 'es', 'junior', 'full_time', 'remote', 1000, 1500, 'USD', 'month', 'gross', now() + interval '30 days', 'published')
returning id as j2 \gset
insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, salary_min, salary_max,
  salary_currency, salary_period, salary_basis, valid_through, status)
values (public.official_company_id(), 'Oferta oficial', 'es', 'junior', 'full_time', 'remote', 1000, 1500, 'USD', 'month', 'gross', now() + interval '30 days', 'published')
returning id as j3 \gset
insert into public.job_requirements (job_id, position, name) values (:'j1', 1, 'Python'), (:'j1', 2, 'SQL');

select tests.create_user('ana@notas.pgtap.test') as ana \gset
select tests.authenticate_as(:'ana');
select public.onboard_candidate('Ana', '', 'Pérez', '', 'es');
select public.apply_to_job(:'j1', '{}') as a1 \gset
reset role;
select tests.create_user('beto@notas.pgtap.test') as beto \gset
select tests.authenticate_as(:'beto');
select public.onboard_candidate('Beto', '', 'Gómez', '', 'es');
select public.apply_to_job(:'j1', '{}') as a2 \gset
select public.apply_to_job(:'j3', '{}') as a4 \gset
reset role;
select tests.create_user('carla@notas.pgtap.test') as carla \gset
select tests.authenticate_as(:'carla');
select public.onboard_candidate('Carla', '', 'Ruiz', '', 'es');
select public.apply_to_job(:'j2', '{}') as a3 \gset
reset role;

-- ---------------------------------------------------------------------------------------------------------------------
-- 1) Las tablas están cerradas y las funciones no las llama un visitante (ni la regla interna, una cuenta).
-- ---------------------------------------------------------------------------------------------------------------------
select is(
  (select count(*)::int from unnest(array['anon', 'authenticated']) as r, unnest(array['applicant_notes', 'applicant_evaluations']) as t,
     unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) as p
   where has_table_privilege(r, 'public.' || t, p)),
  0, 'ni un visitante ni una cuenta tocan las tablas directamente');
select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and tablename in ('applicant_notes', 'applicant_evaluations')),
  0, 'y no tienen políticas: todo pasa por las funciones');
select ok((select relrowsecurity from pg_class where oid = 'public.applicant_notes'::regclass)
      and (select relrowsecurity from pg_class where oid = 'public.applicant_evaluations'::regclass), 'las dos con RLS activado');
select is(
  (select count(*)::int from unnest(array[
      'public.applicant_team_summary(uuid)', 'public.applicant_team_feedback(uuid)', 'public.add_applicant_note(uuid,text)',
      'public.delete_applicant_note(uuid)', 'public.save_applicant_evaluation(uuid,integer,jsonb)', 'public.delete_applicant_evaluation(uuid)']) as f
   where has_function_privilege('anon', f, 'EXECUTE')),
  0, 'un visitante no llama ninguna función de las notas');
select ok(not has_function_privilege('authenticated', 'public.can_use_team_notes(uuid)', 'EXECUTE'), 'la regla interna no la llama ninguna cuenta');
select ok(not has_function_privilege('anon', 'public.can_use_team_notes(uuid)', 'EXECUTE'), 'ni un visitante');

select tests.authenticate_as_anon();
select throws_ok(format($$select public.add_applicant_note(%L, 'Hola')$$, :'a1'), '42501', null, 'un visitante no escribe una nota');
select throws_ok(format($$select * from public.applicant_team_summary(%L)$$, :'j1'), '42501', null, 'ni pide el resumen');
reset role;

-- ---------------------------------------------------------------------------------------------------------------------
-- 2) La persona postulada y otra empresa no acceden a nada (no_found, sin decir el motivo).
-- ---------------------------------------------------------------------------------------------------------------------
select tests.authenticate_as(:'o1');
select lives_ok(format($$select public.add_applicant_note(%L, 'Buen perfil, sólida base de datos.')$$, :'a1'), 'el equipo escribe una nota');
select lives_ok(format($$select public.save_applicant_evaluation(%L, 2, '[]'::jsonb)$$, :'a1'), 'y califica');
reset role;
select id as nota_base from public.applicant_notes where body like 'Buen perfil%' \gset

select tests.authenticate_as(:'ana');
select throws_ok(format($$select public.applicant_team_feedback(%L)$$, :'a1'), 'P0001', 'not_found', 'la persona postulada no lee lo que escribieron sobre ella');
select throws_ok(format($$select public.add_applicant_note(%L, 'Me escribo sola')$$, :'a1'), 'P0001', 'not_found', 'ni escribe notas en su postulación');
select throws_ok(format($$select public.save_applicant_evaluation(%L, 5, '[]'::jsonb)$$, :'a1'), 'P0001', 'not_found', 'ni se califica');
select is((select count(*)::int from public.applicant_team_summary(:'j1')), 0, 'el resumen de la oferta a la que se postuló viene vacío');
select throws_ok($$select count(*) from public.applicant_notes$$, '42501', null, 'y las tablas le dicen permiso denegado');
select throws_ok(format($$select public.delete_applicant_note(%L)$$, :'nota_base'), 'P0001', 'not_found', 'ni borra una de esas notas');
select throws_ok(format($$select public.delete_applicant_evaluation(%L)$$, :'a1'), 'P0001', 'not_found', 'ni quita calificaciones');
reset role;

select tests.authenticate_as(:'o2');
select throws_ok(format($$select public.applicant_team_feedback(%L)$$, :'a1'), 'P0001', 'not_found', 'otra empresa no lee las notas de una postulación ajena');
select throws_ok(format($$select public.add_applicant_note(%L, 'Intruso')$$, :'a1'), 'P0001', 'not_found', 'ni escribe');
select is((select count(*)::int from public.applicant_team_summary(:'j1')), 0, 'ni ve el resumen de una oferta ajena');
select lives_ok(format($$select public.add_applicant_note(%L, 'En lo mío sí')$$, :'a3'), 'pero sí en lo suyo');
-- El caso delicado: quien es owner de OTRA empresa conoce el id de la nota y no puede borrarla (ser owner no alcanza).
select ok(public.is_company_owner(), 'es owner de su empresa');
select throws_ok(format($$select public.delete_applicant_note(%L)$$, :'nota_base'), 'P0001', 'not_found', 'pero no borra la nota de otra empresa');
select throws_ok(format($$select public.save_applicant_evaluation(%L, 5, '[]'::jsonb)$$, :'a1'), 'P0001', 'not_found', 'ni califica una postulación ajena');
select throws_ok(format($$select public.delete_applicant_evaluation(%L)$$, :'a1'), 'P0001', 'not_found', 'ni quita calificaciones ajenas');
reset role;
select is((select count(*)::int from public.applicant_notes where id = :'nota_base'), 1, 'la nota sigue');
select is((select rating::int from public.applicant_evaluations where application_id = :'a1' and author_id = :'o1'), 2, 'y la calificación también, sin cambios');

select tests.authenticate_as(:'adm');
select throws_ok(format($$select public.applicant_team_feedback(%L)$$, :'a1'), 'P0001', 'not_found', 'un admin no lee las notas de otras empresas');
select is((select count(*)::int from public.applicant_team_summary(:'j1')), 0, 'ni su resumen');
reset role;

-- ---------------------------------------------------------------------------------------------------------------------
-- 3) El equipo ve lo que escribe el equipo, con autor y fecha.
-- ---------------------------------------------------------------------------------------------------------------------
select tests.authenticate_as(:'m1');
select is(jsonb_array_length(public.applicant_team_feedback(:'a1') -> 'notes'), 1, 'otro integrante ve la nota');
select is(public.applicant_team_feedback(:'a1') -> 'notes' -> 0 ->> 'author', 'Olga Dueña', 'con el nombre de quien la escribió');
select ok((public.applicant_team_feedback(:'a1') -> 'notes' -> 0 ->> 'created_at') is not null, 'y la fecha');
select is((public.applicant_team_feedback(:'a1') -> 'notes' -> 0 ->> 'mine')::boolean, false, 'no es suya');
select is((public.applicant_team_feedback(:'a1') -> 'notes' -> 0 ->> 'can_delete')::boolean, false, 'y no la puede borrar');
select is((select notes_count from public.applicant_team_summary(:'j1') where application_id = :'a1'), 1, 'el resumen cuenta 1 nota');
select is((select notes_count from public.applicant_team_summary(:'j1') where application_id = :'a2'), 0, 'y 0 donde no hay (hay fila aunque no haya notas)');
reset role;

-- La escala: calificar con puntajes por requisito.
select tests.authenticate_as(:'m1');
select lives_ok(format($$select public.save_applicant_evaluation(%L, 4, '[{"name": "Python", "score": 5}]'::jsonb)$$, :'a1'), 'califica con un puntaje por requisito');
select is((select level_counts from public.applicant_team_summary(:'j1') where application_id = :'a1'), array[0, 1, 0, 1, 0], 'el resumen cuenta una persona en el 2 y una en el 4');
select is((select my_rating from public.applicant_team_summary(:'j1') where application_id = :'a1')::int, 4, 'y cada quien ve la propia');
reset role;

select tests.authenticate_as(:'m2');
select is((select my_rating from public.applicant_team_summary(:'j1') where application_id = :'a1'), null, 'quien todavía no calificó no tiene calificación propia');
select is(jsonb_array_length(public.applicant_team_feedback(:'a1') -> 'evaluations'), 2, 'pero ve las de sus compañeros (con nombre) antes de calificar');
select is((select count(*)::int from jsonb_array_elements(public.applicant_team_feedback(:'a1') -> 'evaluations') e where e ->> 'author' is not null), 2, 'cada una con su autor');
reset role;

-- Reemplazar la propia, sin duplicar.
select tests.authenticate_as(:'m1');
select lives_ok(format($$select public.save_applicant_evaluation(%L, 5, '[{"name": "Python", "score": 3}]'::jsonb)$$, :'a1'), 'cambia su calificación');
reset role;
select is((select count(*)::int from public.applicant_evaluations where application_id = :'a1' and author_id = :'m1'), 1, 'sigue habiendo una sola suya');

-- ---------------------------------------------------------------------------------------------------------------------
-- 4) La forma de la calificación: enteros de 1 a 5, sin decimales ni texto ni repetidos.
-- ---------------------------------------------------------------------------------------------------------------------
select tests.authenticate_as(:'m2');
select lives_ok(format($$select public.save_applicant_evaluation(%L, 1, '[{"name": "SQL", "score": 1}]'::jsonb)$$, :'a1'), 'el 1 se acepta (nivel general y puntaje)');
select lives_ok(format($$select public.save_applicant_evaluation(%L, 5, '[{"name": "SQL", "score": 5}]'::jsonb)$$, :'a1'), 'y el 5');
select throws_ok(format($$select public.save_applicant_evaluation(%L, 0, '[]'::jsonb)$$, :'a1'), 'P0001', 'invalid_rating', 'el 0 no');
select throws_ok(format($$select public.save_applicant_evaluation(%L, 6, '[]'::jsonb)$$, :'a1'), 'P0001', 'invalid_rating', 'el 6 tampoco');
select throws_ok(format($$select public.save_applicant_evaluation(%L, null, '[]'::jsonb)$$, :'a1'), 'P0001', 'invalid_rating', 'ni la falta de nivel general (sin él no se guardan puntajes)');
select throws_ok(format($$select public.save_applicant_evaluation(%L, 3, '[{"name": "SQL", "score": 0}]'::jsonb)$$, :'a1'), 'P0001', 'invalid_criteria', 'puntaje 0');
select throws_ok(format($$select public.save_applicant_evaluation(%L, 3, '[{"name": "SQL", "score": 6}]'::jsonb)$$, :'a1'), 'P0001', 'invalid_criteria', 'puntaje 6');
select throws_ok(format($$select public.save_applicant_evaluation(%L, 3, '[{"name": "SQL", "score": 3.5}]'::jsonb)$$, :'a1'), 'P0001', 'invalid_criteria', 'puntaje con decimales');
select throws_ok(format($$select public.save_applicant_evaluation(%L, 3, '[{"name": "SQL", "score": "4"}]'::jsonb)$$, :'a1'), 'P0001', 'invalid_criteria', 'puntaje escrito como texto');
select throws_ok(format($$select public.save_applicant_evaluation(%L, 3, '[{"name": "SQL"}]'::jsonb)$$, :'a1'), 'P0001', 'invalid_criteria', 'puntaje que falta');
select throws_ok(format($$select public.save_applicant_evaluation(%L, 3, '[{"name": "SQL", "score": 3, "extra": 1}]'::jsonb)$$, :'a1'), 'P0001', 'invalid_criteria', 'campos de más');
select throws_ok(format($$select public.save_applicant_evaluation(%L, 3, '[{"name": "SQL", "score": 3}, {"name": "SQL", "score": 4}]'::jsonb)$$, :'a1'), 'P0001', 'invalid_criteria', 'requisito repetido');
select throws_ok(format($$select public.save_applicant_evaluation(%L, 3, '[{"name": "Inventado", "score": 3}]'::jsonb)$$, :'a1'), 'P0001', 'invalid_criteria', 'requisito que no es de la oferta');
select throws_ok(format($$select public.save_applicant_evaluation(%L, 3, '{"name": "SQL", "score": 3}'::jsonb)$$, :'a1'), 'P0001', 'invalid_criteria', 'forma que no es una lista');
reset role;
select throws_ok(format($$insert into public.applicant_evaluations (application_id, author_id, rating, criteria) values (%L, %L, 3, '[{"name": "SQL", "score": 3.5}]')$$, :'a2', :'m2'),
  '23514', null, 'la base lo rechaza aunque se llegue sin pasar por la función');
select throws_ok(format($$insert into public.applicant_evaluations (application_id, author_id, rating) values (%L, %L, 6)$$, :'a2', :'m2'),
  '23514', null, 'y el nivel 6');
select is(
  (select e.criteria from public.applicant_evaluations e where e.application_id = :'a1' and e.author_id = :'m2'),
  '[{"name": "SQL", "score": 5}]'::jsonb, 'lo rechazado no cambió lo guardado');

-- Un decimal escrito como entero (3.0) se guarda entero.
select tests.authenticate_as(:'m2');
select lives_ok(format($$select public.save_applicant_evaluation(%L, 3, '[{"name": "SQL", "score": 3.0}]'::jsonb)$$, :'a1'), '3.0 es un entero');
reset role;
select is((select (criteria -> 0 ->> 'score') from public.applicant_evaluations where application_id = :'a1' and author_id = :'m2'), '3', 'y se guarda como 3');

-- Puntajes que sobreviven a la edición de la oferta.
delete from public.job_requirements where job_id = :'j1' and name = 'Python';
select tests.authenticate_as(:'m1');
select is((select e -> 'criteria' -> 0 ->> 'name' from jsonb_array_elements(public.applicant_team_feedback(:'a1') -> 'evaluations') e where (e ->> 'mine')::boolean),
  'Python', 'el puntaje de un requisito que la empresa quitó se sigue viendo con su nombre');
select lives_ok(format($$select public.save_applicant_evaluation(%L, 5, '[{"name": "Python", "score": 4}]'::jsonb)$$, :'a1'), 'y quien ya lo había puntuado lo puede conservar');
reset role;
select tests.authenticate_as(:'o1');
select throws_ok(format($$select public.save_applicant_evaluation(%L, 2, '[{"name": "Python", "score": 1}]'::jsonb)$$, :'a1'), 'P0001', 'invalid_criteria', 'pero otra persona del equipo ya no puede puntuarlo');
reset role;
insert into public.job_requirements (job_id, position, name) values (:'j1', 1, 'Python');

-- ---------------------------------------------------------------------------------------------------------------------
-- 5) Las notas: texto, normalización y quién borra.
-- ---------------------------------------------------------------------------------------------------------------------
select tests.authenticate_as(:'m1');
select throws_ok(format($$select public.add_applicant_note(%L, '')$$, :'a1'), 'P0001', 'invalid_note', 'una nota vacía no');
select throws_ok(format($$select public.add_applicant_note(%L, E'  \n ')$$, :'a1'), 'P0001', 'invalid_note', 'ni una de puros espacios');
select throws_ok(format($$select public.add_applicant_note(%L, %L)$$, :'a1', repeat('x', 1001)), 'P0001', 'invalid_note', 'ni una de más de 1000 caracteres');
select lives_ok(format($$select public.add_applicant_note(%L, %L)$$, :'a1', repeat('y', 1000)), 'pero una de 1000 sí');
select lives_ok(format($$select public.add_applicant_note(%L, E'  Primera línea\r\nSegunda línea  ')$$, :'a1'), 'los saltos del navegador se normalizan');
reset role;
select is((select body from public.applicant_notes where body like 'Primera%'), E'Primera línea\nSegunda línea', 'se guarda recortada y con \n');
select throws_ok(format($$insert into public.applicant_notes (application_id, author_id, body) values (%L, %L, '   ')$$, :'a1', :'m1'),
  '23514', null, 'la base también rechaza el texto vacío');

select tests.authenticate_as(:'m1');
select lives_ok(format($$select public.add_applicant_note(%L, 'Nota de Mario')$$, :'a1') , 'Mario escribe una nota');
reset role;
select id as nota_m1 from public.applicant_notes where body = 'Nota de Mario' \gset
select tests.authenticate_as(:'m2');
select throws_ok(format($$select public.delete_applicant_note(%L)$$, :'nota_m1'), 'P0001', 'not_found', 'un integrante que no es owner no borra la nota de otro');
reset role;
select is((select count(*)::int from public.applicant_notes where id = :'nota_m1'), 1, 'la nota sigue');
select tests.authenticate_as(:'m1');
select is((select (n ->> 'can_delete')::boolean from jsonb_array_elements(public.applicant_team_feedback(:'a1') -> 'notes') n where n ->> 'body' = 'Nota de Mario'), true, 'quien la escribió ve que puede borrarla');
select lives_ok(format($$select public.delete_applicant_note(%L)$$, :'nota_m1'), 'quien la escribió la borra');
reset role;
select is((select count(*)::int from public.audit_log where action = 'applicant_note.delete_by_owner' and target_id = :'nota_m1'), 0, 'borrar la propia no deja registro de auditoría');

select tests.authenticate_as(:'m2');
select lives_ok(format($$select public.add_applicant_note(%L, 'Texto reservado de Mara')$$, :'a1'), 'Mara escribe una nota');
reset role;
select id as nota_m2 from public.applicant_notes where body = 'Texto reservado de Mara' \gset
select tests.authenticate_as(:'o1');
select is((select (n ->> 'can_delete')::boolean from jsonb_array_elements(public.applicant_team_feedback(:'a1') -> 'notes') n where n ->> 'body' = 'Texto reservado de Mara'), true, 'el owner puede borrar cualquiera');
select lives_ok(format($$select public.delete_applicant_note(%L)$$, :'nota_m2'), 'el owner borra la de otra persona');
select throws_ok(format($$select public.delete_applicant_note(%L)$$, :'nota_m2'), 'P0001', 'not_found', 'y borrar de nuevo, o una que no existe, es not_found');
reset role;
select is((select count(*)::int from public.audit_log where action = 'applicant_note.delete_by_owner' and target_id = :'nota_m2'), 1, 'el borrado de un owner sobre una nota ajena queda registrado');
select is((select metadata::text from public.audit_log where action = 'applicant_note.delete_by_owner' and target_id = :'nota_m2'),
  jsonb_build_object('application_id', :'a1')::text, 'solo con la postulación: sin texto ni nombres');

-- ---------------------------------------------------------------------------------------------------------------------
-- 6) Retiro, bloqueo, oferta eliminada o externa, cuentas suspendidas.
-- ---------------------------------------------------------------------------------------------------------------------
select is((select count(*)::int from public.applicant_notes where application_id = :'a1'), 3, 'antes: hay notas en la postulación de Ana');
insert into public.candidate_blocked_companies (candidate_id, company_id) values (:'ana', :'c1');
select tests.authenticate_as(:'o1');
select throws_ok(format($$select public.applicant_team_feedback(%L)$$, :'a1'), 'P0001', 'not_found', 'si Ana bloquea a la empresa, el equipo deja de ver lo escrito');
select throws_ok(format($$select public.add_applicant_note(%L, 'Sigo escribiendo')$$, :'a1'), 'P0001', 'not_found', 'y de escribir');
select throws_ok(format($$select public.delete_applicant_note(%L)$$, :'nota_base'), 'P0001', 'not_found', 'y de borrar');
select throws_ok(format($$select public.save_applicant_evaluation(%L, 4, '[]'::jsonb)$$, :'a1'), 'P0001', 'not_found', 'y de calificar');
select is((select count(*)::int from public.applicant_team_summary(:'j1') where application_id = :'a1'), 0, 'la tarjeta no tiene botón');
select is((select count(*)::int from public.applicant_team_summary(:'j1') where application_id = :'a2'), 1, 'pero sí las demás');
reset role;
select is((select count(*)::int from public.applicant_notes where application_id = :'a1'), 3, 'y nada se borró');
delete from public.candidate_blocked_companies where candidate_id = :'ana' and company_id = :'c1';
select tests.authenticate_as(:'o1');
select is(jsonb_array_length(public.applicant_team_feedback(:'a1') -> 'notes'), 3, 'si desbloquea, vuelve todo igual');
reset role;

update public.applications set status = 'withdrawn' where id = :'a2';
select tests.authenticate_as(:'o1');
select throws_ok(format($$select public.add_applicant_note(%L, 'Retirada')$$, :'a2'), 'P0001', 'not_found', 'una postulación retirada no se ve ni se escribe');
select is((select count(*)::int from public.applicant_team_summary(:'j1')), 1, 'el resumen deja afuera la retirada');
reset role;

update public.jobs set deleted_at = now() where id = :'j1';
select tests.authenticate_as(:'o1');
select throws_ok(format($$select public.applicant_team_feedback(%L)$$, :'a1'), 'P0001', 'not_found', 'con la oferta eliminada no se ve');
reset role;
update public.jobs set deleted_at = null where id = :'j1';
-- Una oferta importada de una empresa externa (queda en la oficial, sin ficha): el admin tampoco anota ahí.
insert into public.jobs (company_id, source, external_provider, external_url, external_employer, employer_name, employer_website, title, summary, language, seniority, employment_type, work_mode, status)
values (public.official_company_id(), 'imported', 'manual', 'https://externa.notas.pgtap.test/1', true, 'Externa SA', 'https://externa.notas.pgtap.test', 'Puesto externo', 'Resumen de la oferta importada.', 'es', 'junior', 'full_time', 'remote', 'published')
returning id as j4 \gset
-- Una postulación a una oferta importada no se puede crear de forma normal (la oferta lleva afuera): se arma salteando ese
-- trigger solo en el armado del test, para comprobar que la regla igual la deja afuera.
alter table public.applications disable trigger applications_only_on_pistaklero;
insert into public.applications (job_id, candidate_id) values (:'j4', :'beto') returning id as a6 \gset
alter table public.applications enable trigger applications_only_on_pistaklero;
select tests.authenticate_as(:'adm');
select throws_ok(format($$select public.add_applicant_note(%L, 'Externa')$$, :'a6'), 'P0001', 'not_found', 'ni en una oferta importada de una empresa externa');
select is((select count(*)::int from public.applicant_team_summary(:'j4')), 0, 'ni hay botón en sus tarjetas');
reset role;

update public.profiles set suspended_at = now() where id = :'m2';
select tests.authenticate_as(:'m2');
select throws_ok(format($$select public.applicant_team_feedback(%L)$$, :'a1'), 'P0001', 'not_found', 'un reclutador suspendido no accede');
reset role;
update public.profiles set suspended_at = null where id = :'m2';
update public.companies set status = 'suspended' where id = :'c1';
select tests.authenticate_as(:'o1');
select throws_ok(format($$select public.applicant_team_feedback(%L)$$, :'a1'), 'P0001', 'not_found', 'con la empresa suspendida, nadie del equipo accede');
reset role;
update public.companies set status = 'active' where id = :'c1';
update public.profiles set suspended_at = now() where id = :'ana';
select tests.authenticate_as(:'o1');
select is(jsonb_array_length(public.applicant_team_feedback(:'a1') -> 'notes'), 3, 'pero si la suspendida es la persona postulada, el equipo conserva sus notas');
reset role;
update public.profiles set suspended_at = null where id = :'ana';

-- Un admin de Pistaklero: ve las de la empresa oficial, y deja de verlas si la persona bloquea a Pistaklero.
select tests.authenticate_as(:'adm');
select lives_ok(format($$select public.add_applicant_note(%L, 'Nota del equipo oficial')$$, :'a4'), 'un admin escribe en una postulación de la empresa oficial');
reset role;
insert into public.candidate_blocked_companies (candidate_id, company_id) values (:'beto', public.official_company_id());
select tests.authenticate_as(:'adm');
select throws_ok(format($$select public.applicant_team_feedback(%L)$$, :'a4'), 'P0001', 'not_found', 'y si la persona bloquea a Pistaklero, el admin tampoco la ve');
reset role;
delete from public.candidate_blocked_companies where candidate_id = :'beto';

-- ---------------------------------------------------------------------------------------------------------------------
-- 7) Salir del equipo, borrar la cuenta, borrar la postulación.
-- ---------------------------------------------------------------------------------------------------------------------
select tests.authenticate_as(:'m1');
select lives_ok(format($$select public.add_applicant_note(%L, 'Antes de irme')$$, :'a1'), 'Mario deja una nota antes de irse');
reset role;
delete from public.company_members where user_id = :'m1';
select tests.authenticate_as(:'m1');
select throws_ok(format($$select public.applicant_team_feedback(%L)$$, :'a1'), 'P0001', 'not_found', 'quien deja el equipo pierde el acceso');
reset role;
select tests.authenticate_as(:'o1');
select is((select n ->> 'author' from jsonb_array_elements(public.applicant_team_feedback(:'a1') -> 'notes') n where n ->> 'body' = 'Antes de irme'),
  'Mario Uno', 'pero lo que escribió sigue, con su nombre');
reset role;
delete from auth.users where id = :'m1';
select tests.authenticate_as(:'o1');
select is((select n ->> 'author' from jsonb_array_elements(public.applicant_team_feedback(:'a1') -> 'notes') n where n ->> 'body' = 'Antes de irme'),
  null, 'si borra su cuenta, la nota queda sin nombre');
select is((select (n ->> 'can_delete')::boolean from jsonb_array_elements(public.applicant_team_feedback(:'a1') -> 'notes') n where n ->> 'body' = 'Antes de irme'),
  true, 'y el owner la puede borrar');
reset role;
select is((select count(*)::int from public.applicant_notes where application_id = :'a1' and body = 'Antes de irme' and author_id is null), 1, 'la fila sigue, con el autor vacío');

-- Si era el último integrante, se borra lo de esa empresa.
select tests.authenticate_as(:'o2');
select lives_ok(format($$select public.save_applicant_evaluation(%L, 3, '[]'::jsonb)$$, :'a3'), 'la otra empresa también califica');
reset role;
select is((select count(*)::int from public.applicant_notes where application_id = :'a3') + (select count(*)::int from public.applicant_evaluations where application_id = :'a3'), 2, 'antes: 1 nota y 1 calificación');
delete from public.company_members where company_id = :'c2';
select is((select count(*)::int from public.applicant_notes where application_id = :'a3') + (select count(*)::int from public.applicant_evaluations where application_id = :'a3'), 0, 'al quedarse sin integrantes, se borran');
select is((select count(*)::int from public.applicant_notes where application_id = :'a1'), 4, 'sin tocar lo de las demás empresas');

-- Borrar la postulación borra todo en cascada.
delete from public.applications where id = :'a1';
select is((select count(*)::int from public.applicant_notes where application_id = :'a1') + (select count(*)::int from public.applicant_evaluations where application_id = :'a1'), 0, 'al borrarse la postulación, se borran sus notas y calificaciones');

-- ---------------------------------------------------------------------------------------------------------------------
-- 8) La descarga de datos.
-- ---------------------------------------------------------------------------------------------------------------------
update public.applications set status = 'received' where id = :'a2';
-- Solo el retiro y el bloqueo ocultan: una oferta cerrada o una postulación ya resuelta siguen con sus notas.
update public.jobs set status = 'closed' where id = :'j1';
select tests.authenticate_as(:'o1');
select is((select count(*)::int from public.applicant_team_summary(:'j1') where application_id = :'a2'), 1, 'con la oferta cerrada, la tarjeta sigue con su botón');
reset role;
update public.jobs set status = 'published' where id = :'j1';
update public.applications set status = 'rejected' where id = :'a2';
select tests.authenticate_as(:'o1');
select is((select count(*)::int from public.applicant_team_summary(:'j1') where application_id = :'a2'), 1, 'descartada: sigue');
reset role;
update public.applications set status = 'hired' where id = :'a2';
select tests.authenticate_as(:'o1');
select is((select count(*)::int from public.applicant_team_summary(:'j1') where application_id = :'a2'), 1, 'contratada: sigue');
reset role;
update public.applications set status = 'no_response' where id = :'a2';
select tests.authenticate_as(:'o1');
select is((select count(*)::int from public.applicant_team_summary(:'j1') where application_id = :'a2'), 1, 'sin respuesta: sigue');
reset role;
update public.applications set status = 'received' where id = :'a2';
select tests.authenticate_as(:'o1');
select lives_ok(format($$select public.add_applicant_note(%L, 'Texto del owner')$$, :'a2'), 'el owner escribe una nota');
select lives_ok(format($$select public.save_applicant_evaluation(%L, 4, '[{"name": "SQL", "score": 2}]'::jsonb)$$, :'a2'), 'y una calificación');
select is(public.export_my_data() -> 'team_notes' -> 0 ->> 'text', 'Texto del owner', 'la descarga de quien escribió trae su nota');
select is((select array_agg(k order by k) from jsonb_object_keys(public.export_my_data() -> 'team_notes' -> 0) k), array['at', 'company', 'job', 'text'], 'con la empresa, la oferta, el texto y la fecha: sin el nombre de la persona postulada');
select is((public.export_my_data() -> 'team_evaluations' -> 0 ->> 'rating')::int, 4, 'y su calificación');
reset role;
select tests.authenticate_as(:'beto');
select is(public.export_my_data() -> 'team_notes', '[]'::jsonb, 'la descarga de la persona postulada no trae lo que escribieron sobre ella');
select is(public.export_my_data() -> 'team_evaluations', '[]'::jsonb, 'ni sus calificaciones');
select ok(position('Texto del owner' in public.export_my_data()::text) = 0, 'ni el texto en ningún otro lado');
reset role;
insert into public.candidate_blocked_companies (candidate_id, company_id) values (:'beto', :'c1');
select tests.authenticate_as(:'o1');
select is(public.export_my_data() -> 'team_notes', '[]'::jsonb, 'si la persona bloqueó a la empresa, lo que se oculta tampoco sale en la descarga');
reset role;
delete from public.candidate_blocked_companies where candidate_id = :'beto';

-- ---------------------------------------------------------------------------------------------------------------------
-- 9) Topes: 100 por postulación, 100 por cuenta cada 24 horas y 5000 por día en todo el sitio.
-- ---------------------------------------------------------------------------------------------------------------------
delete from public.applicant_notes;
insert into public.applicant_notes (application_id, author_id, body, created_at)
  select :'a2', :'o1', 'nota ' || g, now() from generate_series(1, 100) g;
select tests.authenticate_as(:'m2');
select throws_ok(format($$select public.add_applicant_note(%L, 'Una más')$$, :'a2'), 'P0001', 'limit_reached', 'una postulación con 100 notas no recibe otra');
reset role;
select tests.authenticate_as(:'o1');
select throws_ok(format($$select public.add_applicant_note(%L, 'Una más')$$, :'a4'), 'P0001', 'not_found', 'y el owner de una empresa no escribe en las postulaciones de otra');
reset role;
-- Con otra postulación de su empresa, quien llegó a 100 en 24 horas tampoco puede escribir; su compañera sí.
insert into public.applications (job_id, candidate_id) values (:'j1', :'carla') returning id as a5 \gset
select tests.authenticate_as(:'o1');
select throws_ok(format($$select public.add_applicant_note(%L, 'Una más')$$, :'a5'), 'P0001', 'limit_reached', 'una cuenta con 100 notas en 24 horas no escribe más');
reset role;
select tests.authenticate_as(:'m2');
select lives_ok(format($$select public.add_applicant_note(%L, 'La compañera sí')$$, :'a5'), 'pero otra cuenta, sí');
reset role;
-- Pasadas 24 horas, la cuenta vuelve a poder; la postulación de las 100 sigue llena.
update public.applicant_notes set created_at = now() - interval '25 hours' where author_id = :'o1';
select tests.authenticate_as(:'o1');
select lives_ok(format($$select public.add_applicant_note(%L, 'Ya pasó un día')$$, :'a5'), 'a las 24 horas la cuenta vuelve a poder escribir');
reset role;
select tests.authenticate_as(:'m2');
select throws_ok(format($$select public.add_applicant_note(%L, 'Sigue llena')$$, :'a2'), 'P0001', 'limit_reached', 'pero la postulación con 100 notas sigue llena, por vieja que sea');
reset role;
-- 5000 por día en todo el sitio.
alter table public.applicant_notes disable trigger applicant_notes_limit;
insert into public.applicant_notes (application_id, author_id, body, created_at)
  select :'a2', null, 'masa ' || g, now() from generate_series(1, 5000) g;
alter table public.applicant_notes enable trigger applicant_notes_limit;
select tests.authenticate_as(:'m2');
select throws_ok(format($$select public.add_applicant_note(%L, 'Tope del sitio')$$, :'a5'), 'P0001', 'limit_reached', 'con 5000 notas en el día en todo el sitio, nadie agrega otra');
reset role;

select * from finish();
rollback;
