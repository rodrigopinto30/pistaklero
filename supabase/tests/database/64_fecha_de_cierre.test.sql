begin;
\ir ../support/helpers.inc

select plan(10);

select tests.create_user('rrhh@cierre.pgtap.test') as rrhh \gset
select tests.authenticate_as(:'rrhh');
select public.onboard_recruiter('Ciro', '', 'Cierre', 'Cierre SA', 'https://cierre.pgtap.test', 'es') as company \gset

insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, status)
values (:'company', 'Cierrezeta sin fecha', 'es', 'junior', 'full_time', 'remote', 'published')
returning id as abierta \gset
select is((select valid_through from public.jobs where id = :'abierta'), 'infinity'::timestamptz, 'sin fecha: queda abierta para siempre');

select lives_ok(
  format($$insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, valid_through, status)
    values (%L, 'Cierrezeta lejana', 'es', 'junior', 'full_time', 'remote', now() + interval '2 years', 'published')$$, :'company'),
  'la fecha no tiene tope'
);
select throws_ok(
  format($$insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, valid_through, status)
    values (%L, 'Cierrezeta pasada', 'es', 'junior', 'full_time', 'remote', now() - interval '1 day', 'published')$$, :'company'),
  'P0001', 'expired', 'una fecha pasada no se puede publicar'
);
reset role;

-- Para quien busca, la que no tiene fecha está como cualquier otra.
set local role anon;
select is((select count(*)::int from public.search_jobs(p_query => 'Cierrezeta')), 2, 'aparecen en la búsqueda');
reset role;

select tests.create_user('cata@cierre.pgtap.test') as cata \gset
select tests.authenticate_as(:'cata');
select public.onboard_candidate('Cata', '', 'Cierre', '', 'es');
select lives_ok(format($$select public.apply_to_job(%L, '{}')$$, :'abierta'), 'se puede postular a una sin fecha');
reset role;

select tests.authenticate_as(:'rrhh');
select is(
  (select count(*)::int from public.company_job_stats(p_status => 'active') where id = :'abierta'),
  1, 'y en Mis ofertas cuenta como activa'
);
reset role;

-- Fechas que la aplicación no podría mostrar.
select tests.authenticate_as(:'rrhh');
select throws_ok(format($$update public.jobs set valid_through = '-infinity' where id = %L$$, :'abierta'), '23514', null, 'ni menos infinito');
select throws_ok(format($$update public.jobs set valid_through = '9999-12-31' where id = %L$$, :'abierta'), '23514', null, 'ni el año 9999');
reset role;

-- Sin verificar: revivir las vencidas no saltea el tope de 20 activas.
select tests.create_user('alguien@gmail.com') as suelta \gset
select tests.authenticate_as(:'suelta');
select public.create_company('Suelta', 'https://suelta.pgtap.test', 'es') as sin_verificar \gset
insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, valid_through, status)
select :'sin_verificar', 'Vieja ' || n, 'es', 'junior', 'full_time', 'remote', now() + interval '30 days', 'published' from generate_series(1, 20) n;
update public.jobs set valid_through = now() - interval '1 second' where company_id = :'sin_verificar';
insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, status)
select :'sin_verificar', 'Nueva ' || n, 'es', 'junior', 'full_time', 'remote', 'published' from generate_series(1, 20) n;
select throws_ok(
  format($$update public.jobs set valid_through = 'infinity' where company_id = %L and title = 'Vieja 1'$$, :'sin_verificar'),
  'P0001', 'unverified_limit', 'con 20 activas, una vencida no revive'
);
select lives_ok(
  format($$update public.jobs set title = 'Nueva 1 bis' where company_id = %L and title = 'Nueva 1'$$, :'sin_verificar'),
  'las activas se siguen pudiendo editar'
);
reset role;

select * from finish();
rollback;
