begin;
\ir ../support/helpers.inc

select plan(19);

-- Tres empresas verificadas y un país que no usa nadie más (IS), con un área y un nivel poco comunes, para no cruzarse con otras ofertas.
select tests.create_user('rrhh@uno.calculadora.pgtap.test') as u1 \gset
select tests.authenticate_as(:'u1');
select public.create_company('Uno', 'https://uno.calculadora.pgtap.test', 'es') as c1 \gset
reset role;
select tests.create_user('rrhh@dos.calculadora.pgtap.test') as u2 \gset
select tests.authenticate_as(:'u2');
select public.create_company('Dos', 'https://dos.calculadora.pgtap.test', 'es') as c2 \gset
reset role;
select tests.create_user('rrhh@tres.calculadora.pgtap.test') as u3 \gset
select tests.authenticate_as(:'u3');
select public.create_company('Tres', 'https://tres.calculadora.pgtap.test', 'es') as c3 \gset
reset role;
-- Una suspendida y una sin verificar.
select tests.create_user('rrhh@cuatro.calculadora.pgtap.test') as u4 \gset
select tests.authenticate_as(:'u4');
select public.create_company('Cuatro', 'https://cuatro.calculadora.pgtap.test', 'es') as c4 \gset
reset role;
select tests.create_user('rrhh@cinco.calculadora.pgtap.test') as u5 \gset
select tests.authenticate_as(:'u5');
select public.create_company('Cinco', 'https://cinco.calculadora.pgtap.test', 'es') as c5 \gset
reset role;
-- Los datos se cargan como el sistema (sin usuario).
select set_config('request.jwt.claims', '', true);
update public.companies set verified_at = now(), status = 'active' where id in (:'c1', :'c2', :'c3', :'c4');
update public.companies set status = 'suspended' where id = :'c4';
update public.companies set verified_at = null, status = 'active' where id = :'c5';

create function pg_temp.oferta(p_company uuid, p_min numeric, p_max numeric, p_countries text[] default '{IS}', p_status public.job_status default 'published',
  p_currency public.currency default 'USD', p_area text default 'legal', p_seniority public.seniority default 'lead', p_regions text[] default '{}') returns uuid language sql as $$
  insert into public.jobs (company_id, title, language, seniority, area, employment_type, work_mode, countries, regions, is_global, salary_min, salary_max, salary_currency, salary_period, salary_basis, valid_through, status)
  values (p_company, 'Puesto de prueba', 'es', p_seniority, p_area, 'full_time', 'remote', p_countries, p_regions, false, p_min, p_max, p_currency, 'month', 'gross', now() + interval '30 days', p_status)
  returning id;
$$;

-- Cuatro de dos empleadores: todavía no alcanza.
select pg_temp.oferta(:'c1', 1900, 2100);
select pg_temp.oferta(:'c1', 2100, 2300);
select pg_temp.oferta(:'c2', 2300, 2500);
select pg_temp.oferta(:'c2', 2500, 2700);

-- Las que no cuentan: otra área, otro nivel, otra moneda, borrador, ocultada, eliminada, de hace más de un año,
-- de una empresa suspendida y de una sin verificar (con muchas, para que se notara si contaran).
select pg_temp.oferta(:'c3', 9000, 9500, p_area => 'health');
select pg_temp.oferta(:'c3', 9000, 9500, p_seniority => 'junior');
select pg_temp.oferta(:'c3', 9000, 9500, p_currency => 'ARS');
select pg_temp.oferta(:'c3', 9000, 9500, p_status => 'draft');
select pg_temp.oferta(:'c3', 9000, 9500, p_status => 'hidden');
select pg_temp.oferta(:'c3', 9000, 9500) as eliminada \gset
update public.jobs set deleted_at = now() where id = :'eliminada';
select pg_temp.oferta(:'c3', 9000, 9500) as vieja \gset
update public.jobs set published_at = now() - interval '13 months' where id = :'vieja';
select pg_temp.oferta(:'c4', 9000, 9500) from generate_series(1, 6);
select pg_temp.oferta(:'c5', 9000, 9500) from generate_series(1, 6);
select is((select count(*)::int from public.salary_reference('legal', 'lead', 'IS')), 0, 'con 4 ofertas de 2 empleadores no hay referencia en el país');

-- La quinta, de un tercer empleador y ya finalizada: también cuenta. Ahora sí.
select pg_temp.oferta(:'c3', 2700, 2900) as quinta \gset
update public.jobs set status = 'ended' where id = :'quinta';
select results_eq(
  $$select salary_low, salary_median, salary_high, currency::text, period::text, basis::text, sample, scope from public.salary_reference('legal', 'lead', 'IS')$$,
  $$values (2200::numeric, 2400::numeric, 2600::numeric, 'USD', 'month', 'gross', 5, 'country')$$,
  'con 5 ofertas de 3 empleadores: mediana y rango del medio, redondeados, en el país'
);

-- La ve cualquiera, sin sesión.
select tests.authenticate_as_anon();
select is((select salary_median from public.salary_reference('legal', 'lead', 'IS')), 2400::numeric, 'la ve cualquiera, sin sesión');
select ok(has_function_privilege('anon', 'public.salary_reference(text, public.seniority, text)', 'execute'), 'anon puede consultarla');
reset role;
select set_config('request.jwt.claims', '', true);

