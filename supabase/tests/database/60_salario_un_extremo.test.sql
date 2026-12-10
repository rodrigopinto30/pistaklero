begin;
\ir ../support/helpers.inc

select plan(9);

select tests.create_profile('admin@salario.pgtap.test', 'admin') as admin \gset
select tests.authenticate_as(:'admin');
select public.admin_upsert_unclaimed_company('Salario Uno', 'https://salariouno.pgtap.test') as company \gset
reset role;

-- Una importada con solo el máximo ("Hasta USD 7K") o solo el mínimo ("Desde USD 4K").
insert into public.jobs (company_id, source, status, title, summary, language, seniority, employment_type, work_mode, valid_through,
                         external_url, external_provider, salary_max, salary_currency, salary_period, salary_basis)
values (:'company', 'imported', 'published', 'Hasta siete mil pgtap', 'Resumen breve.', 'es', 'senior', 'full_time', 'remote',
        now() + interval '30 days', 'https://www.linkedin.com/posts/x_a-activity-1', 'manual', 7000, 'USD', 'month', 'gross')
returning id as up_to \gset
select ok(:'up_to' is not null, 'importada con solo el máximo');

select lives_ok(format($$
  insert into public.jobs (company_id, source, status, title, summary, language, seniority, employment_type, work_mode, valid_through,
                           external_url, external_provider, salary_min, salary_currency, salary_period, salary_basis)
  values (%L, 'imported', 'published', 'Desde cuatro mil', 'Resumen breve.', 'es', 'senior', 'full_time', 'remote',
          now() + interval '30 days', 'https://www.linkedin.com/posts/x_b-activity-2', 'manual', 4000, 'USD', 'month', 'gross')$$, :'company'),
  'importada con solo el mínimo');

-- Sin moneda, o moneda sin montos: no.
select throws_ok(format($$
  insert into public.jobs (company_id, source, status, title, summary, language, seniority, employment_type, work_mode, valid_through,
                           external_url, external_provider, salary_max)
  values (%L, 'imported', 'published', 'Sin moneda', 'Resumen breve.', 'es', 'senior', 'full_time', 'remote',
          now() + interval '30 days', 'https://www.linkedin.com/posts/x_c-activity-3', 'manual', 7000)$$, :'company'),
  '23514', null, 'un monto sin moneda, período y bruto/neto, no');
select throws_ok(format($$
  insert into public.jobs (company_id, source, status, title, summary, language, seniority, employment_type, work_mode, valid_through,
                           external_url, external_provider, salary_currency, salary_period, salary_basis)
  values (%L, 'imported', 'published', 'Sin montos', 'Resumen breve.', 'es', 'senior', 'full_time', 'remote',
          now() + interval '30 days', 'https://www.linkedin.com/posts/x_d-activity-4', 'manual', 'USD', 'month', 'gross')$$, :'company'),
  '23514', null, 'moneda sin ningún monto, no');
select throws_ok(format($$
  insert into public.jobs (company_id, source, status, title, summary, language, seniority, employment_type, work_mode, valid_through,
                           external_url, external_provider, salary_max, salary_currency, salary_period, salary_basis)
  values (%L, 'imported', 'published', 'Negativo', 'Resumen breve.', 'es', 'senior', 'full_time', 'remote',
          now() + interval '30 days', 'https://www.linkedin.com/posts/x_e-activity-5', 'manual', -1, 'USD', 'month', 'gross')$$, :'company'),
  '23514', null, 'montos positivos');
select throws_ok(format($$
  insert into public.jobs (company_id, source, status, title, summary, language, seniority, employment_type, work_mode, valid_through,
                           external_url, external_provider, salary_min, salary_max, salary_currency, salary_period, salary_basis)
  values (%L, 'imported', 'published', 'Rango ancho', 'Resumen breve.', 'es', 'senior', 'full_time', 'remote',
          now() + interval '30 days', 'https://www.linkedin.com/posts/x_f-activity-6', 'manual', 1000, 5000, 'USD', 'month', 'gross')$$, :'company'),
  '23514', null, 'con los dos extremos, el rango sigue acotado');

-- Las de las empresas siguen con el rango completo.
select throws_ok(format($$
  insert into public.jobs (company_id, source, status, title, summary, language, seniority, employment_type, work_mode, valid_through,
                           salary_max, salary_currency, salary_period, salary_basis)
  values (%L, 'native', 'draft', 'Nativa sin mínimo', 'Resumen breve.', 'es', 'senior', 'full_time', 'remote',
          now() + interval '30 days', 7000, 'USD', 'month', 'gross')$$, :'company'),
  '23514', null, 'una oferta de empresa no puede tener un solo extremo');

-- "Con salario" la incluye; el estimado no se calcula (ya informa salario).
select tests.authenticate_as_anon();
select ok(exists (select 1 from public.search_jobs(p_query => 'Hasta siete mil pgtap', p_salary_visible => true) where id = :'up_to'), '"Con salario" incluye "Hasta X"');
select is((select count(*)::int from public.job_salary_estimate(:'up_to')), 0, 'sin salario estimado: ya informa uno');
reset role;

select * from finish();
rollback;
