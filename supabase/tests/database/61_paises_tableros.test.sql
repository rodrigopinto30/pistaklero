begin;
\ir ../support/helpers.inc

select plan(6);

select tests.create_profile('admin@paises.pgtap.test', 'admin') as admin \gset
select tests.authenticate_as(:'admin');
select public.admin_add_import_source('Paises SA', 'https://paises.pgtap.test', 'workable', 'paises') as source \gset
reset role;

-- Una oferta en varias ubicaciones trae todos sus países; presencial sin países, se saltea.
set local role service_role;
select is(public.sync_import_source(:'source', '[
  {"externalId": "1", "title": "QA Analyst", "url": "https://boards.pgtap.test/q1", "summary": "Pruebas.", "language": "es",
   "seniority": "senior", "employmentType": "full_time", "workMode": "remote", "countries": ["AR", "UY", "MX"], "city": null},
  {"externalId": "2", "title": "Java Lead", "url": "https://boards.pgtap.test/q2", "summary": "Java.", "language": "es",
   "seniority": "lead", "employmentType": "full_time", "workMode": "onsite", "countries": [], "city": null},
  {"externalId": "3", "title": "Formato viejo", "url": "https://boards.pgtap.test/q3", "summary": "Un país.", "language": "es",
   "seniority": "junior", "employmentType": "full_time", "workMode": "hybrid", "country": "CO", "city": "Bogotá"}
]'::jsonb), '{"created": 2, "updated": 0, "skipped": 1, "closed": 0}'::jsonb, 'crea las válidas y saltea la presencial sin país');
reset role;

select is((select countries from public.jobs where external_id = 'paises:1'), array['AR', 'UY', 'MX'], 'guarda los tres países, en orden');
select is((select countries from public.jobs where external_id = 'paises:3'), array['CO'], 'el formato de un solo país sigue andando');

-- Al volver a sincronizar, la lista se actualiza.
set local role service_role;
select public.sync_import_source(:'source', '[
  {"externalId": "1", "title": "QA Analyst", "url": "https://boards.pgtap.test/q1", "summary": "Pruebas.", "language": "es",
   "seniority": "senior", "employmentType": "full_time", "workMode": "remote", "countries": ["AR"], "city": null}
]'::jsonb);
reset role;
select is((select countries from public.jobs where external_id = 'paises:1'), array['AR'], 'y se actualiza');

-- Sin vacíos ni repetidos, aunque lleguen así.
set local role service_role;
select public.sync_import_source(:'source', '[
  {"externalId": "1", "title": "QA Analyst", "url": "https://boards.pgtap.test/q1", "summary": "Pruebas.", "language": "es",
   "seniority": "senior", "employmentType": "full_time", "workMode": "remote", "countries": ["AR", null, "UY", "AR"], "city": null}
]'::jsonb);
reset role;
select is((select countries from public.jobs where external_id = 'paises:1'), array['AR', 'UY'], 'sin vacíos ni repetidos');
select throws_ok(format($$update public.jobs set countries = array['AR', null] where id = %L$$,
  (select id from public.jobs where external_id = 'paises:1')), '23514', null, 'la base no guarda un país vacío');

select * from finish();
rollback;
