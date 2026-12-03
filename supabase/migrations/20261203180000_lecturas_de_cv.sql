-- "Completar con mi CV": cada lectura usa la API de Claude (cuesta). Se limita a 5 por persona por día.
create table public.cv_imports (
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index cv_imports_user_created on public.cv_imports (user_id, created_at);
alter table public.cv_imports enable row level security;
revoke all on public.cv_imports from anon, authenticated;
grant all on public.cv_imports to service_role;

-- Reserva una lectura para quien llama, si le quedan en las últimas 24 horas. Devuelve si pudo.
create function public.take_cv_import_slot()
returns boolean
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
  -- Un pedido por vez para la misma persona: dos lecturas a la par no saltean el límite.
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 0));
  delete from public.cv_imports where user_id = v_user and created_at < now() - interval '1 day';
  if (select count(*) from public.cv_imports where user_id = v_user) >= 5 then
    return false;
  end if;
  insert into public.cv_imports (user_id) values (v_user);
  return true;
end;
$$;

revoke all on function public.take_cv_import_slot() from public, anon;
grant execute on function public.take_cv_import_slot() to authenticated;
