begin;
\ir ../support/helpers.inc

select plan(14);

select tests.create_user('rrhh@moderar.pgtap.test') as owner \gset
select tests.authenticate_as(:'owner');
select public.create_company('Moderable', 'https://moderar.pgtap.test', 'es') as company \gset
reset role;
insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, salary_min, salary_max,
  salary_currency, salary_period, salary_basis, valid_through, status)
values (:'company', 'Oferta rara', 'es', 'junior', 'full_time', 'remote', 1000, 1500, 'USD', 'month', 'gross', now() + interval '30 days', 'published')
returning id as job \gset
insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, salary_min, salary_max,
  salary_currency, salary_period, salary_basis, valid_through, status)
values (:'company', 'Oferta estafa', 'es', 'junior', 'full_time', 'remote', 1000, 1500, 'USD', 'month', 'gross', now() + interval '30 days', 'published')
returning id as scam \gset

select tests.create_user('ana@moderar.pgtap.test') as ana \gset
select tests.create_profile('admin@moderar.pgtap.test', 'admin') as admin \gset
select tests.authenticate_as(:'ana');
select public.onboard_candidate('Ana', '', 'Consejos', '', 'es');
select public.create_post('Mi primera publicación', 'Un cuerpo con suficiente texto para publicar.', 'es') as slug \gset
insert into public.job_reports (job_id, reporter_id, reason) values (:'job', auth.uid(), 'fake');
reset role;
select id as post from public.posts where slug = :'slug' \gset

-- Nadie más que el admin modera.
select tests.authenticate_as(:'ana');
select throws_ok(format('select public.admin_set_job_hidden(%L, true)', :'job'), 'P0001', 'not_authorized', 'una candidata no oculta ofertas');
select throws_ok(format('select public.admin_delete_job(%L)', :'job'), 'P0001', 'not_authorized', 'ni las borra');
select throws_ok(format('select public.admin_hide_post(%L)', :'post'), 'P0001', 'not_authorized', 'ni oculta publicaciones');
select throws_ok('select * from public.admin_hidden_jobs()', 'P0001', 'not_authorized', 'ni ve las ofertas ocultas');
reset role;

-- El admin oculta una oferta sin esperar denuncias: deja de ser pública y la denuncia queda resuelta.
select tests.authenticate_as(:'admin');
select public.admin_set_job_hidden(:'job', true);
select ok('Oferta rara' = any(array(select title from public.admin_hidden_jobs())), 'aparece en Ofertas ocultas');
reset role;
select is((select status from public.jobs where id = :'job'), 'hidden'::public.job_status, 'la oferta queda oculta');
select is((select status from public.job_reports where job_id = :'job'), 'actioned'::public.report_status, 'su denuncia queda resuelta');
select tests.authenticate_as_anon();
select is((select count(*)::int from public.jobs where id = :'job'), 0, 'el público ya no la ve');
reset role;

-- Volver a publicarla.
select tests.authenticate_as(:'admin');
select public.admin_set_job_hidden(:'job', false);
reset role;
select is((select status from public.jobs where id = :'job'), 'published'::public.job_status, 'vuelve publicada si sigue vigente');

-- Borrar cualquier oferta (no solo borradores).
select tests.authenticate_as(:'admin');
select public.admin_delete_job(:'scam');
reset role;
select is((select count(*)::int from public.jobs where id = :'scam'), 0, 'la oferta se borra');

-- Ocultar y volver a publicar una publicación.
select tests.authenticate_as(:'admin');
select public.admin_hide_post(:'post');
reset role;
select is((select status from public.posts where id = :'post'), 'hidden'::public.post_status, 'la publicación queda oculta');
select tests.authenticate_as(:'admin');
select public.admin_restore_post(:'post');
reset role;
select is((select status from public.posts where id = :'post'), 'published'::public.post_status, 'y se vuelve a publicar');

-- Todo queda en el registro, con el título (aunque la oferta ya no exista).
select is(
  (select array_agg(action order by id) from public.audit_log where actor_id = :'admin'),
  array['job.hidden', 'job.restored', 'job.deleted', 'post.hidden', 'post.restored'],
  'cada acción queda registrada'
);
select is((select metadata->>'title' from public.audit_log where action = 'job.deleted' and target_id = :'scam'), 'Oferta estafa', 'con el título de lo borrado');

select * from finish();
rollback;
