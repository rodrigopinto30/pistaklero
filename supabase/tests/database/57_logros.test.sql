begin;
\ir ../support/helpers.inc

select plan(9);

select tests.create_user('ana@logros.pgtap.test') as ana \gset
select tests.create_user('bea@logros.pgtap.test') as bea \gset
select tests.authenticate_as(:'bea');
select public.onboard_candidate('Bea', '', 'Gómez', 'Backend', 'es');
reset role;
select tests.authenticate_as(:'ana');
select public.onboard_candidate('Ana', '', 'Pérez', 'Frontend', 'es');

select lives_ok(
  format($$insert into public.candidate_achievements (candidate_id, title, context, description, result) values (%L, 'Primer puesto', 'hackathon', 'Un mapa de rampas.', '1.º de 40')$$, :'ana'),
  'agrega un logro'
);
select throws_ok(
  format($$insert into public.candidate_achievements (candidate_id, title, context, description) values (%L, 'Sin qué', 'other', '')$$, :'ana'),
  '23514', null, 'qué hiciste es obligatorio'
);
select throws_ok(
  format($$insert into public.candidate_achievements (candidate_id, title, context, description, url) values (%L, 'Inseguro', 'other', 'Algo', 'http://x.example.com')$$, :'ana'),
  '23514', null, 'el enlace tiene que ser https'
);
select throws_ok(
  format($$insert into public.candidate_achievements (candidate_id, title, context, description) values (%L, 'Ajeno', 'other', 'Algo')$$, :'bea'),
  '42501', null, 'no agrega logros a otra persona'
);
-- Hasta 10.
insert into public.candidate_achievements (candidate_id, title, context, description)
select :'ana', 'Logro ' || n, 'personal_project', 'Algo' from generate_series(2, 10) n;
select throws_ok(
  format($$insert into public.candidate_achievements (candidate_id, title, context, description) values (%L, 'Once', 'other', 'Algo')$$, :'ana'),
  'P0001', null, 'como mucho 10'
);
select throws_ok(
  format($$update public.candidate_achievements set candidate_id = %L where title = 'Primer puesto'$$, :'bea'),
  '42501', null, 'no pasa un logro a otra persona'
);
reset role;

-- Los ve quien puede ver el perfil: con "solo empresas" (lo habitual), otra candidata no.
select tests.authenticate_as(:'bea');
select is((select count(*) from public.candidate_achievements where candidate_id = :'ana')::int, 0, 'perfil solo para empresas: otra candidata no los ve');
reset role;
update public.candidates set visibility = 'public' where user_id = :'ana';
select tests.authenticate_as(:'bea');
select is((select count(*) from public.candidate_achievements where candidate_id = :'ana')::int, 10, 'perfil público: los ve');
reset role;
update public.candidates set visibility = 'hidden' where user_id = :'ana';
select tests.authenticate_as(:'bea');
select is((select count(*) from public.candidate_achievements where candidate_id = :'ana')::int, 0, 'con el perfil oculto, no');
reset role;

select * from finish();
rollback;
