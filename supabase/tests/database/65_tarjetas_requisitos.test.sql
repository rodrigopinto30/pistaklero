begin;
\ir ../support/helpers.inc

select plan(2);

select tests.create_user('rrhh@fichas.pgtap.test') as rrhh \gset
select tests.authenticate_as(:'rrhh');
select public.onboard_recruiter('Fina', '', 'Fichas', 'Fichas SA', 'https://fichas.pgtap.test', 'es') as company \gset
insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, status)
values (:'company', 'Fichazeta con muchos requisitos', 'es', 'junior', 'full_time', 'remote', 'published')
returning id as job \gset
insert into public.job_requirements (job_id, position, name)
select :'job', n, 'Requisito ' || n from generate_series(1, 10) n;
reset role;

set local role anon;
select is(
  (select jsonb_array_length(requirements) from public.search_jobs(p_query => 'Fichazeta')),
  10, 'la búsqueda trae todos los requisitos (la tarjeta cuenta los que no muestra)'
);
select is(
  (select jsonb_array_length(requirements) from public.company_job_cards(:'company')),
  10, 'y la página de empresa también'
);
reset role;

select * from finish();
rollback;
