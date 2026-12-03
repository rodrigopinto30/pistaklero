begin;
\ir ../support/helpers.inc

select plan(11);

select tests.create_user('cv@pgtap.test') as u \gset
select tests.create_user('cv2@pgtap.test') as u2 \gset
select tests.create_user('cv3@pgtap.test') as u3 \gset

select tests.authenticate_as(:'u');
select is(public.take_cv_import_slot(), 'ok', 'la primera lectura del día se puede');
select is(public.take_cv_import_slot(), 'ok', 'lectura 2');
select is(public.take_cv_import_slot(), 'ok', 'lectura 3');
select is(public.take_cv_import_slot(), 'ok', 'lectura 4');
select is(public.take_cv_import_slot(), 'ok', 'la quinta también');
select is(public.take_cv_import_slot(), 'user_limit', 'la sexta en 24 horas no');
select throws_ok($$select * from public.cv_imports$$, '42501', null, 'nadie lee el registro desde la app');
reset role;

-- Lo de hace más de un día ya no cuenta.
update public.cv_imports set created_at = now() - interval '25 hours' where user_id = :'u';
select tests.authenticate_as(:'u');
select is(public.take_cv_import_slot(), 'ok', 'al día siguiente vuelve a poder');
reset role;

select tests.authenticate_as(:'u2');
select is(public.take_cv_import_slot(), 'ok', 'el límite es por persona');
reset role;

-- Tope del sitio: con 200 lecturas en el día, nadie más puede, aunque no haya usado las suyas.
delete from public.cv_imports;
insert into public.cv_imports (user_id) select :'u2'::uuid from generate_series(1, 200);
select tests.authenticate_as(:'u3');
select is(public.take_cv_import_slot(), 'site_limit', 'con 200 lecturas en el día, el sitio frena');
reset role;

set local role anon;
select throws_ok($$select public.take_cv_import_slot()$$, '42501', null, 'sin sesión no se puede');
reset role;

select * from finish();
rollback;
