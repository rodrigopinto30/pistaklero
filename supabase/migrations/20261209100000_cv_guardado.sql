-- CV guardado (tanda 15): la persona puede guardar su CV en PDF y las empresas donde se postuló lo
-- descargan (siempre el actual). Bucket privado: sin URL pública; se baja con un enlace firmado que
-- dura un minuto y que solo se puede pedir si la política de lectura lo deja.
-- Como con la portada: el servidor sube el archivo (ningún cliente escribe en Storage) y lo asigna
-- con set_my_cv, que exige una ruta dentro de la carpeta propia.

-- En una tabla aparte (y no en candidates, que se lee entera en los perfiles públicos): el nombre del
-- archivo suele llevar el nombre de la persona y solo lo ven ella y las empresas donde se postuló.
create table public.candidate_cvs (
  candidate_id uuid primary key references public.candidates (user_id) on delete cascade,
  path text not null check (path ~ '^[0-9a-f-]{36}/[0-9a-f]{32}\.pdf$'),
  file_name text not null check (char_length(file_name) between 1 and 120),
  uploaded_at timestamptz not null default now()
);

alter table public.candidate_cvs enable row level security;
revoke all on public.candidate_cvs from anon, authenticated;
grant select on public.candidate_cvs to authenticated;
grant all on public.candidate_cvs to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cvs', 'cvs', false, 5242880, array['application/pdf']);

-- ¿Puede la empresa de quien pregunta bajar el CV de esta persona? Solo si se postuló a una de sus
-- ofertas (y no retiró la postulación) y no bloqueó a la empresa.
create function public.can_download_cv(p_candidate_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.my_company_id() is not null
    and exists (
      select 1 from public.applications a join public.jobs j on j.id = a.job_id
      where a.candidate_id = p_candidate_id and j.company_id = public.my_company_id() and a.status <> 'withdrawn'
    )
    and not exists (
      select 1 from public.candidate_blocked_companies b
      where b.candidate_id = p_candidate_id and b.company_id = public.my_company_id()
    );
$$;

revoke execute on function public.can_download_cv(uuid) from public, anon;
grant execute on function public.can_download_cv(uuid) to authenticated;

create policy "candidate_cvs: el propio o empresas donde se postuló" on public.candidate_cvs
  for select to authenticated
  using (candidate_id = (select auth.uid()) or public.can_download_cv(candidate_id));

-- La misma pregunta a partir de la ruta de un archivo ("<id>/<archivo>.pdf"). Con cualquier otra
-- ruta devuelve false en lugar de fallar: la política se evalúa también sobre otros buckets y Postgres
-- no garantiza en qué orden revisa las condiciones.
create function public.can_read_cv_object(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_name !~ '^[0-9a-f-]{36}/[0-9a-f]{32}\.pdf$' then false
    when split_part(p_name, '/', 1) = (select auth.uid())::text then true
    else public.can_download_cv(split_part(p_name, '/', 1)::uuid)
  end;
$$;

revoke execute on function public.can_read_cv_object(text) from public, anon;
grant execute on function public.can_read_cv_object(text) to authenticated;

-- Lectura: la propia persona, o una empresa donde se postuló. Sin políticas de escritura.
create policy "cvs: la persona o las empresas donde se postuló" on storage.objects
  for select to authenticated
  using (bucket_id = 'cvs' and public.can_read_cv_object(name));

-- Asigna (o quita, con ruta vacía) el CV guardado.
create function public.set_my_cv(p_path text, p_file_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_path text := nullif(trim(coalesce(p_path, '')), '');
  v_name text := left(nullif(trim(coalesce(p_file_name, '')), ''), 120);
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.profiles where id = v_uid and suspended_at is not null) then
    raise exception 'suspended' using errcode = 'P0001';
  end if;
  if v_path is not null and v_path !~ ('^' || v_uid::text || '/[0-9a-f]{32}\.pdf$') then
    raise exception 'invalid_path' using errcode = 'P0001';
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

revoke execute on function public.set_my_cv(text, text) from public, anon;
grant execute on function public.set_my_cv(text, text) to authenticated;
