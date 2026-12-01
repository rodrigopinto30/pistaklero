-- Nombrar admin a una cuenta que ya completó el registro (como candidata o como empresa).
--
-- Antes solo podía serlo una cuenta que no había elegido rol en la bienvenida, y había que dejarla a
-- medias. Ahora quien va a administrar se registra entero y después se lo nombra (con el comando o
-- desde el panel): lo que dejó la bienvenida (el perfil de candidata, o la empresa recién creada) se
-- borra y la cuenta queda como admin, con su nombre y su foto.
--
-- Solo si la cuenta todavía no tiene actividad: postulaciones, publicaciones, mensajes, ofertas o
-- equipo son de otras personas o se perderían. Para esas, una cuenta aparte.

/** Lo que una cuenta ya hizo y no se puede descartar al volverla admin (vacío = nada). */
create function public.account_activity(p_user_id uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select array_remove(array[
    case when exists (select 1 from public.applications where candidate_id = p_user_id)
           or exists (select 1 from public.external_applications where candidate_id = p_user_id) then 'applications' end,
    case when exists (select 1 from public.posts where author_id = p_user_id) then 'posts' end,
    case when exists (select 1 from public.conversation_members where user_id = p_user_id) then 'messages' end,
    case when exists (select 1 from public.company_members m join public.jobs j on j.company_id = m.company_id where m.user_id = p_user_id) then 'jobs' end,
    case when exists (select 1 from public.company_members m join public.company_members o on o.company_id = m.company_id and o.user_id <> m.user_id
                      where m.user_id = p_user_id) then 'team' end
  ], null);
$$;

/**
 * Vuelve admin a la cuenta con ese email. La usan el comando `pnpm admin:grant` (con la clave
 * secreta) y "Nombrar admin" del panel (admin_grant_admin). Nadie más la puede llamar.
 */
create function public.make_admin(p_email text)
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
    delete from public.companies c using public.company_members m where m.company_id = c.id and m.user_id = v_user_id;
    delete from public.company_members where user_id = v_user_id;
    delete from public.candidates where user_id = v_user_id;
    update public.profiles set role = 'admin' where id = v_user_id;
  end if;

  perform public.write_audit_log('admin.granted', 'user', v_user_id::text,
    jsonb_build_object('email', v_email, 'previous_role', v_role));
  return v_user_id;
end;
$$;

-- "Nombrar admin" del panel: lo mismo, verificando que quien lo pide sea admin.
create or replace function public.admin_grant_admin(p_email text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  return public.make_admin(p_email);
end;
$$;

revoke execute on function public.account_activity(uuid) from public, anon, authenticated;
revoke execute on function public.make_admin(text) from public, anon, authenticated;
grant execute on function public.make_admin(text) to service_role;
