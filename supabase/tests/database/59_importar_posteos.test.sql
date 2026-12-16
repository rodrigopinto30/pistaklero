begin;
\ir ../support/helpers.inc

select plan(10);

select tests.create_profile('admin@posteos.pgtap.test', 'admin') as admin \gset

-- Un posteo que no dice qué empresa busca: oferta sin nombre (y sin crear ninguna empresa).
select tests.authenticate_as(:'admin');
select throws_ok($$select public.admin_upsert_unclaimed_company('BigBank', 'https://pistaklero.com')$$, 'P0001', 'company_exists', 'no se importa a nombre de una empresa registrada (la oficial)');
select public.admin_upsert_unclaimed_company('Sin reclamar', 'https://sinreclamar.pgtap.test') as unclaimed \gset
select is(public.admin_upsert_unclaimed_company('Otra forma', 'https://www.sinreclamar.pgtap.test/x'), :'unclaimed'::uuid, 'una sin reclamar del mismo dominio sí se reusa');
insert into public.jobs (company_id, source, status, title, summary, language, seniority, employment_type, work_mode, valid_through, external_url, external_provider, external_employer)
values (public.official_company_id(), 'imported', 'published', 'Analista confidencial', 'Resumen breve.', 'es', 'junior', 'full_time', 'remote', now() + interval '30 days',
        'https://www.linkedin.com/posts/alguien_busqueda-activity-123', 'manual', true)
returning id as job \gset
reset role;

select tests.authenticate_as_anon();
select is((select company_slug from public.search_jobs(p_query => 'Analista confidencial') where id = :'job'), null::text, 'la oferta aparece en Empleos, sin página de empresa');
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
