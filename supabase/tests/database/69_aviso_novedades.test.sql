begin;
\ir ../support/helpers.inc

select plan(12);

select ok('feature_announcement' = any(enum_range(null::public.notification_kind)::text[]), 'existe el tipo de aviso de novedades');

-- Lo crea el sistema para una persona; ella lo ve, y nadie puede crearse uno desde la app.
select tests.create_profile('empresa@novedades.pgtap.test', 'recruiter') as u \gset
select lives_ok(
  format($$select public.notify(%L, 'feature_announcement', '{"feature": "job_schedule"}'::jsonb, 'feature_announcement:job_schedule')$$, :'u'),
  'el sistema le avisa a una persona'
);
select tests.authenticate_as(:'u');
select is((select count(*) from public.notifications where kind = 'feature_announcement'), 1::bigint, 'la persona ve su aviso');
select throws_ok(
  format($$insert into public.notifications (user_id, kind, data) values (%L, 'feature_announcement', '{}'::jsonb)$$, :'u'),
  '42501', null, 'nadie se crea un aviso desde la app'
);
reset role;
delete from public.notifications where kind = 'feature_announcement';

-- Equipos de prueba: una activa con una oferta propia; otra con solo una oferta eliminada; otra con solo una importada;
-- una suspendida; una con un miembro suspendido; y el equipo de la empresa oficial con una oferta propia.
create function pg_temp.company(p_email text, p_name text) returns uuid language plpgsql as $$
declare
  v_user uuid := tests.create_user(p_email);
begin
  perform tests.authenticate_as(v_user);
  perform public.onboard_recruiter('Rita', '', 'Prueba', p_name, 'https://' || p_name || '.novedades.pgtap.test', 'es');
  reset role;
  return v_user;
end;
$$;
select pg_temp.company('activa@novedades.pgtap.test', 'activa') as activa \gset
select pg_temp.company('eliminada@novedades.pgtap.test', 'eliminada') as eliminada \gset
select pg_temp.company('importada@novedades.pgtap.test', 'importada') as importada \gset
select pg_temp.company('suspendida@novedades.pgtap.test', 'suspendida') as suspendida \gset
select pg_temp.company('miembro@novedades.pgtap.test', 'miembro') as miembro \gset
select pg_temp.company('sinofertas@novedades.pgtap.test', 'sinofertas') as sinofertas \gset
select tests.create_user('admin@novedades.pgtap.test') as admin \gset
select public.make_admin('admin@novedades.pgtap.test');

-- Una oferta propia de cada equipo (la de la oficial, a nombre de su empresa; la de "importada", importada).
create function pg_temp.native_job(p_user uuid, p_deleted boolean default false) returns void language sql as $$
  insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, salary_min, salary_max, salary_currency, salary_period, salary_basis, status, deleted_at)
  select company_id, 'Oferta propia', 'es', 'junior', 'full_time', 'remote', 1000, 1500, 'USD', 'month', 'gross', 'published', case when p_deleted then now() end
  from public.company_members where user_id = p_user;
$$;
select pg_temp.native_job(:'activa');
select pg_temp.native_job(:'eliminada', true);
select pg_temp.native_job(:'suspendida');
select pg_temp.native_job(:'miembro');
select pg_temp.native_job(:'admin');
insert into public.jobs (company_id, source, status, title, summary, language, seniority, employment_type, work_mode, valid_through, external_url, external_provider)
select company_id, 'imported', 'published', 'Oferta importada', 'Resumen breve.', 'es', 'junior', 'full_time', 'remote', now() + interval '30 days', 'https://importada.novedades.pgtap.test/1', 'manual'
from public.company_members where user_id = :'importada';
update public.companies set status = 'suspended' where id = (select company_id from public.company_members where user_id = :'suspendida');
update public.profiles set suspended_at = now() where id = :'miembro';

-- El envío: la misma consulta que la migración 20261218120000_aviso_horario_a_empresas (el ejecutor de estos tests
-- corre en otro contenedor y no ve la carpeta de migraciones, así que se repite acá; es un envío de una sola vez).
create function pg_temp.enviar() returns void language sql as $$
select public.notify(m.user_id, 'feature_announcement', '{"feature": "job_schedule"}'::jsonb, 'feature_announcement:job_schedule')
from public.company_members m
join public.companies c on c.id = m.company_id
join public.profiles p on p.id = m.user_id
where c.status = 'active'
  and not c.is_official
  and p.suspended_at is null
  and exists (select 1 from public.jobs j where j.company_id = c.id and j.source = 'native' and j.deleted_at is null)
  and not exists (
    select 1 from public.notifications n
    where n.user_id = m.user_id and n.kind = 'feature_announcement' and n.data ->> 'feature' = 'job_schedule'
  );
$$;
select pg_temp.enviar();

create function pg_temp.avisos(p_user uuid) returns bigint language sql as $$
  select count(*) from public.notifications where user_id = p_user and kind = 'feature_announcement' and data ->> 'feature' = 'job_schedule';
$$;
select is(pg_temp.avisos(:'activa'), 1::bigint, 'la empresa activa con una oferta propia recibe el aviso');
select is(pg_temp.avisos(:'eliminada'), 0::bigint, 'no la que solo tiene ofertas eliminadas');
select is(pg_temp.avisos(:'importada'), 0::bigint, 'ni la que solo tiene una importada');
select is(pg_temp.avisos(:'suspendida'), 0::bigint, 'ni una empresa suspendida');
select is(pg_temp.avisos(:'miembro'), 0::bigint, 'ni una persona con la cuenta suspendida');
select is(pg_temp.avisos(:'sinofertas') + pg_temp.avisos(:'admin'), 0::bigint, 'ni una sin ofertas ni el equipo de la empresa oficial');

-- Repetirlo no duplica el aviso a quien ya lo recibió.
select pg_temp.enviar();
select is((select max(count) from public.notifications where user_id = :'activa' and kind = 'feature_announcement'), 1, 'correrlo de nuevo no suma otro aviso');
select is(pg_temp.avisos(:'activa'), 1::bigint, 'sigue siendo uno solo');

select * from finish();
rollback;
