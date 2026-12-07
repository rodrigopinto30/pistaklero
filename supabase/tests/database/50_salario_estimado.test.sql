begin;
\ir ../support/helpers.inc

select plan(14);

-- Un puesto inventado, para no cruzarse con otras ofertas que haya en la base.
-- Tres empresas.
select tests.create_user('rrhh@uno.salario.pgtap.test') as u1 \gset
select tests.authenticate_as(:'u1');
select public.create_company('Uno', 'https://uno.salario.pgtap.test', 'es') as c1 \gset
reset role;
select tests.create_user('rrhh@dos.salario.pgtap.test') as u2 \gset
select tests.authenticate_as(:'u2');
select public.create_company('Dos', 'https://dos.salario.pgtap.test', 'es') as c2 \gset
reset role;
select tests.create_user('rrhh@tres.salario.pgtap.test') as u3 \gset
select tests.authenticate_as(:'u3');
select public.create_company('Tres', 'https://tres.salario.pgtap.test', 'es') as c3 \gset
reset role;
-- Los datos se cargan como el sistema (sin usuario): una empresa no puede dejar una oferta ocultada por moderación.
select set_config('request.jwt.claims', '', true);

-- La oferta sin salario.
insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, countries, valid_through, status)
values (:'c1', 'Zorzalero cuántico', 'es', 'junior', 'full_time', 'remote', '{AR}', now() + interval '30 days', 'published');
select id as job from public.jobs where company_id = :'c1' and title = 'Zorzalero cuántico' \gset

-- Cuatro parecidas, de dos empresas (todavía no alcanza).
insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, countries, salary_min, salary_max,
  salary_currency, salary_period, salary_basis, valid_through, status)
values
  (:'c1', 'Zorzalero cuántico Sr', 'es', 'junior', 'full_time', 'remote', '{AR}', 900, 1100, 'USD', 'month', 'gross', now() + interval '30 days', 'published'),
  (:'c2', 'Zorzalero cuántico', 'es', 'junior', 'full_time', 'remote', '{AR,UY}', 1100, 1300, 'USD', 'month', 'gross', now() + interval '30 days', 'published'),
  (:'c2', 'Zorzalero cuántico BI', 'es', 'junior', 'full_time', 'remote', '{AR}', 1300, 1500, 'USD', 'month', 'gross', now() + interval '30 days', 'published'),
  (:'c2', 'Zorzalero cuántico', 'es', 'junior', 'full_time', 'remote', '{AR}', 1500, 1700, 'USD', 'month', 'gross', now() + interval '30 days', 'published');

-- Las que no cuentan: otro seniority, otro puesto, otro país, en otra moneda, borrador, ocultada por
-- moderación y una de hace más de un año.
insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, countries, salary_min, salary_max,
  salary_currency, salary_period, salary_basis, valid_through, status)
values
  (:'c3', 'Zorzalero cuántico', 'es', 'senior', 'full_time', 'remote', '{AR}', 5000, 6000, 'USD', 'month', 'gross', now() + interval '30 days', 'published'),
  (:'c3', 'Panadero artesanal', 'es', 'junior', 'full_time', 'remote', '{AR}', 5000, 6000, 'USD', 'month', 'gross', now() + interval '30 days', 'published'),
  (:'c3', 'Zorzalero cuántico', 'es', 'junior', 'full_time', 'remote', '{MX}', 5000, 6000, 'USD', 'month', 'gross', now() + interval '30 days', 'published'),
  (:'c3', 'Zorzalero cuántico', 'es', 'junior', 'full_time', 'remote', '{AR}', 900000, 1100000, 'ARS', 'month', 'gross', now() + interval '30 days', 'published'),
  (:'c3', 'Zorzalero cuántico', 'es', 'junior', 'full_time', 'remote', '{AR}', 5000, 6000, 'USD', 'month', 'gross', now() + interval '30 days', 'draft'),
  (:'c3', 'Zorzalero cuántico', 'es', 'junior', 'full_time', 'remote', '{AR}', 5000, 6000, 'USD', 'month', 'gross', now() + interval '30 days', 'hidden'),
  (:'c3', 'Zorzalero cuántico (vieja)', 'es', 'junior', 'full_time', 'remote', '{AR}', 5000, 6000, 'USD', 'month', 'gross', now() + interval '30 days', 'published');
