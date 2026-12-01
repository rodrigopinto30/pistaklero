-- Moderación desde cada página: el admin oculta, vuelve a publicar o borra cualquier oferta o
-- publicación (no solo las denunciadas). Todo queda en el registro de auditoría, con el título en
-- metadata para que el historial se entienda aunque después se borre.
--
-- El admin modera, no edita: ocultar, borrar y suspender. Lo que escribió otra persona no se cambia.

/** Ocultar (o volver a publicar) cualquier oferta. Al decidir, cierra sus denuncias abiertas. */
create function public.admin_set_job_hidden(p_job_id uuid, p_hidden boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.jobs%rowtype;
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  select * into v_job from public.jobs where id = p_job_id;
  if not found or v_job.status = 'draft' then
    raise exception 'not_found' using errcode = 'P0001';
  end if;

  if p_hidden then
    update public.jobs set status = 'hidden' where id = p_job_id;
    update public.job_reports set status = 'actioned', reviewed_by = (select auth.uid()), reviewed_at = now()
    where job_id = p_job_id and status = 'open';
  else
    -- Vuelve publicada si sigue vigente; si venció mientras estaba oculta, queda cerrada.
    update public.jobs set status = case when valid_through > now() then 'published' else 'closed' end::public.job_status
    where id = p_job_id and status = 'hidden';
    update public.job_reports set status = 'dismissed', reviewed_by = (select auth.uid()), reviewed_at = now()
    where job_id = p_job_id and status = 'open';
  end if;

  perform public.write_audit_log(case when p_hidden then 'job.hidden' else 'job.restored' end, 'job', p_job_id::text,
    jsonb_build_object('title', v_job.title));
end;
$$;

/** Borrar cualquier oferta (con sus postulaciones). Para estafas: lo normal es ocultarla. */
create function public.admin_delete_job(p_job_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
  v_company text;
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  select j.title, c.name into v_title, v_company
  from public.jobs j join public.companies c on c.id = j.company_id
  where j.id = p_job_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  delete from public.jobs where id = p_job_id;
  perform public.write_audit_log('job.deleted', 'job', p_job_id::text, jsonb_build_object('title', v_title, 'company', v_company));
end;
$$;

/** Ocultar cualquier publicación (sin esperar las 3 denuncias). Se vuelve a publicar con admin_restore_post. */
create function public.admin_hide_post(p_post_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  update public.posts set status = 'hidden' where id = p_post_id returning title_plain into v_title;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  perform public.write_audit_log('post.hidden', 'post', p_post_id::text, jsonb_build_object('title', v_title));
end;
$$;

-- Borrar y volver a publicar guardan el título (para el historial).
create or replace function public.delete_post(p_post_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
begin
  delete from public.posts
  where id = p_post_id
    and (author_id = (select auth.uid()) or public.is_admin())
  returning title_plain into v_title;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if public.is_admin() then
    perform public.write_audit_log('post.deleted', 'post', p_post_id::text, jsonb_build_object('title', v_title));
  end if;
end;
$$;

create or replace function public.admin_restore_post(p_post_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  delete from public.post_reports where post_id = p_post_id;
  update public.posts set status = 'published' where id = p_post_id returning title_plain into v_title;
  perform public.write_audit_log('post.restored', 'post', p_post_id::text, jsonb_build_object('title', v_title));
end;
$$;

-- Descartar la denuncia de un mensaje también queda registrado.
create or replace function public.admin_resolve_message_report(p_report_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  update public.message_reports set resolved_at = now() where id = p_report_id and resolved_at is null;
  if found then
    perform public.write_audit_log('message_report.dismissed', 'message_report', p_report_id::text);
  end if;
end;
$$;

/** Las ofertas ocultas (por denuncias o por el admin), para volver a publicarlas o borrarlas. */
create function public.admin_hidden_jobs()
returns table (id uuid, title text, slug text, company_name text, reports bigint, updated_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  return query
    select j.id, j.title, j.slug::text, c.name,
      (select count(*) from public.job_reports r where r.job_id = j.id), j.updated_at
    from public.jobs j
    join public.companies c on c.id = j.company_id
    where j.status = 'hidden'
    order by j.updated_at desc
    limit 50;
end;
$$;

revoke execute on function public.admin_set_job_hidden(uuid, boolean) from public, anon;
revoke execute on function public.admin_delete_job(uuid) from public, anon;
revoke execute on function public.admin_hide_post(uuid) from public, anon;
revoke execute on function public.admin_hidden_jobs() from public, anon;
grant execute on function public.admin_set_job_hidden(uuid, boolean) to authenticated;
grant execute on function public.admin_delete_job(uuid) to authenticated;
grant execute on function public.admin_hide_post(uuid) to authenticated;
grant execute on function public.admin_hidden_jobs() to authenticated;
