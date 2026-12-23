-- Talento para todos: la pestaña deja de ser solo de las empresas.
--
-- - Cualquier cuenta con sesión puede explorar Talento, pero quien no es empresa (ni admin) ve solo los perfiles
--   públicos. Las empresas siguen viendo los públicos y los «solo empresas»; los ocultos y los de quien bloqueó
--   a la empresa, nunca. Esa regla ya estaba en el filtro de la consulta: lo único que cambia es que se saca la
--   puerta que exigía ser empresa.
-- - Un visitante recibe solo una muestra: como máximo 8 filas, sin desplazamiento (p_offset se ignora) y sin el
--   total (total_count queda tapado en 9 = «hay más de 8»). «Visitante» es quien no tiene sesión, no terminó la
--   bienvenida o está suspendido (auth_role() nulo): se le concede EXECUTE a anon, pero esos casos no reciben la lista
--   completa. Ojo: esto limita lo que devuelve ESTA función; no impide leer directo las tablas de perfiles públicos
--   con la clave anónima (eso ya se podía, igual que /p/[slug] y el mapa del sitio), así que el recorte es de
--   presentación y no un freno contra quien quiera copiar todo.
-- - Quien no es empresa recibe `saved = false` (no tiene empresa a la que guardar).
--
-- Misma firma y mismo resultado que antes: se reemplaza solo el cuerpo. Los perfiles que ya existen no cambian
-- de visibilidad (la columna sigue con «solo empresas» por defecto; el alta nueva elige «público» desde la app).

create or replace function public.talent_cards(
  p_query text default null,
  p_skill text default null,
  p_country text default null,
  p_availability public.availability default null,
  p_limit int default 24,
  p_offset int default 0
)
returns table (
  user_id uuid, slug text, full_name text, avatar_path text, headline text, city text, country text,
  availability public.availability, skills jsonb, total_count bigint, saved boolean,
  cover_path text, current_title text, current_company text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_guest boolean := public.auth_role() is null;
begin
  return query
  with q as (select public.like_needle(p_query) as needle)
  select c.user_id, c.slug::text, pe.full_name, pe.avatar_path, c.headline, c.city, c.country, c.availability,
         coalesce((
           select jsonb_agg(jsonb_build_object('slug', s.slug, 'es', s.name_es, 'en', s.name_en) order by cs.level desc, s.slug)
           from (select cs2.* from public.candidate_skills cs2 where cs2.candidate_id = c.user_id
                 order by cs2.level desc limit 4) cs
           join public.skills s on s.id = cs.skill_id
         ), '[]'::jsonb),
         case when v_guest then least(count(*) over (), 9) else count(*) over () end,
         exists (select 1 from public.saved_candidates sc where sc.company_id = public.my_company_id() and sc.candidate_id = c.user_id),
         c.cover_path,
         cur.title,
         cur.company_name
  from public.candidates c
  join public.people pe on pe.user_id = c.user_id
  join public.profiles pr on pr.id = c.user_id and pr.suspended_at is null
  cross join q
  -- Su puesto actual: la experiencia sin fecha de fin más reciente.
  left join lateral (
    select e.title, e.company_name from public.candidate_experiences e
    where e.candidate_id = c.user_id and e.end_date is null
    order by e.start_date desc limit 1
  ) cur on true
  -- La tarjeta (nombre, titular, ciudad, habilidades) se ve si el perfil es público; las empresas (y el admin)
  -- ven también los «solo empresas». El perfil completo, al abrirlo, sigue las reglas de can_view_candidate (y
  -- suma al límite diario de vistas de las empresas). Los bloqueos valen también acá.
  where c.visibility <> 'hidden'
    and (c.visibility = 'public' or public.my_company_id() is not null or public.is_admin())
    and not exists (
      select 1 from public.candidate_blocked_companies b
      where b.candidate_id = c.user_id and b.company_id = public.my_company_id())
    and (p_country is null or c.country = p_country)
    and (p_availability is null or c.availability = p_availability)
    and (p_skill is null or exists (
      select 1 from public.candidate_skills cs join public.skills s on s.id = cs.skill_id
      where cs.candidate_id = c.user_id and s.slug = p_skill))
    and (q.needle is null
         or lower(extensions.unaccent(pe.full_name)) like '%' || q.needle || '%'
         or lower(extensions.unaccent(c.headline)) like '%' || q.needle || '%'
         or exists (select 1 from public.candidate_skills cs join public.skills s on s.id = cs.skill_id
                    where cs.candidate_id = c.user_id
                      and (lower(extensions.unaccent(s.name_es)) like q.needle || '%' or lower(s.slug::text) like q.needle || '%')))
  -- Primero quienes buscan trabajo, después lo más reciente.
  order by (c.availability = 'not_looking'), c.updated_at desc, c.user_id
  limit least(greatest(p_limit, 1), case when v_guest then 8 else 60 end)
  offset case when v_guest then 0 else greatest(p_offset, 0) end;
end;
$$;

revoke execute on function public.talent_cards(text, text, text, public.availability, int, int) from public;
grant execute on function public.talent_cards(text, text, text, public.availability, int, int) to anon, authenticated;
