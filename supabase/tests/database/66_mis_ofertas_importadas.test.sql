begin;
\ir ../support/helpers.inc

select plan(8);

select tests.create_user('admin@importadas.pgtap.test') as admin \gset
select public.make_admin('admin@importadas.pgtap.test');
select tests.create_user('rrhh@importadas.pgtap.test') as rrhh \gset
select tests.authenticate_as(:'rrhh');
select public.onboard_recruiter('Rina', '', 'Ajena', 'Ajena SA', 'https://ajena.pgtap.test', 'es') as otra \gset
reset role;

-- El admin importa ofertas de otras empresas: no quedan a nombre de la suya.
select tests.authenticate_as(:'admin');
select public.admin_upsert_unclaimed_company('Importazeta SA', '') as empleadora \gset
select public.admin_confidential_company() as confidencial \gset
insert into public.jobs (company_id, source, external_provider, external_url, title, summary, language, seniority, employment_type, work_mode, status)
values
  (:'empleadora', 'imported', 'manual', 'https://importazeta.pgtap.test/1', 'Importazeta publicada', 'Resumen de la oferta importada.', 'es', 'junior', 'full_time', 'remote', 'published'),
  (:'confidencial', 'imported', 'manual', 'https://importazeta.pgtap.test/2', 'Importazeta oculta', 'Resumen de la oferta importada.', 'es', 'junior', 'full_time', 'remote', 'published');
insert into public.jobs (company_id, source, external_provider, external_id, external_url, title, summary, language, seniority, employment_type, work_mode, status)
values (:'empleadora', 'imported', 'greenhouse', '77', 'https://importazeta.pgtap.test/3', 'Importazeta de tablero', 'Resumen de la oferta importada.', 'es', 'junior', 'full_time', 'remote', 'published');
select public.admin_set_job_hidden((select id from public.jobs where title = 'Importazeta oculta'), true);

select is(
  (select array_agg(title || ':' || status order by title) from public.company_job_stats(p_query => 'Importazeta', p_include_imported => true)),
  array['Importazeta oculta:hidden', 'Importazeta publicada:published'],
  'el admin ve en Mis ofertas las que importó a mano, también la oculta (no las de tableros)'
);
select results_eq(
  $$select imported, employer_name, employer_confidential from public.company_job_stats(p_query => 'Importazeta', p_status => 'hidden', p_include_imported => true)$$,
  $$values (true, 'Empresa confidencial'::text, true)$$,
  'filtra por estado y dice de qué empresa es cada una'
);
select is(
  (select count(*)::int from public.company_job_stats(p_query => 'Importazeta')), 0,
  'sin pedirlas no aparecen (el panel y el detalle quedan como estaban)'
);
select public.admin_set_job_hidden((select id from public.jobs where title = 'Importazeta oculta'), false);
select is(
  (select status::text from public.company_job_stats(p_query => 'Importazeta oculta', p_include_imported => true)), 'published',
  'y la puede volver a publicar'
);
reset role;

select tests.authenticate_as(:'rrhh');
select is(
  (select count(*)::int from public.company_job_stats(p_query => 'Importazeta', p_include_imported => true)), 0,
  'una empresa no ve las importadas aunque las pida'
);
insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, status)
values (:'otra', 'Ajenazeta propia', 'es', 'junior', 'full_time', 'remote', 'published');
select results_eq(
  $$select title, imported, employer_name from public.company_job_stats(p_include_imported => true)$$,
  $$values ('Ajenazeta propia'::text, false, null::text)$$,
  'las propias siguen igual'
);
reset role;

-- Una importada que ya es de una empresa (se la transfirieron) es una oferta más de las suyas.
select tests.authenticate_as(:'admin');
insert into public.jobs (company_id, source, external_provider, external_url, title, summary, language, seniority, employment_type, work_mode, status)
values (:'otra', 'imported', 'manual', 'https://ajena.pgtap.test/9', 'Ajenazeta importada', 'Resumen de la oferta importada.', 'es', 'junior', 'full_time', 'remote', 'published');
reset role;
select tests.authenticate_as(:'rrhh');
select results_eq(
  $$select imported, employer_name from public.company_job_stats(p_query => 'Ajenazeta importada', p_include_imported => true)$$,
  $$values (false, null::text)$$,
  'la dueña la gestiona desde su panel, como las demás'
);
reset role;

select ok(not has_function_privilege('anon', 'public.company_job_stats(text, text, uuid, public.work_mode, text, int, int, uuid, boolean)', 'execute'), 'sin sesión no se puede consultar');

select * from finish();
rollback;
