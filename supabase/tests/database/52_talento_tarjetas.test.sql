begin;
\ir ../support/helpers.inc

select plan(5);

select tests.create_user('rrhh@tarjetas.pgtap.test') as owner \gset
select tests.authenticate_as(:'owner');
select public.create_company('Tarjetas Pgtap', 'https://tarjetas.pgtap.test', 'es') as company \gset
reset role;

select tests.create_profile('ana@tarjetas.pgtap.test', 'candidate') as ana \gset
select tests.create_profile('beto@tarjetas.pgtap.test', 'candidate') as beto \gset
insert into public.people (user_id, first_name, last_name) values (:'ana', 'Ana', 'Tarjetaspgtap'), (:'beto', 'Beto', 'Tarjetaspgtap');
insert into public.candidates (user_id, slug, headline, visibility, cover_path) values
  (:'ana', 'ana-tarjetas-pgtap', 'Frontend', 'public', :'ana' || '/0123456789abcdef0123456789abcdef.webp'),
  (:'beto', 'beto-tarjetas-pgtap', 'Backend', 'public', null);
-- Ana: un trabajo terminado y dos actuales (vale el que empezó último). Beto: solo uno terminado.
insert into public.candidate_experiences (candidate_id, title, company_name, start_date, end_date) values
  (:'ana', 'Pasante', 'Vieja SA', '2019-01-01', '2020-01-01'),
  (:'ana', 'Docente', 'Escuela', '2021-01-01', null),
  (:'ana', 'Desarrolladora', 'Acme', '2023-03-01', null),
  (:'beto', 'Analista', 'Otra SA', '2020-01-01', '2022-01-01');

select tests.authenticate_as(:'owner');
select results_eq(
  $$select current_title, current_company from public.talent_cards('tarjetaspgtap') where full_name = 'Ana Tarjetaspgtap'$$,
  $$values ('Desarrolladora'::text, 'Acme'::text)$$,
  'el puesto actual es el más reciente sin fecha de fin'
);
select is((select current_title from public.talent_cards('tarjetaspgtap') where full_name = 'Beto Tarjetaspgtap'), null, 'sin un trabajo actual, no hay puesto');
select is((select cover_path from public.talent_cards('tarjetaspgtap') where full_name = 'Ana Tarjetaspgtap'), :'ana' || '/0123456789abcdef0123456789abcdef.webp', 'trae la portada');
select is((select count(*)::int from public.talent_cards('tarjetaspgtap')), 2, 'una fila por persona (no una por experiencia)');

select public.toggle_saved_candidate(:'ana');
select is((select current_company from public.saved_candidate_cards() where user_id = :'ana'), 'Acme', 'en Perfiles guardados también');
reset role;

select * from finish();
rollback;
