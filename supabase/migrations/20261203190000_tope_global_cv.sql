-- "Completar con mi CV": además de 5 lecturas por persona, un tope para todo el sitio (200 por día).
-- Así, aunque alguien cree muchas cuentas, el gasto en la API de Claude no se dispara.
create index cv_imports_created on public.cv_imports (created_at);

drop function public.take_cv_import_slot();

-- Reserva una lectura para quien llama. Devuelve 'ok', 'user_limit' (ya usó sus 5 del día)
-- o 'site_limit' (el sitio llegó al tope del día).
create function public.take_cv_import_slot()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  -- Un pedido por vez en todo el sitio (son pocos y rápidos): dos a la par no saltean los topes.
  perform pg_advisory_xact_lock(hashtextextended('take_cv_import_slot', 0));
  delete from public.cv_imports where created_at < now() - interval '1 day';
  if (select count(*) from public.cv_imports where user_id = v_user) >= 5 then
    return 'user_limit';
  end if;
  if (select count(*) from public.cv_imports) >= 200 then
    return 'site_limit';
  end if;
  insert into public.cv_imports (user_id) values (v_user);
  return 'ok';
end;
$$;

revoke all on function public.take_cv_import_slot() from public, anon;
grant execute on function public.take_cv_import_slot() to authenticated;
