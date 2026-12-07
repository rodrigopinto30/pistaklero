begin;
\ir ../support/helpers.inc

select plan(7);

select tests.create_user('ana@areas.pgtap.test') as ana \gset
select tests.create_user('beto@areas.pgtap.test') as beto \gset
select tests.create_user('caro@areas.pgtap.test') as caro \gset

select tests.authenticate_as(:'ana');
select lives_ok($$select public.onboard_candidate('Ana', '', 'Áreas', 'Frontend', 'es', array['technology', 'data', 'technology'])$$,
  'la bienvenida guarda sus áreas');
select is((select areas from public.candidates where user_id = :'ana'), array['technology', 'data'], 'sin repetidos');
select lives_ok($$update public.candidates set areas = array['hr'] where user_id = auth.uid()$$, 'las puede cambiar');
select throws_ok($$update public.candidates set areas = array['hr', 'legal', 'data', 'sales'] where user_id = auth.uid()$$,
  '23514', null, 'más de 3 no');
reset role;

select tests.authenticate_as(:'beto');
select throws_ok($$select public.onboard_candidate('Beto', '', 'Áreas', '', 'es', array['astronauta'])$$, 'P0001', 'invalid_areas',
  'un área que no existe no');
reset role;

select tests.authenticate_as(:'caro');
select lives_ok($$select public.onboard_candidate('Caro', '', 'Áreas', '', 'es')$$, 'sin áreas también (las cuentas de antes)');
reset role;

select tests.create_user('rrhh@areas.pgtap.test') as recruiter \gset
select tests.authenticate_as(:'recruiter');
select public.create_company('Áreas SA', 'https://areas.pgtap.test', 'es') as company \gset
reset role;
select throws_ok(format($$insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, salary_min, salary_max,
  salary_currency, salary_period, salary_basis, valid_through, status, area)
  values (%L, 'Oferta', 'es', 'junior', 'full_time', 'remote', 1000, 1500, 'USD', 'month', 'gross', now() + interval '30 days', 'published', 'astronauta')$$, :'company'),
  '23514', null, 'una oferta con un área que no existe no');

select * from finish();
rollback;
