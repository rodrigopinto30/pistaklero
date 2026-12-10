-- Ajustes tras revisar 20261210120000_cv_revision_seguridad (2026-12-10):
-- 1. Nombres de archivo: tampoco caracteres de dirección del texto (bidi, por ejemplo U+202E) ni de control
--    C1, que permiten disfrazar "CV_fdp.exe" a la vista.
-- 2. check_can_apply valida también las respuestas del cuestionario: si faltan, no se sube el PDF.
--    Además serializa las postulaciones y "Mi CV" de cada persona (candado por persona), para que
--    dos pedidos simultáneos no compartan la misma ruta de archivo.
-- 3. Una oferta eliminada por la empresa (archivada con deleted_at) deja de dejar bajar sus CV.

-- 1 ------------------------------------------------------------------------------------------------------

create or replace function public.is_safe_cv_file_name(p_name text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_name ~ '^[^/\\"[:cntrl:]\u0080-\u009f‎‏‪-‮⁦-⁩]{1,116}\.pdf$', false)
$$;

update public.candidate_cvs set file_name = 'cv.pdf' where not public.is_safe_cv_file_name(file_name);
update public.application_cvs set file_name = 'cv.pdf' where not public.is_safe_cv_file_name(file_name);

-- 2 ------------------------------------------------------------------------------------------------------

drop function public.check_can_apply(uuid);

create function public.check_can_apply(p_job_id uuid, p_answers jsonb default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_job public.jobs%rowtype;
  v_question public.job_questions%rowtype;
  v_answer jsonb;
begin
  if public.auth_role() is distinct from 'candidate' then
    raise exception 'not_candidate' using errcode = 'P0001';
  end if;
  -- Una cosa a la vez por persona (postularse o cambiar "Mi CV"): ver set_my_cv.
  perform pg_advisory_xact_lock(hashtext('cv:' || v_uid::text));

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

  -- Las respuestas (solo si vienen: apply_to_job las vuelve a revisar al guardarlas).
  if p_answers is not null then
    for v_question in select * from public.job_questions where job_id = p_job_id order by position loop
      v_answer := p_answers -> v_question.id::text;
      if v_answer is null or v_answer = 'null'::jsonb or (jsonb_typeof(v_answer) = 'string' and trim(v_answer #>> '{}') = '') then
        if v_question.required then
          raise exception 'answer_required' using errcode = 'P0001';
        end if;
      elsif v_question.type = 'short_text' then
        if jsonb_typeof(v_answer) <> 'string' or char_length(trim(v_answer #>> '{}')) > 280 then
          raise exception 'invalid_answer' using errcode = 'P0001';
        end if;
      elsif jsonb_typeof(v_answer) <> 'number' or (v_answer #>> '{}')::int < 0
            or (v_answer #>> '{}')::int >= cardinality(v_question.options) then
        raise exception 'invalid_answer' using errcode = 'P0001';
      end if;
    end loop;
  end if;
end;
$$;

revoke execute on function public.check_can_apply(uuid, jsonb) from public, anon;
grant execute on function public.check_can_apply(uuid, jsonb) to authenticated;

create or replace function public.set_my_cv(p_path text, p_file_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_path text := nullif(trim(coalesce(p_path, '')), '');
  v_name text := nullif(trim(coalesce(p_file_name, '')), '');
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  -- El mismo candado que check_can_apply (y apply_to_job): una postulación y un cambio de "Mi CV"
  -- simultáneos no pueden terminar usando la misma ruta.
  perform pg_advisory_xact_lock(hashtext('cv:' || v_uid::text));
  if exists (select 1 from public.profiles where id = v_uid and suspended_at is not null) then
    raise exception 'suspended' using errcode = 'P0001';
  end if;
  if v_path is not null and (
       v_path !~ ('^' || v_uid::text || '/[0-9a-f]{32}\.pdf$')
       or exists (select 1 from public.application_cvs where path = v_path)
     ) then
    raise exception 'invalid_path' using errcode = 'P0001';
  end if;
  if v_path is not null and v_name is not null and not public.is_safe_cv_file_name(v_name) then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.candidates where user_id = v_uid) then
    raise exception 'not_candidate' using errcode = 'P0001';
  end if;
  if v_path is null then
    delete from public.candidate_cvs where candidate_id = v_uid;
  else
    insert into public.candidate_cvs (candidate_id, path, file_name)
    values (v_uid, v_path, coalesce(v_name, 'cv.pdf'))
    on conflict (candidate_id) do update set path = excluded.path, file_name = excluded.file_name, uploaded_at = now();
  end if;
end;
$$;

-- 3 ------------------------------------------------------------------------------------------------------

-- ¿Puede la empresa de quien pregunta bajar el CV de esta postulación? Si es a una de sus ofertas (que no
-- eliminó), no está retirada y la persona no bloqueó a la empresa.
create or replace function public.can_download_application_cv(p_application_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.my_company_id() is not null
    and exists (
      select 1 from public.applications a join public.jobs j on j.id = a.job_id
      where a.id = p_application_id and j.company_id = public.my_company_id() and j.deleted_at is null
        and a.status <> 'withdrawn'
        and not exists (
          select 1 from public.candidate_blocked_companies b
          where b.candidate_id = a.candidate_id and b.company_id = j.company_id
        )
    );
$$;
