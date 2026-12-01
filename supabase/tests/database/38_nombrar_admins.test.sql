begin;
\ir ../support/helpers.inc

select plan(16);

select tests.create_profile('jefa@admins.pgtap.test', 'admin') as boss \gset
select tests.create_user('nueva@admins.pgtap.test') as fresh \gset

-- Una candidata que completó el registro (sin actividad) y una empresa recién creada.
select tests.create_user('cata@admins.pgtap.test') as cata \gset
select tests.authenticate_as(:'cata');
select public.onboard_candidate('Cata', '', 'Admin', '', 'es');
reset role;
select tests.create_user('rrhh@admins.pgtap.test') as rrhh \gset
select tests.authenticate_as(:'rrhh');
select public.onboard_recruiter('Rita', '', 'Admin', 'Empresa de paso', 'https://admins.pgtap.test', 'es') as rrhh_company \gset
reset role;

-- Una candidata con actividad (una publicación) y una empresa con una oferta.
select tests.create_user('activa@admins.pgtap.test') as activa \gset
select tests.authenticate_as(:'activa');
select public.onboard_candidate('Activa', '', 'Publica', '', 'es');
select public.create_post('Mi primera publicación', 'Un cuerpo con suficiente texto para publicar.', 'es');
reset role;
select tests.create_user('ofertas@admins-ofertas.pgtap.test') as con_ofertas \gset
select tests.authenticate_as(:'con_ofertas');
select public.onboard_recruiter('Otro', '', 'Reclutador', 'Con ofertas', 'https://admins-ofertas.pgtap.test', 'es') as other_company \gset
reset role;
insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, salary_min, salary_max,
  salary_currency, salary_period, salary_basis, valid_through, status)
values (:'other_company', 'Oferta real', 'es', 'junior', 'full_time', 'remote', 1000, 1500, 'USD', 'month', 'gross', now() + interval '30 days', 'published');

-- Nadie más que un admin nombra admins (y make_admin no se llama desde la app).
select tests.authenticate_as(:'cata');
select throws_ok($$select public.admin_grant_admin('nueva@admins.pgtap.test')$$, 'P0001', 'not_authorized', 'una candidata no nombra admins');
select throws_ok('select * from public.admin_list_admins()', 'P0001', 'not_authorized', 'ni ve la lista');
select throws_ok($$select public.make_admin('cata@admins.pgtap.test')$$, '42501', null, 'make_admin no se llama desde la app');
reset role;

select tests.authenticate_as(:'boss');
select throws_ok($$select public.admin_grant_admin('nadie@admins.pgtap.test')$$, 'P0001', 'user_not_found', 'tiene que existir la cuenta');

-- Una cuenta sin rol, una candidata recién registrada y una empresa recién creada: pasan a admin.
select is(public.admin_grant_admin('  Nueva@Admins.pgtap.test '), :'fresh'::uuid, 'una cuenta sin rol (sin importar mayúsculas ni espacios)');
select is(public.admin_grant_admin('cata@admins.pgtap.test'), :'cata'::uuid, 'una candidata que completó el registro');
select is(public.admin_grant_admin('rrhh@admins.pgtap.test'), :'rrhh'::uuid, 'una empresa recién creada');
select throws_ok($$select public.admin_grant_admin('nueva@admins.pgtap.test')$$, 'P0001', 'already_admin', 'no se nombra dos veces');

-- Con actividad, no: se rechaza y no cambia nada.
select throws_ok($$select public.admin_grant_admin('activa@admins.pgtap.test')$$, 'P0001', 'has_activity', 'una cuenta con publicaciones no pasa a admin');
select throws_ok($$select public.admin_grant_admin('ofertas@admins-ofertas.pgtap.test')$$, 'P0001', 'has_activity', 'ni una empresa con ofertas');
select ok(
  array['jefa@admins.pgtap.test', 'nueva@admins.pgtap.test', 'cata@admins.pgtap.test', 'rrhh@admins.pgtap.test'] <@ array(select email from public.admin_list_admins()),
  'la lista muestra a los nuevos admins'
);
reset role;

select is((select role from public.profiles where id = :'cata'), 'admin'::public.user_role, 'la candidata ahora es admin');
select is((select count(*)::int from public.candidates where user_id = :'cata'), 0, 'sin su perfil de candidata');
select is((select full_name from public.people where user_id = :'cata'), 'Cata Admin', 'pero con su nombre');
select is((select count(*)::int from public.companies where id = :'rrhh_company'), 0, 'la empresa recién creada se borra');
select is((select metadata->>'previous_role' from public.audit_log where action = 'admin.granted' and target_id = :'cata'), 'candidate',
  'queda en el registro, con el rol que tenía');

select * from finish();
rollback;
