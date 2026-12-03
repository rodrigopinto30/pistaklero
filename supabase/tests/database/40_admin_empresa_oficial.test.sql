begin;
\ir ../support/helpers.inc

select plan(13);

-- La empresa oficial: una sola, verificada, activa y con el dominio de Pistaklero.
select is((select count(*)::int from public.companies where is_official), 1, 'hay una sola empresa oficial');
select ok(
  (select status = 'active' and verified_at is not null and domain = 'pistaklero.com' from public.companies where is_official),
  'activa, verificada y con el dominio pistaklero.com'
);
select throws_ok(
  $$insert into public.companies (slug, name, is_official) values ('otra-oficial', 'Otra oficial', true)$$,
  '23505', null, 'no puede haber dos'
);

-- Al nombrar admins, entran al equipo de la empresa oficial como dueños.
select tests.create_user('ana@oficial.pgtap.test') as ana \gset
select tests.create_user('beto@oficial.pgtap.test') as beto \gset
select public.make_admin('ana@oficial.pgtap.test');
select public.make_admin('beto@oficial.pgtap.test');
select is(
  (select company_id from public.company_members where user_id = :'ana'),
  public.official_company_id(),
  'el admin nuevo es del equipo de la empresa oficial'
);
select is((select member_role::text from public.company_members where user_id = :'ana'), 'owner', 'como dueño');

-- Como admin, hace lo de una empresa: su empresa es la oficial y publica ofertas a su nombre.
select tests.authenticate_as(:'ana');
select is(public.my_company_id(), public.official_company_id(), 'para el admin, "mi empresa" es la oficial');
select lives_ok(
  $$insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, salary_min, salary_max,
      salary_currency, salary_period, salary_basis, valid_through, status)
    values (public.my_company_id(), 'Oferta del equipo', 'es', 'junior', 'full_time', 'remote', 1000, 1500, 'USD', 'month', 'gross',
      now() + interval '30 days', 'published')$$,
  'publica una oferta como la empresa oficial'
);
select is(
  (select count(*)::int from public.jobs where company_id = public.official_company_id() and title = 'Oferta del equipo'),
  1, 'y la ve en su empresa'
);
select lives_ok('select * from public.talent_cards()', 'explora talento');

-- No se postula: eso sigue siendo de candidatas y candidatos.
select throws_ok(
  $$select public.apply_to_job((select id from public.jobs where title = 'Oferta del equipo'))$$,
  'P0001', 'not_candidate', 'el admin no se postula'
);

-- El equipo de la empresa oficial se arma con "Nombrar admin": no se invita ni se saca gente desde "Equipo".
select throws_ok(
  $$select public.create_invitation('alguien@oficial.pgtap.test', repeat('a', 64))$$,
  'P0001', 'official_company', 'no se invita gente a la empresa oficial'
);
select throws_ok(
  format('select public.update_member(%L, %L)', :'beto', 'remove'),
  'P0001', 'official_company', 'ni se saca a otro admin del equipo'
);

-- Y la moderación no la suspende.
select throws_ok(
  format('select public.admin_set_company_status(%L, %L)', public.official_company_id(), 'suspended'),
  'P0001', 'official_company', 'la empresa oficial no se suspende'
);
reset role;

select * from finish();
rollback;
