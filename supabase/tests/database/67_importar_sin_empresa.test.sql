begin;
\ir ../support/helpers.inc

select plan(15);

select tests.create_user('admin@externa.pgtap.test') as admin \gset
select public.make_admin('admin@externa.pgtap.test');
select tests.create_user('rrhh@externa.pgtap.test') as rrhh \gset
select tests.authenticate_as(:'rrhh');
select public.onboard_recruiter('Rina', '', 'Ajena', 'Externa Registrada', 'https://registrada.pgtap.test', 'es') as otra \gset
reset role;

-- El admin publica ofertas de empresas externas: sin ficha, a nombre de la oficial.
select tests.authenticate_as(:'admin');
select public.official_company_id() as oficial \gset
select count(*) as empresas from public.companies \gset
insert into public.jobs (company_id, source, external_provider, external_url, external_employer, employer_name, employer_website, title, summary, language, seniority, employment_type, work_mode, status)
values
  (:'oficial', 'imported', 'manual', 'https://externazul.pgtap.test/1', true, 'Externazul SA', 'https://externazul.pgtap.test', 'Puesto externo con nombre', 'Resumen de la oferta importada.', 'es', 'junior', 'full_time', 'remote', 'published'),
  (:'oficial', 'imported', 'manual', 'https://externazul.pgtap.test/2', true, null, null, 'Puesto externo sin nombre', 'Resumen de la oferta importada.', 'es', 'junior', 'full_time', 'remote', 'published');
select is((select count(*) from public.companies), :'empresas'::bigint, 'no se crea ninguna empresa');
select throws_ok(
  format($$insert into public.jobs (company_id, source, external_provider, external_url, external_employer, title, summary, language, seniority, employment_type, work_mode, status)
    values (%L, 'imported', 'manual', 'https://x.pgtap.test/1', true, 'En otra ficha', 'Resumen de la oferta importada.', 'es', 'junior', 'full_time', 'remote', 'published')$$, :'otra'),
  'P0001', 'invalid_company', 'una externa solo va a la empresa oficial'
);
select ok(public.admin_employer_registered('https://www.registrada.pgtap.test/careers'), 'el dominio de una empresa registrada se detecta');
select ok(not public.admin_employer_registered('https://externazul.pgtap.test'), 'uno cualquiera, no');
select throws_ok(
  format($$insert into public.jobs (company_id, external_employer, employer_name, title, language, seniority, employment_type, work_mode, status)
    values (%L, true, 'Otra SA', 'Nativa disfrazada', 'es', 'junior', 'full_time', 'remote', 'draft')$$, :'oficial'),
  '23514', null, 'el nombre escrito es solo de las importadas'
);
reset role;

select tests.authenticate_as(:'rrhh');
select throws_ok(
  format($$insert into public.jobs (company_id, external_employer, employer_name, title, language, seniority, employment_type, work_mode, status)
    values (%L, true, 'Otra SA', 'Nativa disfrazada', 'es', 'junior', 'full_time', 'remote', 'draft')$$, :'otra'),
  'P0001', 'invalid_company', 'una empresa no puede escribir otro nombre en sus ofertas'
);
select throws_ok($$select public.admin_employer_registered('https://x.pgtap.test')$$, 'P0001', 'not_authorized', 'solo el admin consulta dominios');
reset role;

-- Quien mira ve el nombre escrito, sin ficha ni nada de Pistaklero.
select tests.authenticate_as_anon();
select results_eq(
  $$select company_name, company_slug, company_logo_path, company_verified from public.search_jobs(p_query => 'Puesto externo') where title = 'Puesto externo con nombre'$$,
  $$values ('Externazul SA'::text, null::text, null::text, false)$$,
  'la tarjeta lleva el nombre escrito, sin enlace ni verificación'
);
select is((select company_name from public.search_jobs(p_query => 'Puesto externo') where title = 'Puesto externo sin nombre'), null::text, 'sin nombre, la app dice que es confidencial');
select is((select title from public.search_jobs(p_query => 'Externazul')), 'Puesto externo con nombre', 'el nombre escrito se busca');
select is((select count(*)::int from public.search_jobs(p_query => 'Pistaklero') where title like 'Puesto externo%'), 0, 'buscar Pistaklero no las trae');
select is((select count(*)::int from public.company_job_cards(:'oficial') where title like 'Puesto externo%'), 0, 'no están en la página de Pistaklero');
reset role;

-- El equipo las maneja desde «Mis ofertas»; el panel no las mezcla con las propias.
select tests.authenticate_as(:'admin');
select is((select count(*)::int from public.company_job_stats(p_query => 'Puesto externo')), 0, 'el panel no las lista');
select results_eq(
  $$select title, imported, employer_name, employer_confidential from public.company_job_stats(p_query => 'Puesto externo', p_include_imported => true) order by title$$,
  $$values ('Puesto externo con nombre'::text, true, 'Externazul SA'::text, false), ('Puesto externo sin nombre'::text, true, null::text, true)$$,
  '«Mis ofertas» las muestra como importadas'
);
select public.admin_set_job_hidden((select id from public.jobs where title = 'Puesto externo con nombre'), true);
select is((select company_name from public.admin_hidden_jobs() where title = 'Puesto externo con nombre'), 'Externazul SA', 'el panel de admin dice de quién es');
reset role;

select * from finish();
rollback;
