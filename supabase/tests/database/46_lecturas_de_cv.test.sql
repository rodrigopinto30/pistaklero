begin;
\ir ../support/helpers.inc

select plan(7);

select tests.create_user('cv@pgtap.test') as u \gset
select tests.create_user('cv2@pgtap.test') as u2 \gset

select tests.authenticate_as(:'u');
select is(public.take_cv_import_slot(), true, 'la primera lectura del día se puede');
select public.take_cv_import_slot();
select public.take_cv_import_slot();
select public.take_cv_import_slot();
select is(public.take_cv_import_slot(), true, 'la quinta también');
select is(public.take_cv_import_slot(), false, 'la sexta en 24 horas no');
select throws_ok($$select * from public.cv_imports$$, '42501', null, 'nadie lee el registro desde la app');
reset role;

-- Lo de hace más de un día ya no cuenta.
update public.cv_imports set created_at = now() - interval '25 hours' where user_id = :'u';
select tests.authenticate_as(:'u');
select is(public.take_cv_import_slot(), true, 'al día siguiente vuelve a poder');
reset role;

select tests.authenticate_as(:'u2');
select is(public.take_cv_import_slot(), true, 'el límite es por persona');
reset role;

set local role anon;
select throws_ok($$select public.take_cv_import_slot()$$, '42501', null, 'sin sesión no se puede');
reset role;

select * from finish();
rollback;
