-- El cuestionario se responde una sola vez, como una encuesta: después de enviarlo ya no se cambia
-- (ni la persona ni el equipo de la empresa). Un segundo envío devuelve 'already_answered'.
-- Las firmas no cambian: el código que ya está en producción sigue funcionando.

create or replace function public.save_my_candidate_survey(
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
    );
  exception
    when unique_violation then
      raise exception 'already_answered' using errcode = 'P0001';
    when check_violation or not_null_violation then
      raise exception 'invalid_answers' using errcode = 'P0001';
  end;

  -- El aviso de "completá el cuestionario" ya cumplió.
  update public.notifications set read_at = now()
  where user_id = v_uid and kind = 'survey_pending' and read_at is null;
end;
$$;

create or replace function public.save_my_company_survey(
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
    );
  exception
    when unique_violation then
      raise exception 'already_answered' using errcode = 'P0001';
    when check_violation or not_null_violation then
      raise exception 'invalid_answers' using errcode = 'P0001';
  end;

  -- Ya respondió la empresa: el aviso deja de estar pendiente para todo el equipo.
  update public.notifications n set read_at = now()
  from public.company_members m
  where m.company_id = v_company_id and n.user_id = m.user_id and n.kind = 'survey_pending' and n.read_at is null;
end;
$$;
