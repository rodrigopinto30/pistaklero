begin;
\ir ../support/helpers.inc

select plan(19);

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

-- Bloquear a Pistaklero no corta los avisos de las ofertas externas que publica.
select tests.create_profile('cande@externa.pgtap.test', 'candidate') as cande \gset
insert into public.people (user_id, first_name, last_name) values (:'cande', 'Cande', 'Externa');
insert into public.candidates (user_id, slug) values (:'cande', 'cande-externa-pgtap');
-- Una habilidad que solo usa este test: en la base puede haber otras ofertas publicadas.
insert into public.skills (slug, name_es, name_en, category) select 'externa-pgtap', 'Externamancia', 'Externamancy', category from public.skills limit 1;
insert into public.candidate_skills (candidate_id, skill_id) select :'cande', id from public.skills where slug = 'externa-pgtap';
insert into public.candidate_blocked_companies (candidate_id, company_id) values (:'cande', :'oficial');
insert into public.job_requirements (job_id, position, name) select id, 1, 'Externamancia' from public.jobs where title = 'Puesto externo sin nombre';
select public.notify_job_matches();
select is(
  (select (data->>'count')::int from public.notifications where user_id = :'cande' and kind = 'job_matches'), 1,
  'el bloqueo a la oficial no alcanza a las externas'
);

-- La descripción de una importada admite los beneficios completos.
select lives_ok(
  $$update public.jobs set summary = repeat('Beneficio. ', 600) where title = 'Puesto externo con nombre'$$,
  'una descripción larga entra'
);

select throws_ok(
  $$update public.jobs set summary = repeat('a', 24001) where title = 'Puesto externo con nombre'$$,
  '23514', null, 'con un tope'
);
-- En una oferta propia `summary` no se muestra: no puede servir para llenar el buscador.
select tests.authenticate_as(:'rrhh');
select throws_ok(
  format($$insert into public.jobs (company_id, title, summary, language, seniority, employment_type, work_mode, status)
    values (%L, 'Propia rellenada', repeat('palabra ', 100), 'es', 'junior', 'full_time', 'remote', 'draft')$$, :'otra'),
  '23514', null, 'una oferta propia sigue con el tope chico'
);
reset role;

select * from finish();
rollback;
