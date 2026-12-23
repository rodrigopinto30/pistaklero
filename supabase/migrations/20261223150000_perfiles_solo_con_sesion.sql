-- Los perfiles de las personas dejan de poder leerse sin cuenta, tampoco por la API de Supabase.
--
-- La página del perfil (/p/<slug>) ya pide sesión, pero la base seguía entregando los perfiles públicos completos
-- (nombre, bio, ciudad, enlaces, historial laboral, estudios, logros) a cualquiera que usara la clave pública de
-- Supabase: `anon` tenía `select` sobre `candidates`, las tablas `candidate_*` y `people`. Los textos de privacidad
-- dicen que quien no tiene cuenta solo ve una muestra de tarjetas: con esto no se lee ningún perfil completo.
--
-- Lo que un visitante sigue viendo, sin cambios, sale de funciones `security definer` que no dependen de este
-- permiso y que muestran solo lo de una tarjeta (nombre, foto, titular, ciudad, puesto actual y algunas habilidades;
-- sin bio, historial, estudios, enlaces ni logros): `talent_cards` (la muestra de Talento: hasta 8 perfiles públicos
-- por pedido y sin total), `post_cards` (el autor de cada publicación) y `job_poster` (quién publicó una oferta).
-- Con sesión no cambia nada: las políticas siguen igual, solo que ahora son para `authenticated`.

-- 1) Sin lectura directa para visitantes.
revoke select on
  public.candidates,
  public.candidate_skills,
  public.candidate_experiences,
  public.candidate_education,
  public.candidate_certifications,
  public.candidate_projects,
  public.candidate_achievements,
  public.people
from anon;

-- 2) Las políticas, solo para cuentas: aunque alguien vuelva a dar el permiso por error, un visitante no ve filas.
--    (En `candidates` se saca la rama "sin sesión y público", que ya no tiene a quién aplicar.)
alter policy "candidates: según la visibilidad del perfil" on public.candidates to authenticated
  using (
    user_id = (select auth.uid())
    or (select public.can_view_candidate(user_id))
  );

do $$
declare
  v_policy record;
begin
  for v_policy in
    select tablename, policyname from pg_policies
    where schemaname = 'public'
      and roles && array['anon', 'public']::name[]
      and (tablename in ('candidates', 'people') or tablename like 'candidate\_%')
  loop
    execute format('alter policy %I on public.%I to authenticated', v_policy.policyname, v_policy.tablename);
  end loop;

  -- Que no quede ninguna política de estas tablas abierta a visitantes.
  if exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and roles && array['anon', 'public']::name[]
      and (tablename in ('candidates', 'people') or tablename like 'candidate\_%')
  ) then
    raise exception 'quedaron políticas de perfiles abiertas a visitantes';
  end if;
end;
$$;

-- 3) Las funciones del perfil las usa solo quien ingresó: la página pide sesión antes de llamarlas.
revoke execute on function public.can_view_candidate(uuid) from anon;
revoke execute on function public.visible_candidate_id(text) from anon;
revoke execute on function public.register_profile_view(text) from anon;
