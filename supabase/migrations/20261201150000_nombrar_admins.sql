-- Nombrar admins desde el panel (además de `pnpm admin:grant`, que sirve para el primero).
--
-- El rol es exclusivo e inmutable: solo una cuenta nueva (que ingresó pero no eligió rol en la
-- bienvenida) puede ser admin. Así nadie pasa a administrar con su cuenta de candidata o de empresa.
-- A un admin no se le quita el rol: se lo suspende (y se lo reactiva) como a cualquier cuenta.

/** Los admins, con su email y si están suspendidos. */
create function public.admin_list_admins()
returns table (id uuid, email text, created_at timestamptz, suspended_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  return query
    select p.id, u.email::text, p.created_at, p.suspended_at
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.role = 'admin'
    order by p.created_at;
end;
$$;

/** Hace admin a la cuenta nueva con ese email. */
create function public.admin_grant_admin(p_email text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_role public.user_role;
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  select u.id into v_user_id from auth.users u where lower(u.email) = lower(trim(p_email));
  if v_user_id is null then
    raise exception 'user_not_found' using errcode = 'P0001';
  end if;
  select p.role into v_role from public.profiles p where p.id = v_user_id;
  if v_role = 'admin' then
    raise exception 'already_admin' using errcode = 'P0001';
  elsif v_role is not null then
    raise exception 'already_onboarded' using errcode = 'P0001';
  end if;

  insert into public.profiles (id, role) values (v_user_id, 'admin');
  perform public.write_audit_log('admin.granted', 'user', v_user_id::text, jsonb_build_object('email', lower(trim(p_email))));
  return v_user_id;
end;
$$;

revoke execute on function public.admin_list_admins() from public, anon;
revoke execute on function public.admin_grant_admin(text) from public, anon;
grant execute on function public.admin_list_admins() to authenticated;
grant execute on function public.admin_grant_admin(text) to authenticated;
