-- "Crear desde una imagen o un texto": cada lectura usa la API de Claude (cuesta). Topes por día:
-- 10 por empresa (las comparte todo el equipo) y 200 en todo el sitio, aparte de los de los CV.
create table public.job_imports (
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index job_imports_company_created on public.job_imports (company_id, created_at);
create index job_imports_created on public.job_imports (created_at);
alter table public.job_imports enable row level security;
revoke all on public.job_imports from anon, authenticated;
grant all on public.job_imports to service_role;

-- Reserva una lectura para la empresa de quien llama. Devuelve 'ok', 'company_limit' (la empresa ya
-- usó sus 10 del día) o 'site_limit' (el sitio llegó al tope del día).
create function public.take_job_import_slot()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_company uuid := public.my_company_id();
begin
  if v_company is null then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  -- Un pedido por vez en todo el sitio (son pocos y rápidos): dos a la par no saltean los topes.
  perform pg_advisory_xact_lock(hashtextextended('take_job_import_slot', 0));
  delete from public.job_imports where created_at < now() - interval '1 day';
  if (select count(*) from public.job_imports where company_id = v_company) >= 10 then
    return 'company_limit';
  end if;
  if (select count(*) from public.job_imports) >= 200 then
    return 'site_limit';
  end if;
  insert into public.job_imports (company_id, user_id) values (v_company, (select auth.uid()));
  return 'ok';
end;
$$;

revoke all on function public.take_job_import_slot() from public, anon;
grant execute on function public.take_job_import_slot() to authenticated;
