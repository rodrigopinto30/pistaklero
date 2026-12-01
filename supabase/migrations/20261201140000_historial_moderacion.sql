-- Historial de moderación: quién hizo qué y cuándo, a partir del registro de auditoría.
-- Solo las acciones del admin (no las altas de empresas, invitaciones o cambios de dominio).
-- Lo borrado se sigue entendiendo: el título o el email quedan en metadata.

create function public.admin_moderation_log(p_type text default null, p_before bigint default null, p_limit int default 50)
returns table (
  id bigint, created_at timestamptz, action text, actor_email text,
  target_type text, target_label text, target_slug text
)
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
    -- Primero la página (por id, de lo más nuevo a lo más viejo); después los nombres de cada cosa.
    with page as (
      select l.* from public.audit_log l
      where (l.action like any (array['report.%', 'job.%', 'post.%', 'user.%', 'message_report.%', 'admin.%', 'import_source.%'])
             or l.action in ('company.suspended', 'company.active', 'company.transferred', 'company.imported'))
        and (p_type is null or l.target_type = p_type)
        and (p_before is null or l.id < p_before)
      order by l.id desc
      limit least(greatest(coalesce(p_limit, 50), 1), 100)
    )
    select pg.id, pg.created_at, pg.action, actor.email::text, pg.target_type,
      coalesce(job.title, post.title_plain, company.name, target_user.email::text, source_company.name,
        pg.metadata->>'title', pg.metadata->>'email', pg.metadata->>'board_token'),
      coalesce(job.slug::text, post.slug::text, company.slug::text, candidate.slug::text, source_company.slug::text)
    from page pg
    left join auth.users actor on actor.id = pg.actor_id
    left join public.jobs job on pg.target_type = 'job' and job.id::text = pg.target_id
    left join public.posts post on pg.target_type = 'post' and post.id::text = pg.target_id
    left join public.companies company on pg.target_type = 'company' and company.id::text = pg.target_id
    left join auth.users target_user on pg.target_type = 'user' and target_user.id::text = pg.target_id
    left join public.candidates candidate on pg.target_type = 'user' and candidate.user_id::text = pg.target_id
    left join public.import_sources source on pg.target_type = 'import_source' and source.id::text = pg.target_id
    left join public.companies source_company on source_company.id = source.company_id
    order by pg.id desc;
end;
$$;

revoke execute on function public.admin_moderation_log(text, bigint, int) from public, anon;
grant execute on function public.admin_moderation_log(text, bigint, int) to authenticated;
