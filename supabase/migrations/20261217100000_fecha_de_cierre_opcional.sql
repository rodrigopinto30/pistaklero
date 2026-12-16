-- La fecha de cierre de una oferta pasa a ser opcional y sin tope (antes: como mucho 90 días).
-- "Sin fecha" se guarda como 'infinity': todo lo que ya compara valid_through > now() (búsqueda, tarjetas,
-- postulaciones, topes de ofertas activas) la cuenta como abierta sin cambiar ninguna función.
alter table public.jobs drop constraint jobs_valid_through;
alter table public.jobs alter column valid_through set default 'infinity';

-- Rango razonable: ni '-infinity' ni años que la aplicación no puede mostrar.
alter table public.jobs add constraint jobs_valid_through_range
  check (valid_through = 'infinity' or (valid_through > '2000-01-01' and valid_through < '2200-01-01'));

-- Sin el tope de 90 días, revivir ofertas vencidas salteaba para siempre el límite de 20 activas.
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

  -- El tope de las empresas sin verificar se mira cuando la oferta pasa a estar activa: al publicarla,
  -- o al darle una fecha futura (o quitársela) a una publicada que había vencido.
  if new.status = 'published' and new.valid_through > now() and new.source = 'native'
     and (tg_op = 'INSERT' or old.status <> 'published' or old.valid_through <= now())
     and (select verified_at from public.companies where id = new.company_id) is null
     and (select count(*) from public.jobs
          where company_id = new.company_id and source = 'native' and status = 'published'
            and valid_through > now() and id <> new.id) >= 20 then
    raise exception 'unverified_limit' using errcode = 'P0001';
  end if;

  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then
    if new.valid_through <= now() then
      raise exception 'expired' using errcode = 'P0001';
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
