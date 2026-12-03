begin;
\ir ../support/helpers.inc

select plan(11);

select tests.create_user('rrhh@paises.pgtap.test') as rrhh \gset
select tests.authenticate_as(:'rrhh');
select public.onboard_recruiter('Pia', '', 'Paises', 'Paises SA', 'https://paises.pgtap.test', 'es') as company \gset

-- Una empresa publica sin salario ("a convenir") y sin país: las dos cosas son opcionales.
select lives_ok(
  format($$insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, valid_through, status)
           values (%L, 'Paisestest sin salario', 'es', 'junior', 'full_time', 'onsite', now() + interval '30 days', 'published')$$, :'company'),
  'una oferta nativa puede no tener salario ni país'
);
select lives_ok(
  format($$insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, countries, salary_min, salary_max,
             salary_currency, salary_period, salary_basis, salary_negotiable, valid_through, status)
           values (%L, 'Paisestest Argentina y Uruguay', 'es', 'junior', 'full_time', 'hybrid', '{AR,UY}', 1000, 1500, 'USD', 'month', 'gross', true,
             now() + interval '30 days', 'published')$$, :'company'),
  'con varios países y un salario aproximado'
);
select lives_ok(
  format($$insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, is_global, valid_through, status)
           values (%L, 'Paisestest global', 'es', 'junior', 'full_time', 'remote', true, now() + interval '30 days', 'published')$$, :'company'),
  'o abierta a cualquier país'
);

-- Lo que no tiene sentido, la base lo rechaza.
select throws_ok(
  format($$insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, is_global, countries, valid_through)
           values (%L, 'x', 'es', 'junior', 'full_time', 'remote', true, '{AR}', now() + interval '30 days')$$, :'company'),
  '23514', null, 'global y con países a la vez, no'
);
select throws_ok(
  format($$insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, countries, valid_through)
           values (%L, 'x', 'es', 'junior', 'full_time', 'remote', '{argentina}', now() + interval '30 days')$$, :'company'),
  '23514', null, 'los países van con su código de dos letras'
);
select throws_ok(
  format($$insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, salary_negotiable, valid_through)
           values (%L, 'x', 'es', 'junior', 'full_time', 'remote', true, now() + interval '30 days')$$, :'company'),
  '23514', null, '"aproximado" solo si hay salario'
);
reset role;

-- Buscar por país trae las que lo incluyen y las globales; las que no dicen país, no.
select tests.authenticate_as_anon();
select results_eq(
  $$select title from public.search_jobs('paisestest', p_country => 'UY') order by title$$,
  $$values ('Paisestest Argentina y Uruguay'), ('Paisestest global')$$,
  'el filtro por país incluye las ofertas globales'
);
select is((select count(*)::int from public.search_jobs('paisestest')), 3, 'sin filtro aparecen todas');
select is((select countries from public.search_jobs('paisestest uruguay')), '{AR,UY}'::text[], 'la tarjeta trae todos los países');
select is((select salary_negotiable from public.search_jobs('paisestest uruguay')), true, 'y si el salario es aproximado');
select is((select is_global from public.search_jobs('paisestest global')), true, 'y si es global');
reset role;

select * from finish();
rollback;
