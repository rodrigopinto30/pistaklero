begin;
\ir ../support/helpers.inc

select plan(18);

select tests.create_profile('admin@posteos.pgtap.test', 'admin') as admin \gset
select tests.create_profile('ana@posteos.pgtap.test', 'candidate') as ana \gset

-- Empresa confidencial: solo el admin, una sola, sin página en Empresas ni en "sin reclamar".
select tests.authenticate_as(:'ana');
select throws_ok($$select public.admin_confidential_company()$$, 'P0001', 'not_authorized', 'solo el admin usa la empresa confidencial');
reset role;

select tests.authenticate_as(:'admin');
select public.admin_confidential_company() as confidential \gset
select is(public.admin_confidential_company(), :'confidential'::uuid, 'es siempre la misma');
select isnt(public.admin_upsert_unclaimed_company('Empresa confidencial', ''), :'confidential'::uuid, 'importar con ese nombre crea otra empresa');
select throws_ok($$select public.admin_upsert_unclaimed_company('BigBank', 'https://pistaklero.com')$$, 'P0001', 'company_exists', 'no se importa a nombre de una empresa registrada (la oficial)');
select public.admin_upsert_unclaimed_company('Sin reclamar', 'https://sinreclamar.pgtap.test') as unclaimed \gset
select is(public.admin_upsert_unclaimed_company('Otra forma', 'https://www.sinreclamar.pgtap.test/x'), :'unclaimed'::uuid, 'una sin reclamar del mismo dominio sí se reusa');
insert into public.jobs (company_id, source, status, title, summary, language, seniority, employment_type, work_mode, valid_through, external_url, external_provider)
values (:'confidential', 'imported', 'published', 'Analista confidencial', 'Resumen breve.', 'es', 'junior', 'full_time', 'remote', now() + interval '30 days',
        'https://www.linkedin.com/posts/alguien_busqueda-activity-123', 'manual')
returning id as job \gset
select is((select slug::text from public.companies where id = :'confidential'), 'empresa-confidencial', 'slug fijo (la app lo reconoce por él)');
select ok(not exists (select 1 from public.admin_unclaimed_companies() where id = :'confidential'), 'no está en "Empresas sin reclamar"');
select throws_ok(format($$select public.admin_transfer_company(%L, 'ana@posteos.pgtap.test')$$, :'confidential'), 'P0001', 'not_unclaimed', 'no se transfiere');
select throws_ok(format($$select public.admin_set_company_status(%L, 'suspended')$$, :'confidential'), 'P0001', 'confidential_company', 'no se suspende');
reset role;

select tests.authenticate_as_anon();
select ok(not exists (select 1 from public.company_cards(p_query => 'confidencial')), 'no aparece en Empresas');
select is((select company_slug from public.search_jobs(p_query => 'Analista confidencial') where id = :'job'), 'empresa-confidencial', 'la oferta sí aparece en Empleos');
reset role;

-- Enlace a un posteo: el botón cambia de texto.
select ok(public.is_social_post_url('https://www.linkedin.com/posts/acme_hiring-activity-1'), 'posteo de LinkedIn');
select ok(public.is_social_post_url('https://ar.linkedin.com/feed/update/urn:li:activity:1/'), 'posteo de LinkedIn (feed)');
select ok(public.is_social_post_url('https://x.com/acme/status/1'), 'posteo de X');
select ok(not public.is_social_post_url('https://www.linkedin.com/jobs/view/123'), 'un empleo de LinkedIn no es un posteo');
select ok(not public.is_social_post_url('https://evil-linkedin.com/posts/x'), 'otro dominio, no');
select ok((select external_is_post from public.jobs where id = :'job'), 'la oferta lo guarda');
select tests.authenticate_as_anon();
select ok((select external_post from public.search_jobs(p_query => 'Analista confidencial') where id = :'job'), 'y la tarjeta lo trae');
reset role;

select * from finish();
rollback;
