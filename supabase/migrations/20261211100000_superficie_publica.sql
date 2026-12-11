-- Revisión de ataques de afuera (2026-12-11).
--
-- 1) Clics en "Ver la publicación original": cualquiera con la clave pública podía llamar
--    record_external_click en un bucle e insertar una fila por llamada (llenar la base, inflar las
--    estadísticas). Ahora lo registra solo el servidor (register_external_click), con un visitante
--    anónimo (HMAC con clave secreta de la cuenta o la IP), una vez por oferta, visitante y día, y con
--    tope por oferta y por día en todo el sitio. La clave del visitante se borra al día siguiente, como
--    las de las vistas.
-- 2) Seis funciones que solo tienen sentido con cuenta quedaban ejecutables por visitantes (venían de
--    los permisos por defecto). Y las funciones nuevas ya no nacen ejecutables por visitantes: cada
--    migración tiene que dar `grant execute … to anon` a propósito.

-- 1) Clics deduplicados ---------------------------------------------------------------------------
alter table public.external_apply_clicks
  add column visitor text check (visitor is null or visitor ~ '^[0-9a-f]{64}$'),
  add column clicked_on date not null default current_date;

-- Los clics que ya había: su fecha real (no la de esta migración).
update public.external_apply_clicks set clicked_on = (created_at at time zone 'utc')::date;

create unique index external_apply_clicks_once_a_day
  on public.external_apply_clicks (job_id, visitor, clicked_on) where visitor is not null;
create index external_apply_clicks_job_day on public.external_apply_clicks (job_id, clicked_on);
create index external_apply_clicks_day on public.external_apply_clicks (clicked_on);

-- La que usa el servidor (service_role): registra el clic y devuelve adónde ir.
create function public.register_external_click(p_job_id uuid, p_visitor text default null, p_user_id uuid default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.jobs%rowtype;
begin
  select * into v_job from public.jobs where id = p_job_id;
  if not found or not public.is_job_public(v_job) or coalesce(v_job.external_url, '') !~ '^https://' then
    return null;
  end if;
  -- El destino se devuelve siempre. El clic se cuenta una vez por visitante y día (sin visitante
  -- conocido, como en local sin IP, se cuenta igual), hasta 2000 por oferta y 20 000 en todo el sitio
  -- por día: más que eso no es gente, es alguien rotando direcciones (y así la tabla no crece sin
  -- límite). Cualquier otro valor (p. ej. 'bot') no cuenta.
  if (p_visitor is null or p_visitor ~ '^[0-9a-f]{64}$')
     and (select count(*) from public.external_apply_clicks where job_id = p_job_id and clicked_on = current_date) < 2000
     and (select count(*) from public.external_apply_clicks where clicked_on = current_date) < 20000 then
    insert into public.external_apply_clicks (job_id, user_id, visitor)
    values (p_job_id, p_user_id, p_visitor)
    on conflict (job_id, visitor, clicked_on) where visitor is not null do nothing;
  end if;
  return v_job.external_url;
end;
$$;

revoke all on function public.register_external_click(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.register_external_click(uuid, text, uuid) to service_role;

-- La limpieza diaria (cron) también borra la clave del visitante de los clics de días anteriores: el
-- clic queda contado, pero ya no se puede asociar a una cuenta o una IP.
create or replace function public.purge_job_view_keys()
returns integer
language sql
security definer
set search_path = ''
as $$
  with deleted as (
    delete from public.job_view_keys where day < (now() at time zone 'utc')::date - 1 returning 1
  ), forgotten as (
    update public.external_apply_clicks set visitor = null where visitor is not null and clicked_on < current_date returning 1
  )
  select (select count(*)::int from deleted) + (select count(*)::int from forgotten);
$$;

-- La vieja la usa el código que hoy está en producción hasta el próximo deploy (por eso la nueva tiene
-- otro nombre: con el mismo, la llamada vieja quedaría ambigua): sigue devolviendo el destino (dato
-- público), pero ya no escribe nada. Se borra en la próxima migración.
create or replace function public.record_external_click(p_job_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_job public.jobs%rowtype;
begin
  select * into v_job from public.jobs where id = p_job_id;
  if not found or not public.is_job_public(v_job) or coalesce(v_job.external_url, '') !~ '^https://' then
    return null;
  end if;
  return v_job.external_url;
end;
$$;

-- 2) Funciones de cuenta, sin visitantes -----------------------------------------------------------
revoke execute on function public.is_company_owner() from public, anon;
revoke execute on function public.can_edit_job(uuid) from public, anon;
revoke execute on function public.can_view_application(uuid) from public, anon;
revoke execute on function public.my_survey_status() from public, anon;
revoke execute on function public.saved_job_cards() from public, anon;
revoke execute on function public.unread_notifications_count() from public, anon;
grant execute on function public.is_company_owner() to authenticated, service_role;
grant execute on function public.can_edit_job(uuid) to authenticated, service_role;
grant execute on function public.can_view_application(uuid) to authenticated, service_role;
grant execute on function public.my_survey_status() to authenticated, service_role;
grant execute on function public.saved_job_cards() to authenticated, service_role;
grant execute on function public.unread_notifications_count() to authenticated, service_role;

-- Las funciones nuevas: ni PUBLIC ni anon por defecto (las cuentas y el servidor siguen recibiéndolo).
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke execute on functions from anon;
