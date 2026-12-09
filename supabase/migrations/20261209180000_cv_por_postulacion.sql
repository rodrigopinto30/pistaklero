-- CV por postulación (tanda 16): la empresa descarga solo el CV que la persona adjuntó al postularse
-- a esa oferta (nunca uno armado con el perfil). Al postularse elige el de "Mi CV" o sube otro; el
-- servidor guarda una copia fija para esa postulación, así cambiar o borrar "Mi CV" no la toca.
-- "Mi CV" pasa a ser solo de la persona: ninguna empresa lo ve.

create table public.application_cvs (
  application_id uuid primary key references public.applications (id) on delete cascade,
  path text not null unique check (path ~ '^[0-9a-f-]{36}/[0-9a-f]{32}\.pdf$'),
  file_name text not null check (char_length(file_name) between 1 and 120),
  attached_at timestamptz not null default now()
);

alter table public.application_cvs enable row level security;
revoke all on public.application_cvs from anon, authenticated;
grant select on public.application_cvs to authenticated;
grant all on public.application_cvs to service_role;

-- ¿Puede la empresa de quien pregunta bajar el CV de esta postulación? Si es a una de sus ofertas,
-- no está retirada y la persona no bloqueó a la empresa.
create function public.can_download_application_cv(p_application_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.my_company_id() is not null
    and exists (
      select 1 from public.applications a join public.jobs j on j.id = a.job_id
      where a.id = p_application_id and j.company_id = public.my_company_id() and a.status <> 'withdrawn'
        and not exists (
          select 1 from public.candidate_blocked_companies b
          where b.candidate_id = a.candidate_id and b.company_id = j.company_id
        )
    );
$$;

revoke execute on function public.can_download_application_cv(uuid) from public, anon;
grant execute on function public.can_download_application_cv(uuid) to authenticated;

create policy "application_cvs: quien se postuló o la empresa de la oferta" on public.application_cvs
  for select to authenticated
  using (
    exists (select 1 from public.applications a where a.id = application_id and a.candidate_id = (select auth.uid()))
    or public.can_download_application_cv(application_id)
  );

-- "Mi CV": solo la propia persona.
drop policy "candidate_cvs: el propio o empresas donde se postuló" on public.candidate_cvs;
create policy "candidate_cvs: solo la propia persona" on public.candidate_cvs
  for select to authenticated
  using (candidate_id = (select auth.uid()));

-- Los archivos: la carpeta propia, o el CV adjunto a una postulación que la empresa puede ver.
create or replace function public.can_read_cv_object(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_name !~ '^[0-9a-f-]{36}/[0-9a-f]{32}\.pdf$' then false
    when split_part(p_name, '/', 1) = (select auth.uid())::text then true
    else exists (
      select 1 from public.application_cvs ac
      where ac.path = p_name and public.can_download_application_cv(ac.application_id)
    )
  end;
$$;

drop function public.can_download_cv(uuid);

-- Postularse, ahora con el CV adjunto (opcional). El servidor ya subió el archivo a la carpeta propia
-- con una ruta nueva; acá solo se valida y se asigna.
drop function public.apply_to_job(uuid, jsonb);

create function public.apply_to_job(
  p_job_id uuid,
  p_answers jsonb default '{}'::jsonb,
  p_cv_path text default null,
  p_cv_file_name text default null
)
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
  v_cv_path text := nullif(trim(coalesce(p_cv_path, '')), '');
  v_cv_name text := left(nullif(trim(coalesce(p_cv_file_name, '')), ''), 120);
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
  -- Una copia propia de la postulación: en la carpeta de quien se postula, y nunca el archivo de "Mi CV"
  -- (borrarlo o reemplazarlo no puede dejar a la empresa sin el CV que recibió).
  if v_cv_path is not null and (
       v_cv_path !~ ('^' || v_uid::text || '/[0-9a-f]{32}\.pdf$')
       or exists (select 1 from public.candidate_cvs where path = v_cv_path)
       or exists (select 1 from public.application_cvs where path = v_cv_path)
     ) then
    raise exception 'invalid_cv' using errcode = 'P0001';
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

  if v_cv_path is not null then
    insert into public.application_cvs (application_id, path, file_name)
    values (v_application_id, v_cv_path, coalesce(v_cv_name, 'cv.pdf'));
  end if;

  insert into public.application_events (application_id, from_status, to_status, actor_type, actor_id)
  values (v_application_id, null, 'received', 'candidate', v_uid);

  return v_application_id;
end;
$$;

revoke execute on function public.apply_to_job(uuid, jsonb, text, text) from public, anon;
grant execute on function public.apply_to_job(uuid, jsonb, text, text) to authenticated;
