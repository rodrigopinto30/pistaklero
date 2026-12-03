begin;
\ir ../support/helpers.inc

select plan(11);

select tests.create_user('rrhh@ocultar.pgtap.test') as rrhh \gset
select tests.authenticate_as(:'rrhh');
select public.onboard_recruiter('Olga', '', 'Ocultar', 'Ocultar SA', 'https://ocultar.pgtap.test', 'es') as company \gset
insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, valid_through, status)
values (:'company', 'Oferta que se pausa', 'es', 'junior', 'full_time', 'remote', now() + interval '30 days', 'published')
returning id as job \gset
insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, valid_through, status)
values (:'company', 'Borrador suelto', 'es', 'junior', 'full_time', 'remote', now() + interval '30 days', 'draft')
returning id as draft \gset
reset role;

-- Una candidata se postula.
select tests.create_user('cata@ocultar.pgtap.test') as cata \gset
select tests.authenticate_as(:'cata');
select public.onboard_candidate('Cata', '', 'Postula', '', 'es');
select public.apply_to_job(:'job', '{}');
reset role;

-- Ocultarla (pausarla) le avisa.
select tests.authenticate_as(:'rrhh');
update public.jobs set status = 'closed' where id = :'job';
reset role;
select is(
  (select data ->> 'job_title' from public.notifications where user_id = :'cata' and kind = 'job_paused'),
  'Oferta que se pausa', 'al ocultarla se avisa a quien se postuló'
);

-- Otra empresa no la puede eliminar.
select tests.create_user('otra@ocultar-otra.pgtap.test') as other \gset
select tests.authenticate_as(:'other');
select public.onboard_recruiter('Otro', '', 'Ajeno', 'Otra SA', 'https://ocultar-otra.pgtap.test', 'es');
select throws_ok(format('select public.delete_my_job(%L)', :'job'), 'P0001', 'not_authorized', 'otra empresa no elimina ofertas ajenas');
reset role;

-- La empresa la vuelve a mostrar y después la elimina.
select tests.authenticate_as(:'rrhh');
update public.jobs set status = 'published' where id = :'job';
select lives_ok(format('select public.delete_my_job(%L)', :'job'), 'la empresa elimina su oferta');
select is((select count(*)::int from public.jobs where id = :'job'), 0, 'y deja de verla');
select is((select count(*)::int from public.company_job_stats()), 1, 'ni aparece en Mis ofertas (queda el borrador)');
select lives_ok(format('select public.delete_my_job(%L)', :'draft'), 'un borrador también se elimina');
reset role;

select is((select deleted_at is not null and status = 'ended' from public.jobs where id = :'job'), true, 'la oferta con postulaciones queda archivada (y su búsqueda, finalizada)');
select is((select count(*)::int from public.jobs where id = :'draft'), 0, 'el borrador sin postulaciones se borra de verdad');
select is(
  (select data ->> 'company' from public.notifications where user_id = :'cata' and kind = 'application_status' and data ->> 'status' = 'job_closed'),
  'Ocultar SA', 'al eliminarla también se avisa: su postulación pasa a Búsqueda finalizada'
);
select is((select count(*)::int from public.applications where job_id = :'job' and candidate_id = :'cata'), 1, 'la postulación queda en su historial');

select tests.authenticate_as_anon();
select is((select count(*)::int from public.jobs where id = :'job'), 0, 'nadie más la ve');
reset role;

select * from finish();
rollback;
