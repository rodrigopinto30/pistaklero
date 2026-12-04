-- Una empresa sin verificar (su email no es del dominio de su web) puede tener hasta 20 ofertas
-- activas (antes, 2): alcanza para publicar en serio y sigue frenando a una cuenta falsa que
-- quiera llenar el sitio. Las verificadas siguen sin tope.
create or replace function public.jobs_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_system boolean := coalesce(current_setting('pistaklero.system', true), '') = 'on';
begin
  if tg_op = 'INSERT' then
    new.slug := public.random_slug(new.title);
    new.created_by := coalesce(new.created_by, (select auth.uid()));
  end if;

  -- Ocultar (moderación) es solo del admin o del sistema, y una oferta oculta solo la liberan ellos.
  if (new.status = 'hidden' or (tg_op = 'UPDATE' and old.status = 'hidden'))
     and new.status is distinct from (case when tg_op = 'UPDATE' then old.status end)
     and not public.is_admin()
     and not v_system
     and (select auth.uid()) is not null then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then
    if new.valid_through <= now() then
      raise exception 'expired' using errcode = 'P0001';
    end if;
    if new.source = 'native'
       and (select verified_at from public.companies where id = new.company_id) is null
       and (select count(*) from public.jobs
            where company_id = new.company_id and source = 'native' and status = 'published'
              and valid_through > now() and id <> new.id) >= 20 then
      raise exception 'unverified_limit' using errcode = 'P0001';
    end if;
    new.published_at := coalesce(new.published_at, now());
    new.closed_at := null;
  end if;

  if new.status = 'closed' and (tg_op = 'INSERT' or old.status <> 'closed') then
    new.closed_at := now();
  end if;

  return new;
end;
$$;
