-- Postularse con el perfil incompleto (tanda 8): ya no se bloquea. Lo que falta pasa a ser una
-- recomendación (con emojis, al lado del botón): titular, experiencia, habilidades, foto y "Sobre mí".

create or replace function public.apply_to_job(p_job_id uuid, p_answers jsonb default '{}'::jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_job public.jobs%rowtype;
  v_question public.job_questions%rowtype;
  v_answer jsonb;
  v_application_id uuid;
begin
  if public.auth_role() is distinct from 'candidate' then
    raise exception 'not_candidate' using errcode = 'P0001';
  end if;

  select * into v_job from public.jobs where id = p_job_id;
  if not found or v_job.source <> 'native' or not public.is_job_public(v_job) then
    raise exception 'job_not_available' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.candidate_blocked_companies where candidate_id = v_uid and company_id = v_job.company_id) then
    raise exception 'company_blocked' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.applications where job_id = p_job_id and candidate_id = v_uid) then
    raise exception 'already_applied' using errcode = 'P0001';
  end if;
  if (select count(*) from public.applications where candidate_id = v_uid and created_at > now() - interval '24 hours') >= 20 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  insert into public.applications (job_id, candidate_id) values (p_job_id, v_uid) returning id into v_application_id;

  for v_question in select * from public.job_questions where job_id = p_job_id order by position loop
    v_answer := coalesce(p_answers, '{}'::jsonb) -> v_question.id::text;
    if v_answer is null or v_answer = 'null'::jsonb or (jsonb_typeof(v_answer) = 'string' and trim(v_answer #>> '{}') = '') then
      if v_question.required then
        raise exception 'answer_required' using errcode = 'P0001';
      end if;
      continue;
    end if;

    if v_question.type = 'short_text' then
      if jsonb_typeof(v_answer) <> 'string' or char_length(trim(v_answer #>> '{}')) > 280 then
        raise exception 'invalid_answer' using errcode = 'P0001';
      end if;
      insert into public.application_answers (application_id, question_id, answer_text)
      values (v_application_id, v_question.id, trim(v_answer #>> '{}'));
    else
      if jsonb_typeof(v_answer) <> 'number' or (v_answer #>> '{}')::int < 0
         or (v_answer #>> '{}')::int >= cardinality(v_question.options) then
        raise exception 'invalid_answer' using errcode = 'P0001';
      end if;
      insert into public.application_answers (application_id, question_id, answer_option)
      values (v_application_id, v_question.id, (v_answer #>> '{}')::smallint);
    end if;
  end loop;

  insert into public.application_events (application_id, from_status, to_status, actor_type, actor_id)
  values (v_application_id, null, 'received', 'candidate', v_uid);

  return v_application_id;
end;
$$;

create or replace function public.candidate_suggestions(p_candidate_id uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select array_remove(array[
    case when not exists (select 1 from public.candidates where user_id = p_candidate_id and char_length(trim(headline)) > 0) then 'headline' end,
    case when not exists (select 1 from public.candidate_experiences where candidate_id = p_candidate_id)
          and not exists (select 1 from public.candidate_projects where candidate_id = p_candidate_id)
          and not exists (select 1 from public.candidate_education where candidate_id = p_candidate_id) then 'experience' end,
    case when not exists (select 1 from public.candidate_skills where candidate_id = p_candidate_id) then 'skills' end,
    case when not exists (select 1 from public.people where user_id = p_candidate_id and avatar_path is not null) then 'photo' end,
    case when not exists (select 1 from public.candidates where user_id = p_candidate_id and char_length(trim(bio)) > 0) then 'bio' end
  ], null)
  where p_candidate_id = (select auth.uid());
$$;

-- Ya nadie la usa: lo que antes era obligatorio ahora está en candidate_suggestions.
drop function public.candidate_missing_requirements(uuid);
