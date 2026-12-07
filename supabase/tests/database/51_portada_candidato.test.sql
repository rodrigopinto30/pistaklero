begin;
\ir ../support/helpers.inc

select plan(8);

select tests.create_user('ana@portada.pgtap.test') as ana \gset
select tests.authenticate_as(:'ana');
select public.onboard_candidate('Ana', '', 'Portada', 'Frontend', 'es');
reset role;
select tests.create_user('beto@portada.pgtap.test') as beto \gset
select tests.authenticate_as(:'beto');
select public.onboard_candidate('Beto', '', 'Portada', 'Backend', 'es');
reset role;
select tests.create_user('rrhh@portada.pgtap.test') as recruiter \gset
select tests.authenticate_as(:'recruiter');
select public.create_company('Portadas', 'https://portada.pgtap.test', 'es') as company \gset
reset role;

select tests.authenticate_as(:'ana');
select lives_ok(format($$select public.set_my_cover(%L)$$, :'ana' || '/0123456789abcdef0123456789abcdef.webp'), 'pone su portada');
select is((select cover_path from public.candidates where user_id = :'ana'), :'ana' || '/0123456789abcdef0123456789abcdef.webp', 'queda guardada');
select throws_ok(format($$select public.set_my_cover(%L)$$, :'beto' || '/0123456789abcdef0123456789abcdef.webp'), 'P0001', 'invalid_path',
  'no puede usar un archivo de la carpeta de otra persona');
select throws_ok(format($$update public.candidates set cover_path = %L where user_id = %L$$, :'beto' || '/0123456789abcdef0123456789abcdef.webp', :'ana'),
  '42501', null, 'tampoco cambiando la columna directo');
select lives_ok($$select public.set_my_cover('')$$, 'la quita');
select is((select cover_path from public.candidates where user_id = :'ana'), null, 'queda sin portada');
reset role;

select tests.authenticate_as(:'recruiter');
select throws_ok(format($$select public.set_my_cover(%L)$$, :'recruiter' || '/0123456789abcdef0123456789abcdef.webp'), 'P0001', 'not_candidate',
  'una cuenta de empresa no tiene portada personal');
reset role;

select tests.authenticate_as_anon();
select throws_ok($$select public.set_my_cover('')$$, '42501', null, 'sin sesión no se puede');
reset role;

select * from finish();
rollback;
