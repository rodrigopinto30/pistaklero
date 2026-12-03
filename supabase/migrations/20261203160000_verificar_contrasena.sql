-- Eliminar la cuenta pide la contraseña actual. Se compara con el hash de Supabase Auth (bcrypt) sin
-- abrir una sesión nueva. Solo la llama el servidor (service_role), después de mirar el límite de
-- intentos: desde el navegador no se puede usar para adivinar contraseñas.
create function public.check_user_password(p_user_id uuid, p_password text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_hash text;
begin
  select encrypted_password into v_hash from auth.users where id = p_user_id;
  if v_hash is null or v_hash = '' then
    return 'none'; -- la cuenta no tiene contraseña (por ejemplo, entra con Google)
  end if;
  return case when extensions.crypt(p_password, v_hash) = v_hash then 'ok' else 'wrong' end;
end;
$$;

revoke all on function public.check_user_password(uuid, text) from public, anon, authenticated;
grant execute on function public.check_user_password(uuid, text) to service_role;
