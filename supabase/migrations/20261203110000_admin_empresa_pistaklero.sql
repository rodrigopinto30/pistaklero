-- Los admins son el equipo de una empresa oficial, "Pistaklero": además de moderar, publican ofertas,
-- gestionan postulantes, exploran Talento y escriben mensajes como cualquier empresa. No se postulan
-- (eso sigue siendo solo de candidatas y candidatos).
--
-- - Hay una sola empresa oficial (companies.is_official), verificada, con el dominio pistaklero.com.
-- - Cada admin es dueño (owner) de esa empresa; al nombrar uno nuevo, entra solo.
-- - El equipo de la empresa oficial se arma con "Nombrar admin": no se invita ni se saca gente desde
--   "Equipo", y la moderación no la puede suspender.

-- 1. La empresa oficial.
alter table public.companies add column is_official boolean not null default false;
create unique index companies_one_official on public.companies (is_official) where is_official;

insert into public.companies (slug, name, domain, website_url, description, status, verified_at, setup_completed_at)
values (
  'pistaklero',
  'Pistaklero',
  'pistaklero.com',
  'https://pistaklero.com',
  'El equipo de Pistaklero: ofertas propias, novedades del sitio y consejos para encontrar trabajo.',
  'active',
  now(),
  now()
)
on conflict do nothing;

-- Si ya existía una empresa con ese slug o ese dominio, esa pasa a ser la oficial.
update public.companies
set is_official = true,
    status = 'active',
    verified_at = coalesce(verified_at, now()),
    setup_completed_at = coalesce(setup_completed_at, now())
where id = (
  select id from public.companies
  where slug = 'pistaklero' or domain = 'pistaklero.com'
  order by (slug = 'pistaklero') desc
  limit 1
);

create function public.official_company_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.companies where is_official;
$$;

revoke execute on function public.official_company_id() from public, anon, authenticated;
grant execute on function public.official_company_id() to authenticated, service_role;

-- 2. Los admins que ya hay entran al equipo (todos como dueños: son pares).
insert into public.company_members (company_id, user_id, member_role)
select public.official_company_id(), p.id, 'owner'
from public.profiles p
where p.role = 'admin'
  and not exists (select 1 from public.company_members m where m.user_id = p.id);

-- 3. La empresa del usuario actual: también la del admin (la oficial).
create or replace function public.my_company_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.company_id
  from public.company_members m
  where m.user_id = (select auth.uid())
    and public.auth_role() in ('recruiter', 'admin');
$$;

-- 4. Nombrar admin: además, entra al equipo de la empresa oficial.
create or replace function public.make_admin(p_email text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_email text;
  v_role public.user_role;
  v_activity text[];
begin
  select u.id, u.email into v_user_id, v_email from auth.users u where lower(u.email) = lower(trim(p_email));
  if v_user_id is null then
    raise exception 'user_not_found' using errcode = 'P0001';
  end if;
  select p.role into v_role from public.profiles p where p.id = v_user_id;
  if v_role = 'admin' then
    raise exception 'already_admin' using errcode = 'P0001';
  end if;

  if v_role is null then
    insert into public.profiles (id, role) values (v_user_id, 'admin');
  else
    v_activity := public.account_activity(v_user_id);
    if cardinality(v_activity) > 0 then
      raise exception 'has_activity' using errcode = 'P0001', detail = array_to_string(v_activity, ',');
    end if;
    -- Lo que dejó la bienvenida: la empresa recién creada (sin ofertas ni equipo) o el perfil de candidata.
    delete from public.companies c using public.company_members m
    where m.company_id = c.id and m.user_id = v_user_id and not c.is_official;
    delete from public.company_members where user_id = v_user_id;
    delete from public.candidates where user_id = v_user_id;
    update public.profiles set role = 'admin' where id = v_user_id;
  end if;

  insert into public.company_members (company_id, user_id, member_role)
  values (public.official_company_id(), v_user_id, 'owner');

  perform public.write_audit_log('admin.granted', 'user', v_user_id::text,
    jsonb_build_object('email', v_email, 'previous_role', v_role));
  return v_user_id;
end;
$$;

revoke execute on function public.make_admin(text) from public, anon, authenticated;
grant execute on function public.make_admin(text) to service_role;

-- 5. El equipo de la empresa oficial no se toca desde "Equipo".
create or replace function public.create_invitation(p_email text, p_token_hash text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company_id uuid := public.my_company_id();
  v_email text := lower(trim(p_email));
  v_id uuid;
begin
  if v_company_id is null or not public.is_company_owner() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if v_company_id = public.official_company_id() then
    raise exception 'official_company' using errcode = 'P0001';
  end if;
  if p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_token' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.company_members m join auth.users u on u.id = m.user_id
    where m.company_id = v_company_id and lower(u.email) = v_email
  ) then
    raise exception 'already_member' using errcode = 'P0001';
  end if;
  if (select count(*) from public.company_invitations where company_id = v_company_id and accepted_at is null) >= 20 then
    raise exception 'limit_reached' using errcode = 'P0001';
  end if;

  delete from public.company_invitations where company_id = v_company_id and email = v_email and accepted_at is null;
  insert into public.company_invitations (company_id, email, token_hash, invited_by)
  values (v_company_id, v_email, p_token_hash, (select auth.uid()))
  returning id into v_id;

  perform public.write_audit_log('team.invited', 'company', v_company_id::text, jsonb_build_object('email', v_email));
  return v_id;
end;
$$;

create or replace function public.update_member(p_user_id uuid, p_action text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company_id uuid := public.my_company_id();
begin
  if v_company_id is null or not public.is_company_owner() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if v_company_id = public.official_company_id() then
    raise exception 'official_company' using errcode = 'P0001';
  end if;
  if p_user_id = (select auth.uid()) then
    raise exception 'cannot_change_self' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.company_members where company_id = v_company_id and user_id = p_user_id) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;

  if p_action = 'remove' then
    delete from public.company_members where company_id = v_company_id and user_id = p_user_id;
  elsif p_action = 'make_owner' then
    update public.company_members set member_role = 'owner' where company_id = v_company_id and user_id = p_user_id;
  else
    raise exception 'invalid_action' using errcode = 'P0001';
  end if;

  perform public.write_audit_log('team.' || p_action, 'company', v_company_id::text, jsonb_build_object('user_id', p_user_id));
end;
$$;

-- 6. La moderación no suspende la empresa oficial.
create or replace function public.admin_set_company_status(p_company_id uuid, p_status public.company_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if p_company_id = public.official_company_id() then
    raise exception 'official_company' using errcode = 'P0001';
  end if;
  update public.companies set status = p_status where id = p_company_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  perform public.write_audit_log('company.' || p_status, 'company', p_company_id::text, '{}'::jsonb);
end;
$$;
