-- Portada para las personas que buscan trabajo (como la de las empresas): se ve en su perfil público
-- y en su tarjeta de Talento. La sube el servidor ya recodificada (WebP 1200×800) y la asigna con
-- set_my_cover. Sin políticas de escritura en storage.objects: ningún cliente puede subir.
-- La columna no tiene permiso de update directo (los permisos de candidates son por columna): solo
-- se cambia con la función, que exige una ruta dentro de la carpeta propia.

alter table public.candidates
  add column cover_path text check (cover_path ~ '^[0-9a-f-]{36}/[0-9a-f]{32}\.webp$');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('candidate-covers', 'candidate-covers', true, 1048576, array['image/webp']);

create function public.set_my_cover(p_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  -- Texto vacío = quitar la portada.
  v_path text := nullif(trim(p_path), '');
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.profiles where id = v_uid and suspended_at is not null) then
    raise exception 'suspended' using errcode = 'P0001';
  end if;
  -- Solo rutas dentro de la carpeta propia: "<user_id>/<32 hex>.webp".
  if v_path is not null and v_path !~ ('^' || v_uid::text || '/[0-9a-f]{32}\.webp$') then
    raise exception 'invalid_path' using errcode = 'P0001';
  end if;
  update public.candidates set cover_path = v_path where user_id = v_uid;
  if not found then
    raise exception 'not_candidate' using errcode = 'P0001';
  end if;
end;
$$;

revoke execute on function public.set_my_cover(text) from public, anon;
grant execute on function public.set_my_cover(text) to authenticated;
