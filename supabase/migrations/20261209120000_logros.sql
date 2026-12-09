-- Logros (tanda 15): lo que la persona hizo y consiguió, aunque no haya sido en un trabajo
-- (un proyecto personal, la facultad, un voluntariado, una hackatón…). Hasta 10. Se ven donde se ve
-- el resto del perfil (mismas reglas de visibilidad) y en el CV Harvard.

create type public.achievement_context as enum (
  'personal_project', 'school', 'freelance', 'volunteering', 'work', 'hackathon', 'other'
);

create table public.candidate_achievements (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references public.candidates (user_id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  context public.achievement_context not null,
  -- Qué hizo (con formato, como las otras descripciones del perfil).
  description text not null check (char_length(description) between 1 and 1500),
  -- El resultado, si lo hubo ("redujimos el tiempo de carga a la mitad").
  result text not null default '' check (char_length(result) <= 200),
  achieved_on date,
  url text check (url ~ '^https://'),
  created_at timestamptz not null default now()
);

create trigger candidate_achievements_limit before insert on public.candidate_achievements
  for each row execute function public.enforce_row_limit('10');
create index on public.candidate_achievements (candidate_id);

-- Las mismas reglas que los otros bloques del perfil: lo ve quien puede ver el perfil, lo edita su dueño.
alter table public.candidate_achievements enable row level security;
revoke all on public.candidate_achievements from anon, authenticated;
grant select on public.candidate_achievements to anon, authenticated;
grant insert, delete on public.candidate_achievements to authenticated;
-- El dueño no puede pasar un logro a otra persona.
grant update (title, context, description, result, achieved_on, url) on public.candidate_achievements to authenticated;
grant all on public.candidate_achievements to service_role;

create policy "candidate_achievements: según la visibilidad del perfil" on public.candidate_achievements
  for select to anon, authenticated using ((select public.can_view_candidate(candidate_id)));
create policy "candidate_achievements: el dueño agrega" on public.candidate_achievements
  for insert to authenticated
  with check (candidate_id = (select auth.uid()) and (select public.auth_role()) = 'candidate');
create policy "candidate_achievements: el dueño edita" on public.candidate_achievements
  for update to authenticated
  using (candidate_id = (select auth.uid()) and (select public.auth_role()) = 'candidate')
  with check (candidate_id = (select auth.uid()));
create policy "candidate_achievements: el dueño borra" on public.candidate_achievements
  for delete to authenticated
  using (candidate_id = (select auth.uid()) and (select public.auth_role()) = 'candidate');
