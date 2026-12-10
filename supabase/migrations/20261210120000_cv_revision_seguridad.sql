-- Arreglos de la revisión de seguridad del CV por postulación (2026-12-10):
-- 1. Nombres de archivo seguros: siempre terminan en .pdf, sin barras, comillas ni caracteres de control.
--    Antes la base solo recortaba el largo, y alguien que llamara directo a la API podía hacer que la
--    empresa descargara un "CV.html".
-- 2. set_my_cv no acepta la ruta de una copia ya enviada: si no, reemplazar o borrar "Mi CV" borraría el
--    archivo que recibió la empresa.
-- 3. check_can_apply: las validaciones de la postulación, para correrlas antes de subir o copiar el PDF
--    (no se sube nada para una postulación que igual iba a fallar). apply_to_job usa la misma función.
-- 4. Cuando se borra una postulación (al borrar la oferta, la empresa o la cuenta), su PDF queda en una
--    cola y la tarea diaria lo borra de Storage. Antes quedaba guardado para siempre, sin uso.

-- 1. Nombres de archivo -------------------------------------------------------------------------------

create function public.is_safe_cv_file_name(p_name text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_name ~ '^[^/\\"[:cntrl:]]{1,116}\.pdf$', false)
$$;

-- Lo que la app guardó siempre cumple; lo que no (cargado por fuera de la app) pasa a "cv.pdf".
update public.candidate_cvs set file_name = 'cv.pdf' where not public.is_safe_cv_file_name(file_name);
update public.application_cvs set file_name = 'cv.pdf' where not public.is_safe_cv_file_name(file_name);

alter table public.candidate_cvs add constraint candidate_cvs_file_name_safe check (public.is_safe_cv_file_name(file_name));
alter table public.application_cvs add constraint application_cvs_file_name_safe check (public.is_safe_cv_file_name(file_name));

-- 2. "Mi CV" ---------------------------------------------------------------------------------------------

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
  if exists (select 1 from public.profiles where id = v_uid and suspended_at is not null) then
    raise exception 'suspended' using errcode = 'P0001';
  end if;
  -- En la carpeta propia y nunca una copia que ya se envió con una postulación.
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

-- 3. Validaciones de la postulación ----------------------------------------------------------------------

-- Lo mismo que apply_to_job revisa antes de guardar nada. Solo informa sobre la propia persona.
create function public.check_can_apply(p_job_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_job public.jobs%rowtype;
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
end;
$$;

revoke execute on function public.check_can_apply(uuid) from public, anon;
grant execute on function public.check_can_apply(uuid) to authenticated;

create or replace function public.apply_to_job(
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
  v_question public.job_questions%rowtype;
  v_answer jsonb;
  v_application_id uuid;
  v_cv_path text := nullif(trim(coalesce(p_cv_path, '')), '');
  v_cv_name text := nullif(trim(coalesce(p_cv_file_name, '')), '');
begin
  perform public.check_can_apply(p_job_id);

  -- Una copia propia de la postulación: en la carpeta de quien se postula, y nunca el archivo de "Mi CV"
  -- (borrarlo o reemplazarlo no puede dejar a la empresa sin el CV que recibió). El nombre, seguro.
  if v_cv_path is not null and (
       v_cv_path !~ ('^' || v_uid::text || '/[0-9a-f]{32}\.pdf$')
       or exists (select 1 from public.candidate_cvs where path = v_cv_path)
       or exists (select 1 from public.application_cvs where path = v_cv_path)
       or (v_cv_name is not null and not public.is_safe_cv_file_name(v_cv_name))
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

-- 4. Archivos de postulaciones borradas ------------------------------------------------------------------

-- Cola de archivos para borrar de Storage (la procesa la tarea diaria con la clave de servicio).
create table public.storage_cleanup (
  id bigint generated always as identity primary key,
  bucket text not null check (bucket in ('cvs')),
  path text not null,
  queued_at timestamptz not null default now()
);
alter table public.storage_cleanup enable row level security;
revoke all on public.storage_cleanup from anon, authenticated;
grant all on public.storage_cleanup to service_role;
grant usage, select on sequence public.storage_cleanup_id_seq to service_role;

create function public.application_cvs_after_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.storage_cleanup (bucket, path) values ('cvs', old.path);
  return null;
end;
$$;

revoke execute on function public.application_cvs_after_delete() from public, anon, authenticated;

create trigger application_cvs_after_delete after delete on public.application_cvs
  for each row execute function public.application_cvs_after_delete();
