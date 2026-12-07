-- Área de trabajo (tanda 13): qué hace la persona (hasta 3) y qué pide cada oferta. Es lo que tiene que
-- coincidir para, más adelante, avisarle a cada persona de las ofertas nuevas de su área. (La industria
-- de la empresa, que ya existía, dice a qué se dedica la empresa: no es lo mismo.)
-- - Las cuentas nuevas eligen el área en la bienvenida; las ofertas nuevas, al crearlas.
-- - A quienes ya estaban sin área (o empresas sin industria) les llega un aviso para completarla.
-- Las claves son las de src/lib/areas.ts.

alter table public.candidates
  add column areas text[] not null default '{}' check (
    cardinality(areas) <= 3
    and areas <@ array['technology', 'data', 'design', 'product', 'telecom', 'marketing', 'sales', 'admin_finance', 'hr',
                        'legal', 'logistics', 'engineering', 'health', 'education', 'other']
  );
grant update (areas) on public.candidates to authenticated;

alter table public.jobs
  add column area text check (
    area in ('technology', 'data', 'design', 'product', 'telecom', 'marketing', 'sales', 'admin_finance', 'hr',
             'legal', 'logistics', 'engineering', 'health', 'education', 'other')
  );
grant insert (area), update (area) on public.jobs to authenticated;

-- La bienvenida de la candidata ahora también guarda sus áreas (opcional para la base: la app las pide).
drop function public.onboard_candidate(text, text, text, text, public.app_locale);

create function public.onboard_candidate(
  p_first_name text,
  p_middle_name text,
  p_last_name text,
  p_headline text,
  p_locale public.app_locale,
  p_areas text[] default '{}'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'already_onboarded' using errcode = 'P0001';
  end if;

  perform public.save_my_name(p_first_name, p_middle_name, p_last_name);

  insert into public.profiles (id, role, locale) values (v_uid, 'candidate', p_locale);
  begin
    insert into public.candidates (user_id, slug, headline, areas)
    values (
      v_uid,
      public.random_slug(trim(p_first_name) || ' ' || trim(p_last_name)),
      trim(coalesce(p_headline, '')),
      public.distinct_options(coalesce(p_areas, '{}'))
    );
  exception when check_violation then
    raise exception 'invalid_areas' using errcode = 'P0001';
  end;
end;
$$;

revoke execute on function public.onboard_candidate(text, text, text, text, public.app_locale, text[]) from public, anon;
grant execute on function public.onboard_candidate(text, text, text, text, public.app_locale, text[]) to authenticated;

-- Quienes ya estaban: un aviso para completar el perfil.
select public.notify(c.user_id, 'complete_profile', '{"field": "areas"}'::jsonb, 'complete_profile:areas')
from public.candidates c
join public.profiles p on p.id = c.user_id
where c.setup_completed_at is not null and cardinality(c.areas) = 0 and p.suspended_at is null;

select public.notify(m.user_id, 'complete_profile', '{"field": "industry"}'::jsonb, 'complete_profile:industry')
from public.company_members m
join public.companies c on c.id = m.company_id
join public.profiles p on p.id = m.user_id
where c.status = 'active' and c.setup_completed_at is not null and coalesce(trim(c.industry), '') = '' and p.suspended_at is null;
