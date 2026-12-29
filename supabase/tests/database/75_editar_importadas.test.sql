begin;
\ir ../support/helpers.inc

select plan(15);

-- Quién edita qué: el admin, las importadas a mano (nombre escrito, sitio y todo lo demás); cada empresa, solo las propias.
select tests.create_user('admin@editar.pgtap.test') as admin \gset
select public.make_admin('admin@editar.pgtap.test');
select tests.create_user('rrhh@editar.pgtap.test') as rrhh \gset
select tests.authenticate_as(:'rrhh');
select public.onboard_recruiter('Rita', '', 'Editora', 'Editora Propia', 'https://editorapropia.pgtap.test', 'es') as propia \gset
reset role;
select tests.create_profile('cande@editar.pgtap.test', 'candidate') as cande \gset

select tests.authenticate_as(:'admin');
select public.official_company_id() as oficial \gset
insert into public.jobs (company_id, source, external_provider, external_url, external_employer, employer_name, employer_website,
  title, summary, language, seniority, employment_type, work_mode, countries, status)
values (:'oficial', 'imported', 'manual', 'https://vetusta.pgtap.test/1', true, 'Vetusta Pgtap SA', 'https://vetusta.pgtap.test',
  'Puesto para editar', 'Resumen original de la oferta importada.', 'es', 'junior', 'full_time', 'remote', '{AR}', 'published')
returning id as imp \gset
reset role;
select tests.authenticate_as(:'rrhh');
insert into public.jobs (company_id, title, description, language, seniority, employment_type, work_mode, valid_through, status)
values (:'propia', 'Oferta propia de Rita', 'Descripción propia de la oferta.', 'es', 'junior', 'full_time', 'remote', now() + interval '30 days', 'published')
returning id as nat \gset
reset role;

-- El admin cambia cualquier dato de la importada, incluido el nombre escrito de la empresa y su sitio.
select tests.authenticate_as(:'admin');
select lives_ok(
  format($$update public.jobs set employer_name = 'Novedosa Pgtap SA', employer_website = 'https://novedosa.pgtap.test', external_url = 'https://novedosa.pgtap.test/9',
    title = 'Puesto ya editado', summary = 'Resumen corregido por el equipo.', seniority = 'senior', work_mode = 'hybrid', countries = '{UY,AR}', city = 'Montevideo',
    salary_min = 3000, salary_max = 4000, salary_currency = 'USD', salary_period = 'month', salary_basis = 'gross' where id = %L$$, :'imp'),
  'el admin edita todos los datos de una importada'
);
select results_eq(
  format($$select employer_name, employer_website, title, seniority::text, work_mode::text, countries::text[], external_url from public.jobs where id = %L$$, :'imp'),
  $$values ('Novedosa Pgtap SA'::text, 'https://novedosa.pgtap.test'::text, 'Puesto ya editado'::text, 'senior'::text, 'hybrid'::text, array['UY','AR']::text[], 'https://novedosa.pgtap.test/9'::text)$$,
  'quedan guardados'
);
select is((select count(*)::int from public.search_jobs(p_query => 'Novedosa')), 1, 'el nombre nuevo se busca');
select is((select count(*)::int from public.search_jobs(p_query => 'Vetusta')), 0, 'el nombre viejo ya no');
select is((select company_name from public.search_jobs(p_query => 'Puesto ya editado')), 'Novedosa Pgtap SA', 'la tarjeta lleva el nombre nuevo');

-- Pasar a «Empresa confidencial» y volver.
select lives_ok(format($$update public.jobs set employer_name = null, employer_website = null where id = %L$$, :'imp'), 'el admin la pasa a confidencial');
select is((select company_name from public.search_jobs(p_query => 'Puesto ya editado')), null::text, 'sin nombre, la tarjeta no dice de quién es');
select lives_ok(format($$update public.jobs set employer_name = 'Tercera Pgtap SA' where id = %L$$, :'imp'), 'y le vuelve a poner nombre');

-- Lo que no cambia ni el admin: que una oferta pase de propia a externa (ni al revés).
select throws_ok(format($$update public.jobs set external_employer = false where id = %L$$, :'imp'), '42501', null, 'una importada no pasa a ser propia');
select throws_ok(format($$update public.jobs set external_employer = true where id = %L$$, :'nat'), '42501', null, 'una propia no pasa a ser externa');
select throws_ok(format($$update public.jobs set employer_name = 'Disfraz SA' where id = %L$$, :'nat'), '23514', null, 'una oferta propia no lleva un nombre escrito');
reset role;

-- Una empresa no toca las importadas, ni siquiera su nombre escrito.
select tests.authenticate_as(:'rrhh');
update public.jobs set employer_name = 'Intruso SA', title = 'Cambiada por una empresa' where id = :'imp';
reset role;
select is((select employer_name || ' / ' || title from public.jobs where id = :'imp'), 'Tercera Pgtap SA / Puesto ya editado', 'una empresa no puede editar una importada');

-- Sus propias ofertas sí las edita, como siempre.
select tests.authenticate_as(:'rrhh');
select lives_ok(format($$update public.jobs set title = 'Oferta propia retocada' where id = %L$$, :'nat'), 'una empresa edita sus ofertas');
reset role;

-- Quien se postula, ni siquiera ve la acción: no cambia nada.
select tests.authenticate_as(:'cande');
update public.jobs set employer_name = 'Candidata SA', title = 'Cambiada por una candidata' where id = :'imp';
reset role;
select is((select employer_name || ' / ' || title from public.jobs where id = :'imp'), 'Tercera Pgtap SA / Puesto ya editado', 'una candidata no puede editar una importada');

-- Sin sesión, ni el permiso.
select tests.authenticate_as_anon();
select throws_ok(format($$update public.jobs set employer_name = 'Anónima SA' where id = %L$$, :'imp'), '42501', null, 'sin sesión no se edita');
reset role;

select * from finish();
rollback;
