begin;
\ir ../support/helpers.inc

select plan(9);

select tests.create_user('rrhh@requisitos.pgtap.test') as rrhh \gset
select tests.authenticate_as(:'rrhh');
select public.onboard_recruiter('Rita', '', 'Requisitos', 'Requisitos SA', 'https://requisitos.pgtap.test', 'es') as company \gset
insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, valid_through, status)
values (:'company', 'Reqtest Ingeniera de IA', 'es', 'senior', 'full_time', 'remote', now() + interval '30 days', 'published')
returning id as job \gset

-- La empresa carga requisitos con y sin años.
select lives_ok(
  format($$insert into public.job_requirements (job_id, position, name, years) values
    (%1$L, 1, 'Python', 8), (%1$L, 2, 'RAG', null), (%1$L, 3, 'Liderazgo de equipos', 2)$$, :'job'),
  'carga requisitos con años opcionales'
);
select throws_ok(
  format($$insert into public.job_requirements (job_id, position, name) values (%L, 4, '   ')$$, :'job'),
  '23514', null, 'un requisito necesita nombre'
);
select throws_ok(
  format($$insert into public.job_requirements (job_id, position, name, years) values (%L, 4, 'Go', 99)$$, :'job'),
  '23514', null, 'y años razonables'
);
reset role;

-- Otra empresa no puede tocarlos.
select tests.create_user('otra@requisitos-otra.pgtap.test') as other \gset
select tests.authenticate_as(:'other');
select public.onboard_recruiter('Otro', '', 'Ajeno', 'Otra SA', 'https://requisitos-otra.pgtap.test', 'es');
select throws_ok(
  format($$insert into public.job_requirements (job_id, position, name) values (%L, 5, 'Intruso')$$, :'job'),
  '42501', null, 'otra empresa no agrega requisitos'
);
delete from public.job_requirements where job_id = :'job';
reset role;
select is((select count(*)::int from public.job_requirements where job_id = :'job'), 3, 'ni los borra');

-- Hasta 15 por oferta.
insert into public.job_requirements (job_id, position, name) select :'job', n, 'Extra ' || n from generate_series(4, 15) n;
select throws_ok(
  format($$insert into public.job_requirements (job_id, position, name) values (%L, 15, 'Uno más')$$, :'job'),
  null, null, 'no pasa de 15'
);
delete from public.job_requirements where job_id = :'job' and position > 3;

-- La búsqueda encuentra la oferta por un requisito y la tarjeta muestra los primeros tres, con sus años.
select tests.authenticate_as_anon();
select is((select count(*)::int from public.search_jobs('reqtest rag')), 1, 'se encuentra por un requisito');
select is(
  (select requirements from public.search_jobs('reqtest')),
  '[{"name": "Python", "years": 8}, {"name": "RAG", "years": null}, {"name": "Liderazgo de equipos", "years": 2}]'::jsonb,
  'la tarjeta trae los requisitos en orden, con sus años'
);
select is((select count(*)::int from public.job_requirements where job_id = :'job'), 3, 'cualquiera los ve con la oferta');
reset role;

select * from finish();
rollback;
