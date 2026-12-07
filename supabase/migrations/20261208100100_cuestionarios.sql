-- Cuestionarios (tanda 13): qué esperan las personas que buscan trabajo de una empresa, y cómo suman
-- las empresas a quien está empezando. Sirven para que cada lado se informe con datos del otro.
-- - Las respuestas son privadas: cada uno ve solo las suyas (la empresa, las de su empresa). Afuera
--   solo salen totales anónimos (candidate_survey_stats / company_survey_stats), y recién cuando hay
--   una muestra mínima (20 personas / 5 empresas), para que no se pueda deducir quién respondió qué.
-- - Una respuesta por persona y una por empresa (la completa o la edita cualquiera del equipo).
-- - Se guardan solo con las funciones save_my_*_survey (validan y quitan repetidos).
-- - El aviso (survey_prompts): aparece al terminar el alta; "Más tarde" lo pospone 2 días, hasta 3
--   veces; cerrarlo lo apaga. Siempre se puede completar desde el perfil (o la página de la empresa).
-- - El de empresas está listo pero la app todavía no lo muestra (ni se avisa a las empresas).

-- ---------------------------------------------------------------------------
-- Respuestas

create table public.candidate_surveys (
  user_id uuid primary key references public.candidates (user_id) on delete cascade,
  -- Años de experiencia de un puesto Trainee y de uno Junior, como rango (5 = "5 o más").
  trainee_min smallint not null check (trainee_min between 0 and 5),
  trainee_max smallint not null check (trainee_max between 0 and 5),
  junior_min smallint not null check (junior_min between 0 and 5),
  junior_max smallint not null check (junior_max between 0 and 5),
  -- Lo que más pesa de una oferta (hasta 3).
  priorities text[] not null check (
    cardinality(priorities) between 1 and 3
    and priorities <@ array['salary', 'schedule', 'work_mode', 'daily_tasks', 'tech_stack', 'requirements', 'team', 'training', 'growth']
  ),
  -- Qué hace transparente a una oferta (varias).
  transparency text[] not null check (
    cardinality(transparency) between 1 and 7
    and transparency <@ array['salary_range', 'schedule', 'work_mode_location', 'daily_tasks', 'tech_stack', 'process_steps', 'company_name']
  ),
  -- Qué hace dudar o descartar una oferta (hasta 3).
  red_flags text[] not null check (
    cardinality(red_flags) between 1 and 3
    and red_flags <@ array['experience_mismatch', 'long_stack', 'no_salary', 'vague_phrases', 'no_work_mode', 'long_process']
  ),
  support text not null check (support in ('mentor', 'onboarding', 'pairing_reviews', 'paid_training', 'self_learning')),
  take_home text not null check (take_home in ('up_to_2h', 'half_day', 'one_day', 'longer_with_feedback', 'live_only')),
  response_time text not null check (response_time in ('lt_1w', 'w1_2', 'w2_4', 'gt_1m')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (trainee_min <= trainee_max),
  check (junior_min <= junior_max)
);

create trigger candidate_surveys_updated_at before update on public.candidate_surveys
  for each row execute function public.set_updated_at();

create table public.company_surveys (
  company_id uuid primary key references public.companies (id) on delete cascade,
  answered_by uuid references public.profiles (id) on delete set null,
  trainee_min smallint not null check (trainee_min between 0 and 5),
  trainee_max smallint not null check (trainee_max between 0 and 5),
  junior_min smallint not null check (junior_min between 0 and 5),
  junior_max smallint not null check (junior_max between 0 and 5),
  -- Lo que más pesa al evaluar a alguien que recién empieza (hasta 3).
  valued text[] not null check (
    cardinality(valued) between 1 and 3
    and valued <@ array['own_projects', 'degree', 'courses', 'prior_experience', 'internships', 'eagerness', 'english', 'our_stack']
  ),
  -- El acompañamiento de los primeros meses (varias; "nada formal" va sola).
  support text[] not null check (
    cardinality(support) between 1 and 6
    and support <@ array['mentor', 'onboarding', 'pairing', 'code_reviews', 'paid_training', 'course_budget', 'none']
    and (not 'none' = any (support) or cardinality(support) = 1)
  ),
  stages text[] not null check (
    cardinality(stages) between 1 and 5
    and stages <@ array['intro_interview', 'take_home', 'live_test', 'technical_interview', 'team_chat']
  ),
  time_to_offer text not null check (time_to_offer in ('lt_1w', 'w1_2', 'w2_4', 'gt_1m')),
  feedback text not null check (feedback in ('always_reason', 'notice_only', 'sometimes', 'none')),
  junior_to_ssr text not null check (junior_to_ssr in ('lt_1y', 'y1_2', 'y2_3', 'gt_3y', 'no_levels')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (trainee_min <= trainee_max),
  check (junior_min <= junior_max)
);

create trigger company_surveys_updated_at before update on public.company_surveys
  for each row execute function public.set_updated_at();

alter table public.candidate_surveys enable row level security;
alter table public.company_surveys enable row level security;
revoke all on public.candidate_surveys from anon, authenticated;
revoke all on public.company_surveys from anon, authenticated;
grant select on public.candidate_surveys to authenticated;
grant select on public.company_surveys to authenticated;
grant select, insert, update, delete on public.candidate_surveys, public.company_surveys to service_role;

create policy "candidate_surveys: cada uno ve las suyas"
  on public.candidate_surveys for select to authenticated using (user_id = (select auth.uid()));
create policy "company_surveys: el equipo ve las de su empresa"
  on public.company_surveys for select to authenticated using (company_id = (select public.my_company_id()));

-- ---------------------------------------------------------------------------
-- Cuándo se muestra el cuestionario

create table public.survey_prompts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  -- Cuántas veces eligió "Completar más tarde" (a la tercera no se muestra más solo).
  snoozes smallint not null default 0 check (snoozes between 0 and 3),
  show_after timestamptz not null default now(),
  -- Lo cerró: no se muestra más solo.
  dismissed_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.survey_prompts enable row level security;
revoke all on public.survey_prompts from anon, authenticated;
grant select on public.survey_prompts to authenticated;
grant select, insert, update, delete on public.survey_prompts to service_role;
create policy "survey_prompts: cada uno ve el suyo"
  on public.survey_prompts for select to authenticated using (user_id = (select auth.uid()));

-- Al terminar el alta (perfil o página de la empresa), el cuestionario queda listo para mostrarse.
create function public.survey_prompt_on_setup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'candidates' then
    insert into public.survey_prompts (user_id) values (new.user_id) on conflict (user_id) do nothing;
  else
    insert into public.survey_prompts (user_id)
    select m.user_id from public.company_members m where m.company_id = new.id
    on conflict (user_id) do nothing;
  end if;
  return new;
end;
$$;

revoke execute on function public.survey_prompt_on_setup() from public, anon, authenticated;

create trigger candidates_survey_prompt after update of setup_completed_at on public.candidates
  for each row when (old.setup_completed_at is null and new.setup_completed_at is not null)
  execute function public.survey_prompt_on_setup();
create trigger companies_survey_prompt after update of setup_completed_at on public.companies
  for each row when (old.setup_completed_at is null and new.setup_completed_at is not null)
  execute function public.survey_prompt_on_setup();

-- Qué hacer con el cuestionario al entrar: 'show' (abrirlo ahora), 'wait' (todavía no: sin alta
-- terminada; se vuelve a preguntar al navegar), 'done' (ya respondido) u 'off' (cerrado, pospuesto
-- o agotado; desde la notificación igual se puede abrir).
create function public.my_survey_status()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_role public.user_role;
  v_prompt public.survey_prompts;
begin
  select role into v_role from public.profiles where id = v_uid and suspended_at is null;
  if v_role = 'candidate' then
    if exists (select 1 from public.candidate_surveys where user_id = v_uid) then
      return 'done';
    end if;
  elsif v_role in ('recruiter', 'admin') then
    if public.my_company_id() is null then
      return 'off';
    end if;
    if exists (select 1 from public.company_surveys where company_id = public.my_company_id()) then
      return 'done';
    end if;
  else
    return 'off';
  end if;

  select * into v_prompt from public.survey_prompts where user_id = v_uid;
  if not found then
    -- Sin el alta terminada, todavía no; con el alta ya hecha (cuentas de antes), le llega la notificación.
    if (v_role = 'candidate' and exists (select 1 from public.candidates where user_id = v_uid and setup_completed_at is null))
       or (v_role <> 'candidate' and exists (select 1 from public.companies where id = public.my_company_id() and setup_completed_at is null)) then
      return 'wait';
    end if;
    return 'off';
  end if;
  if v_prompt.dismissed_at is not null or v_prompt.snoozes >= 3 or v_prompt.show_after > now() then
    return 'off';
  end if;
  return 'show';
end;
$$;

grant execute on function public.my_survey_status() to authenticated;

-- "Completar más tarde": vuelve en 2 días (a la tercera vez, ya no vuelve solo).
create function public.snooze_my_survey()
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
  insert into public.survey_prompts (user_id, snoozes, show_after)
  values (v_uid, 1, now() + interval '2 days')
  on conflict (user_id) do update
    set snoozes = least(public.survey_prompts.snoozes + 1, 3), show_after = now() + interval '2 days';
end;
$$;

-- Cerrarlo (✕, Esc o clic afuera): no se muestra más solo.
create function public.dismiss_my_survey()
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
  insert into public.survey_prompts (user_id, dismissed_at) values (v_uid, now())
  on conflict (user_id) do update set dismissed_at = coalesce(public.survey_prompts.dismissed_at, now());
end;
$$;

revoke execute on function public.snooze_my_survey() from public, anon;
revoke execute on function public.dismiss_my_survey() from public, anon;
grant execute on function public.snooze_my_survey() to authenticated;
grant execute on function public.dismiss_my_survey() to authenticated;

-- ---------------------------------------------------------------------------
-- Guardar

-- Sin repetidos y en el orden en que llegaron.
create function public.distinct_options(p_values text[])
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(v order by first_index), '{}')
  from (select v, min(i) as first_index from unnest(p_values) with ordinality as t(v, i) group by v) d;
$$;

create function public.save_my_candidate_survey(
  p_trainee_min int,
  p_trainee_max int,
  p_junior_min int,
  p_junior_max int,
  p_priorities text[],
  p_transparency text[],
  p_red_flags text[],
  p_support text,
  p_take_home text,
  p_response_time text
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
  if exists (select 1 from public.profiles where id = v_uid and suspended_at is not null) then
    raise exception 'suspended' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.candidates where user_id = v_uid) then
    raise exception 'not_candidate' using errcode = 'P0001';
  end if;

  begin
    insert into public.candidate_surveys as s (
      user_id, trainee_min, trainee_max, junior_min, junior_max, priorities, transparency, red_flags, support, take_home, response_time
    ) values (
      v_uid, p_trainee_min, p_trainee_max, p_junior_min, p_junior_max,
      public.distinct_options(p_priorities), public.distinct_options(p_transparency), public.distinct_options(p_red_flags),
      p_support, p_take_home, p_response_time
    )
    on conflict (user_id) do update set
      trainee_min = excluded.trainee_min, trainee_max = excluded.trainee_max,
      junior_min = excluded.junior_min, junior_max = excluded.junior_max,
      priorities = excluded.priorities, transparency = excluded.transparency, red_flags = excluded.red_flags,
      support = excluded.support, take_home = excluded.take_home, response_time = excluded.response_time;
  exception when check_violation or not_null_violation then
    raise exception 'invalid_answers' using errcode = 'P0001';
  end;

  -- El aviso de "completá el cuestionario" ya cumplió.
  update public.notifications set read_at = now()
  where user_id = v_uid and kind = 'survey_pending' and read_at is null;
end;
$$;

create function public.save_my_company_survey(
  p_trainee_min int,
  p_trainee_max int,
  p_junior_min int,
  p_junior_max int,
  p_valued text[],
  p_support text[],
  p_stages text[],
  p_time_to_offer text,
  p_feedback text,
  p_junior_to_ssr text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_company_id uuid := public.my_company_id();
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.profiles where id = v_uid and suspended_at is not null) then
    raise exception 'suspended' using errcode = 'P0001';
  end if;
  if v_company_id is null then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  begin
    insert into public.company_surveys as s (
      company_id, answered_by, trainee_min, trainee_max, junior_min, junior_max, valued, support, stages, time_to_offer, feedback, junior_to_ssr
    ) values (
      v_company_id, v_uid, p_trainee_min, p_trainee_max, p_junior_min, p_junior_max,
      public.distinct_options(p_valued), public.distinct_options(p_support), public.distinct_options(p_stages),
      p_time_to_offer, p_feedback, p_junior_to_ssr
    )
    on conflict (company_id) do update set
      answered_by = excluded.answered_by,
      trainee_min = excluded.trainee_min, trainee_max = excluded.trainee_max,
      junior_min = excluded.junior_min, junior_max = excluded.junior_max,
      valued = excluded.valued, support = excluded.support, stages = excluded.stages,
      time_to_offer = excluded.time_to_offer, feedback = excluded.feedback, junior_to_ssr = excluded.junior_to_ssr;
  exception when check_violation or not_null_violation then
    raise exception 'invalid_answers' using errcode = 'P0001';
  end;

  -- Ya respondió la empresa: el aviso deja de estar pendiente para todo el equipo.
  update public.notifications n set read_at = now()
  from public.company_members m
  where m.company_id = v_company_id and n.user_id = m.user_id and n.kind = 'survey_pending' and n.read_at is null;
end;
$$;

revoke execute on function public.save_my_candidate_survey(int, int, int, int, text[], text[], text[], text, text, text) from public, anon;
revoke execute on function public.save_my_company_survey(int, int, int, int, text[], text[], text[], text, text, text) from public, anon;
grant execute on function public.save_my_candidate_survey(int, int, int, int, text[], text[], text[], text, text, text) to authenticated;
grant execute on function public.save_my_company_survey(int, int, int, int, text[], text[], text[], text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Totales anónimos (null mientras no haya muestra suficiente)
-- Rangos: los 3 más elegidos. Opciones: cuántas veces se eligió cada una. Sin ningún dato de quién.

create function public.candidate_survey_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with s as (
    select c.* from public.candidate_surveys c
    join public.profiles p on p.id = c.user_id
    where p.suspended_at is null
  )
  select case when (select auth.uid()) is null or (select count(*) from s) < 20 then null else jsonb_build_object(
    'n', (select count(*) from s),
    'trainee', (select coalesce(jsonb_agg(jsonb_build_object('min', a, 'max', b, 'count', c) order by c desc, a, b), '[]')
                from (select trainee_min a, trainee_max b, count(*) c from s group by 1, 2 order by 3 desc, 1, 2 limit 3) x),
    'junior', (select coalesce(jsonb_agg(jsonb_build_object('min', a, 'max', b, 'count', c) order by c desc, a, b), '[]')
               from (select junior_min a, junior_max b, count(*) c from s group by 1, 2 order by 3 desc, 1, 2 limit 3) x),
    'priorities', (select coalesce(jsonb_object_agg(o, c), '{}') from (select unnest(priorities) o, count(*) c from s group by 1) x),
    'transparency', (select coalesce(jsonb_object_agg(o, c), '{}') from (select unnest(transparency) o, count(*) c from s group by 1) x),
    'red_flags', (select coalesce(jsonb_object_agg(o, c), '{}') from (select unnest(red_flags) o, count(*) c from s group by 1) x),
    'support', (select coalesce(jsonb_object_agg(o, c), '{}') from (select support o, count(*) c from s group by 1) x),
    'take_home', (select coalesce(jsonb_object_agg(o, c), '{}') from (select take_home o, count(*) c from s group by 1) x),
    'response_time', (select coalesce(jsonb_object_agg(o, c), '{}') from (select response_time o, count(*) c from s group by 1) x)
  ) end;
$$;

create function public.company_survey_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with s as (
    select cs.* from public.company_surveys cs
    join public.companies co on co.id = cs.company_id
    where co.status <> 'suspended'
  )
  select case when (select auth.uid()) is null or (select count(*) from s) < 5 then null else jsonb_build_object(
    'n', (select count(*) from s),
    'trainee', (select coalesce(jsonb_agg(jsonb_build_object('min', a, 'max', b, 'count', c) order by c desc, a, b), '[]')
                from (select trainee_min a, trainee_max b, count(*) c from s group by 1, 2 order by 3 desc, 1, 2 limit 3) x),
    'junior', (select coalesce(jsonb_agg(jsonb_build_object('min', a, 'max', b, 'count', c) order by c desc, a, b), '[]')
               from (select junior_min a, junior_max b, count(*) c from s group by 1, 2 order by 3 desc, 1, 2 limit 3) x),
    'valued', (select coalesce(jsonb_object_agg(o, c), '{}') from (select unnest(valued) o, count(*) c from s group by 1) x),
    'support', (select coalesce(jsonb_object_agg(o, c), '{}') from (select unnest(support) o, count(*) c from s group by 1) x),
    'stages', (select coalesce(jsonb_object_agg(o, c), '{}') from (select unnest(stages) o, count(*) c from s group by 1) x),
    'time_to_offer', (select coalesce(jsonb_object_agg(o, c), '{}') from (select time_to_offer o, count(*) c from s group by 1) x),
    'feedback', (select coalesce(jsonb_object_agg(o, c), '{}') from (select feedback o, count(*) c from s group by 1) x),
    'junior_to_ssr', (select coalesce(jsonb_object_agg(o, c), '{}') from (select junior_to_ssr o, count(*) c from s group by 1) x)
  ) end;
$$;

revoke execute on function public.candidate_survey_stats() from public, anon;
revoke execute on function public.company_survey_stats() from public, anon;
grant execute on function public.candidate_survey_stats() to authenticated;
grant execute on function public.company_survey_stats() to authenticated;

-- ---------------------------------------------------------------------------
-- Quienes ya buscaban trabajo antes de esto: un aviso en la campana para completarlo.
-- (A las empresas se les avisa cuando la app empiece a mostrar su cuestionario.)
select public.notify(c.user_id, 'survey_pending', '{"audience": "candidate"}'::jsonb, 'survey_pending')
from public.candidates c
join public.profiles p on p.id = c.user_id
where c.setup_completed_at is not null and p.suspended_at is null;
