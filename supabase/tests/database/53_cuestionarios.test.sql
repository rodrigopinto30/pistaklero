begin;
\ir ../support/helpers.inc

select plan(25);

select tests.create_user('ana@encuesta.pgtap.test') as ana \gset
select tests.authenticate_as(:'ana');
select public.onboard_candidate('Ana', '', 'Encuesta', 'Frontend', 'es');
reset role;
select tests.create_user('beto@encuesta.pgtap.test') as beto \gset
select tests.authenticate_as(:'beto');
select public.onboard_candidate('Beto', '', 'Encuesta', 'Backend', 'es');
reset role;
select tests.create_user('rrhh@encuesta.pgtap.test') as recruiter \gset
select tests.authenticate_as(:'recruiter');
select public.create_company('Encuestas', 'https://encuesta.pgtap.test', 'es') as company \gset
reset role;

-- Cuándo aparece
select tests.authenticate_as(:'ana');
select is(public.my_survey_status(), 'wait', 'con el alta sin terminar, todavía no aparece');
select public.complete_candidate_setup();
select is(public.my_survey_status(), 'show', 'al terminar el alta, aparece');
select public.snooze_my_survey();
select is(public.my_survey_status(), 'off', '"Más tarde" lo pospone');
reset role;
update public.survey_prompts set show_after = now() - interval '1 minute' where user_id = :'ana';
select tests.authenticate_as(:'ana');
select is(public.my_survey_status(), 'show', 'a los 2 días vuelve');
select public.snooze_my_survey();
select public.snooze_my_survey();
reset role;
update public.survey_prompts set show_after = now() - interval '1 minute' where user_id = :'ana';
select tests.authenticate_as(:'ana');
select is(public.my_survey_status(), 'off', 'después de 3 "Más tarde" no vuelve solo');
reset role;

select tests.authenticate_as(:'beto');
select public.complete_candidate_setup();
reset role;
-- Como las cuentas de antes: alta terminada y sin aviso (a ellas les llega la notificación).
delete from public.survey_prompts where user_id = :'beto';
select tests.authenticate_as(:'beto');
select is(public.my_survey_status(), 'off', 'con el alta de antes, no se abre solo');
select public.dismiss_my_survey();
select is(public.my_survey_status(), 'off', 'cerrarlo lo apaga');
reset role;

-- Guardar
select public.notify(:'ana', 'survey_pending', '{"audience": "candidate"}', 'survey_pending');
select tests.authenticate_as(:'ana');
select lives_ok($$select public.save_my_candidate_survey(0, 1, 1, 3, array['salary', 'tech_stack', 'salary'], array['salary_range'],
  array['no_salary'], 'mentor', 'up_to_2h', 'w1_2')$$, 'guarda sus respuestas');
select is((select priorities from public.candidate_surveys where user_id = :'ana'), array['salary', 'tech_stack'], 'sin repetidos');
select is(public.my_survey_status(), 'done', 'respondido, no aparece más');
select ok((select read_at is not null from public.notifications where user_id = :'ana' and kind = 'survey_pending'), 'y la notificación queda leída');
select throws_ok($$select public.save_my_candidate_survey(0, 2, 1, 2, array['team'], array['schedule'], array['long_process'],
  'onboarding', 'half_day', 'lt_1w')$$, 'P0001', 'already_answered', 'se responde una sola vez');
select is((select junior_max from public.candidate_surveys where user_id = :'ana'), 3::smallint, 'quedan las primeras respuestas');
select throws_ok($$select public.save_my_candidate_survey(3, 1, 1, 2, array['team'], array['schedule'], array['long_process'],
  'onboarding', 'half_day', 'lt_1w')$$, 'P0001', 'invalid_answers', 'un rango al revés no vale');
select throws_ok($$select public.save_my_candidate_survey(0, 1, 1, 2, array['salary', 'team', 'growth', 'training'], array['schedule'],
  array['long_process'], 'onboarding', 'half_day', 'lt_1w')$$, 'P0001', 'invalid_answers', 'más de 3 prioridades no vale');
select throws_ok($$select public.save_my_candidate_survey(0, 1, 1, 2, array['otra'], array['schedule'], array['long_process'],
  'onboarding', 'half_day', 'lt_1w')$$, 'P0001', 'invalid_answers', 'una opción que no existe no vale');
reset role;

-- Privacidad (sin las respuestas que dejen otros tests en la base local; todo se deshace al final)
delete from public.candidate_surveys where user_id <> :'ana';
select tests.authenticate_as(:'beto');
select is((select count(*)::int from public.candidate_surveys), 0, 'no ve las respuestas de otras personas');
select throws_ok($$insert into public.candidate_surveys (user_id, trainee_min, trainee_max, junior_min, junior_max, priorities, transparency,
  red_flags, support, take_home, response_time) values (auth.uid(), 0, 1, 1, 2, '{team}', '{schedule}', '{no_salary}', 'mentor', 'half_day', 'lt_1w')$$,
  '42501', null, 'no se escribe directo en la tabla');
select is(public.candidate_survey_stats(), null, 'con menos de 20 respuestas no hay totales');
reset role;

select tests.authenticate_as(:'recruiter');
select throws_ok($$select public.save_my_candidate_survey(0, 1, 1, 2, array['team'], array['schedule'], array['long_process'],
  'onboarding', 'half_day', 'lt_1w')$$, 'P0001', 'not_candidate', 'una empresa no responde el de candidatos');
-- El de empresas: una "nada formal" va sola.
select throws_ok($$select public.save_my_company_survey(0, 1, 1, 2, array['own_projects'], array['none', 'mentor'], array['intro_interview'],
  'w1_2', 'always_reason', 'y1_2')$$, 'P0001', 'invalid_answers', '"nada formal" no se combina con otras');
select lives_ok($$select public.save_my_company_survey(0, 1, 1, 2, array['own_projects', 'eagerness'], array['mentor', 'code_reviews'],
  array['intro_interview', 'technical_interview'], 'w1_2', 'always_reason', 'y1_2')$$, 'la empresa guarda sus respuestas');
select is(public.my_survey_status(), 'done', 'respondido por la empresa, no aparece');
select throws_ok($$select public.save_my_company_survey(0, 2, 1, 2, array['eagerness'], array['mentor'],
  array['intro_interview'], 'w1_2', 'always_reason', 'y1_2')$$, 'P0001', 'already_answered', 'la empresa también responde una sola vez');
reset role;

-- Totales: con 20 respuestas aparecen, sin datos de quién respondió.
create temp table masa as
select tests.create_profile(format('masa%s@encuesta.pgtap.test', g), 'candidate') as u, g from generate_series(1, 20) g;
insert into public.people (user_id, first_name, last_name) select u, 'Masa', 'Encuesta' from masa;
insert into public.candidates (user_id, slug) select u, 'masa-encuesta-' || g from masa;
insert into public.candidate_surveys (user_id, trainee_min, trainee_max, junior_min, junior_max, priorities, transparency, red_flags,
  support, take_home, response_time)
select u, 0, 1, 1, 3, '{salary}', '{salary_range}', '{no_salary}', 'mentor', 'up_to_2h', 'w1_2' from masa;
select tests.authenticate_as(:'recruiter');
select ok((public.candidate_survey_stats() -> 'priorities' ->> 'salary')::int >= 20, 'con 20 o más respuestas hay totales');
reset role;

select * from finish();
rollback;