-- Sin país, o con un país del que no hay datos, se amplía a todos (y lo dice). Con lo que haya en la base, el número exacto no se fija.
select is((select scope from public.salary_reference('legal', 'lead', null)), 'any', 'sin país: de todos los países');
select is((select scope from public.salary_reference('legal', 'lead', 'NZ')), 'any', 'país sin datos suficientes: se amplía a todos');
select cmp_ok((select sample from public.salary_reference('legal', 'lead', 'NZ')), '>=', 5, 'y con al menos 5 ofertas');

-- Las globales cuentan en cualquier país.
select pg_temp.oferta(:'c1', 3000, 3200, p_countries => '{}');
update public.jobs set is_global = true where salary_min = 3000 and area = 'legal' and seniority = 'lead';
select is((select sample from public.salary_reference('legal', 'lead', 'IS')), 6, 'una global cuenta también en el país');

-- Las de una región cuentan en sus países (Islandia está en Europa, Argentina no).
select pg_temp.oferta(:'c1', 5000, 5200, p_countries => '{}', p_area => 'telecom', p_seniority => 'semi_senior', p_regions => '{europe}');
select pg_temp.oferta(:'c1', 5200, 5400, p_countries => '{}', p_area => 'telecom', p_seniority => 'semi_senior', p_regions => '{europe}');
select pg_temp.oferta(:'c2', 5400, 5600, p_countries => '{}', p_area => 'telecom', p_seniority => 'semi_senior', p_regions => '{europe}');
select pg_temp.oferta(:'c2', 5600, 5800, p_countries => '{}', p_area => 'telecom', p_seniority => 'semi_senior', p_regions => '{europe}');
select pg_temp.oferta(:'c3', 5800, 6000, p_countries => '{}', p_area => 'telecom', p_seniority => 'semi_senior', p_regions => '{europe}');
select is((select scope from public.salary_reference('telecom', 'semi_senior', 'IS')), 'country', 'una oferta de una región cuenta en sus países');
select is((select scope from public.salary_reference('telecom', 'semi_senior', 'AR')), 'any', 'y no en los países que no son de la región');

-- Entradas raras no rompen nada ni devuelven datos.
select is((select count(*)::int from public.salary_reference('no existe', 'lead', 'IS')), 0, 'un área que no existe no devuelve nada');
select is((select scope from public.salary_reference('legal', 'lead', 'ar; drop table jobs')), 'any', 'un país con formato inválido se ignora');
select throws_ok($$select * from public.salary_reference('legal', 'enorme', 'IS')$$, '22P02', null, 'un nivel que no existe da error de tipo');

-- Un empleador que domina el grupo (3 de 5) no alcanza; con 3 de 6 (la mitad) sí.
select pg_temp.oferta(:'c1', 3000, 3200, p_area => 'hr', p_seniority => 'senior');
select pg_temp.oferta(:'c1', 3100, 3300, p_area => 'hr', p_seniority => 'senior');
select pg_temp.oferta(:'c1', 3200, 3400, p_area => 'hr', p_seniority => 'senior');
select pg_temp.oferta(:'c2', 3300, 3500, p_area => 'hr', p_seniority => 'senior');
select pg_temp.oferta(:'c3', 3400, 3600, p_area => 'hr', p_seniority => 'senior');
select is((select count(*)::int from public.salary_reference('hr', 'senior', 'IS')), 0, 'un empleador con 3 de 5 ofertas domina el grupo: no hay referencia');
select pg_temp.oferta(:'c2', 3500, 3700, p_area => 'hr', p_seniority => 'senior');
select is((select sample from public.salary_reference('hr', 'senior', 'IS')), 6, 'con 3 de 6 (la mitad) sí');

-- Empleadores distintos: las importadas están a nombre de la oficial; cuentan por el nombre escrito, sin mayúsculas,
-- signos ni «S.A.»/«SRL» al final (y las confidenciales, juntas).
select tests.create_user('admin@calculadora.pgtap.test') as admin \gset
select public.make_admin('admin@calculadora.pgtap.test');
create function pg_temp.importada(p_min numeric, p_nombre text) returns void language plpgsql as $$
declare v_id uuid;
begin
  v_id := pg_temp.oferta(public.official_company_id(), p_min, p_min + 200, p_area => 'education', p_seniority => 'trainee');
  update public.jobs set source = 'imported', external_url = 'https://x.calculadora.pgtap.test/' || v_id, external_provider = 'manual',
    external_employer = true, employer_name = p_nombre where id = v_id;
end;
$$;
select pg_temp.importada(4100, 'Alfa');
select pg_temp.importada(4200, 'Alfa S.A.');
select pg_temp.importada(4300, 'ALFA SA');
select pg_temp.importada(4400, 'Beta');
select pg_temp.importada(4500, 'Beta, S.R.L.');
select is((select count(*)::int from public.salary_reference('education', 'trainee', 'IS')), 0, '5 importadas que son 2 empleadores escritos de distinta forma no alcanzan');
select pg_temp.importada(4600, 'Gamma');
select results_eq(
  $$select sample, scope from public.salary_reference('education', 'trainee', 'IS')$$,
  $$values (6, 'country')$$,
  'con un tercer empleador importado, 6 ofertas (Alfa 3 de 6) alcanzan'
);
select pg_temp.importada(4700, null);
select pg_temp.importada(4800, null);
select is((select sample from public.salary_reference('education', 'trainee', null)), 8, 'las confidenciales cuentan, juntas como un solo empleador');

-- La función no da acceso a la tabla.
select ok(not has_table_privilege('anon', 'public.jobs', 'insert'), 'un visitante sigue sin escribir ofertas');

select * from finish();
rollback;
