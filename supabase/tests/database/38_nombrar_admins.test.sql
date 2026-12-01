begin;
\ir ../support/helpers.inc

select plan(9);

select tests.create_profile('jefa@admins.pgtap.test', 'admin') as boss \gset
select tests.create_user('nueva@admins.pgtap.test') as fresh \gset
select tests.create_profile('cata@admins.pgtap.test', 'candidate') as cata \gset

-- Nadie más que un admin nombra admins.
select tests.authenticate_as(:'cata');
select throws_ok($$select public.admin_grant_admin('nueva@admins.pgtap.test')$$, 'P0001', 'not_authorized', 'una candidata no nombra admins');
select throws_ok('select * from public.admin_list_admins()', 'P0001', 'not_authorized', 'ni ve la lista');
reset role;

select tests.authenticate_as(:'boss');
select throws_ok($$select public.admin_grant_admin('nadie@admins.pgtap.test')$$, 'P0001', 'user_not_found', 'tiene que existir la cuenta');
select throws_ok($$select public.admin_grant_admin('cata@admins.pgtap.test')$$, 'P0001', 'already_onboarded', 'una candidata no pasa a ser admin');
select is(public.admin_grant_admin('  Nueva@Admins.pgtap.test '), :'fresh'::uuid, 'una cuenta nueva sí (sin importar mayúsculas ni espacios)');
select throws_ok($$select public.admin_grant_admin('nueva@admins.pgtap.test')$$, 'P0001', 'already_admin', 'no se nombra dos veces');
select ok(
  array['jefa@admins.pgtap.test', 'nueva@admins.pgtap.test'] <@ array(select email from public.admin_list_admins()),
  'la lista muestra a los dos'
);
reset role;

select is((select role from public.profiles where id = :'fresh'), 'admin'::public.user_role, 'la cuenta nueva es admin');
select is((select metadata->>'email' from public.audit_log where action = 'admin.granted' and target_id = :'fresh'), 'nueva@admins.pgtap.test',
  'queda en el registro');

select * from finish();
rollback;