update public.jobs set published_at = now() - interval '13 months' where title = 'Zorzalero cuántico (vieja)';
select is((select published_at < now() - interval '12 months' from public.jobs where title = 'Zorzalero cuántico (vieja)'), true, 'la vieja quedó con más de un año');

select is((select count(*)::int from public.job_salary_estimate(:'job')), 0, 'con 4 parecidas no hay estimación');

-- La quinta, de una tercera empresa y ya finalizada: también cuenta.
insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, countries, salary_min, salary_max,
  salary_currency, salary_period, salary_basis, valid_through, status)
values (:'c3', 'Zorzalero cuántico', 'es', 'junior', 'full_time', 'remote', '{AR}', 1700, 1900, 'USD', 'month', 'gross', now() + interval '30 days', 'published')
returning id as fifth \gset
update public.jobs set status = 'ended' where id = :'fifth';

-- Puntos medios: 1.000, 1.200, 1.400, 1.600 y 1.800.
select tests.authenticate_as(:'u2');
select results_eq(
  format('select salary_low, salary_median, salary_high, currency, period, basis, sample from public.job_salary_estimate(%L)', :'job'),
  $$values (1200::numeric, 1400::numeric, 1600::numeric, 'USD'::public.currency, 'month'::public.salary_period, 'gross'::public.salary_basis, 5)$$,
  'con 5 de 3 empresas: mediana y rango del medio, en la moneda de las parecidas'
);
reset role;
select set_config('request.jwt.claims', '', true);

select tests.authenticate_as_anon();
select is((select salary_median from public.job_salary_estimate(:'job')), 1400::numeric, 'la ve cualquiera, sin sesión');
reset role;
select set_config('request.jwt.claims', '', true);

-- Con 5 pero de solo 2 empresas, no.
update public.jobs set company_id = :'c2' where id = :'fifth';
select is((select count(*)::int from public.job_salary_estimate(:'job')), 0, 'hacen falta al menos 3 empresas');
update public.jobs set company_id = :'c3' where id = :'fifth';

-- Una oferta que publica el salario, o que no está publicada, no tiene estimación.
select id as with_salary from public.jobs where title = 'Zorzalero cuántico Sr' \gset
select is((select count(*)::int from public.job_salary_estimate(:'with_salary')), 0, 'si publica el salario, no se estima');
update public.jobs set status = 'closed' where id = :'job';
select is((select count(*)::int from public.job_salary_estimate(:'job')), 0, 'una oferta oculta no tiene estimación');
update public.jobs set status = 'published' where id = :'job';

-- Si es global (o no dice dónde), se compara con otras globales o sin país.
update public.jobs set countries = '{}', is_global = true where id = :'job';
select is((select count(*)::int from public.job_salary_estimate(:'job')), 0, 'global: las de Argentina no cuentan');
update public.jobs set countries = '{AR}', is_global = false where id = :'job';

-- Redondeo a 2 cifras.
select is(public.round_salary(1234), 1200::numeric, '1.234 → 1.200');
select is(public.round_salary(1250000), 1300000::numeric, '1.250.000 → 1.300.000');
select is(public.round_salary(27.5), 28::numeric, '27,5 → 28');
select is(public.round_salary(8), 8::numeric, '8 → 8');
select is(public.round_salary(null), null::numeric, 'null → null');

select ok(has_function_privilege('anon', 'public.job_salary_estimate(uuid)', 'execute'), 'anon puede consultarla');

select * from finish();
rollback;
