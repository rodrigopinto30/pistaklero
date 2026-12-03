-- Seguimiento propio de las postulaciones en otros sitios (tanda 10). Pistaklero no puede saber qué
-- pasa en el sitio de cada empresa, pero la persona sí: marca sus etapas (me contactaron, entrevista,
-- oferta, quedé, no quedé, sin respuesta) y ve su línea de tiempo, como en las postulaciones de acá.
-- Es privado: la empresa no lo ve. A los 14 días sin novedades le recordamos que lo actualice, y a
-- los 30 le sugerimos marcarla como "Sin respuesta".

create type public.external_stage as enum ('applied', 'contacted', 'interview', 'offer', 'hired', 'rejected', 'no_response');

alter table public.external_applications
  add column stage public.external_stage not null default 'applied',
  add column stage_changed_at timestamptz not null default now(),
  add column followup_sent_at timestamptz,
  add column stale_sent_at timestamptz;

update public.external_applications set stage_changed_at = created_at;

create index external_applications_followup_idx on public.external_applications (stage, stage_changed_at)
  where stage in ('applied', 'contacted', 'interview', 'offer');

-- Cada cambio de etapa, para la línea de tiempo.
create table public.external_application_events (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null,
  job_id uuid not null,
  stage public.external_stage not null,
  created_at timestamptz not null default now(),
  foreign key (candidate_id, job_id) references public.external_applications (candidate_id, job_id) on delete cascade
);

create index external_application_events_idx on public.external_application_events (candidate_id, job_id, created_at);

alter table public.external_application_events enable row level security;
revoke all on public.external_application_events from anon, authenticated;
grant select on public.external_application_events to authenticated;
grant all on public.external_application_events to service_role;
create policy "external_application_events: cada una ve las suyas"
  on public.external_application_events for select to authenticated
  using (candidate_id = (select auth.uid()));

-- La persona actualiza su etapa. Cambiarla reinicia los recordatorios.
create function public.set_external_stage(p_job_id uuid, p_stage public.external_stage)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current public.external_stage;
begin
  select stage into v_current from public.external_applications
  where candidate_id = (select auth.uid()) and job_id = p_job_id
  for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if v_current = p_stage then
    return;
  end if;
  update public.external_applications
  set stage = p_stage, stage_changed_at = now(), followup_sent_at = null, stale_sent_at = null
  where candidate_id = (select auth.uid()) and job_id = p_job_id;
  insert into public.external_application_events (candidate_id, job_id, stage)
  values ((select auth.uid()), p_job_id, p_stage);
end;
$$;

revoke execute on function public.set_external_stage(uuid, public.external_stage) from public, anon;
grant execute on function public.set_external_stage(uuid, public.external_stage) to authenticated;

-- Recordatorios (los corre la tarea diaria):
-- - 14 días sin novedades en una etapa abierta: "¿Hubo novedades con X?"
-- - 30 días todavía en "Me postulé" o "Me contactaron": "¿La marcamos como Sin respuesta?"
create function public.external_followups()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
  v_followups int := 0;
  v_stale int := 0;
begin
  for v_row in
    select e.candidate_id, e.job_id, j.title, j.slug::text as slug, c.name as company
    from public.external_applications e
    join public.jobs j on j.id = e.job_id
    left join public.companies c on c.id = j.company_id
    where e.stage in ('applied', 'contacted') and e.stage_changed_at < now() - interval '30 days' and e.stale_sent_at is null
    for update of e skip locked
  loop
    perform public.notify(v_row.candidate_id, 'external_stale',
      jsonb_build_object('job_title', v_row.title, 'job_slug', v_row.slug, 'company', v_row.company));
    -- El de 30 días ya incluye la pregunta: no hace falta además el de 14.
    update public.external_applications set stale_sent_at = now(), followup_sent_at = coalesce(followup_sent_at, now())
    where candidate_id = v_row.candidate_id and job_id = v_row.job_id;
    v_stale := v_stale + 1;
  end loop;

  for v_row in
    select e.candidate_id, e.job_id, j.title, j.slug::text as slug, c.name as company
    from public.external_applications e
    join public.jobs j on j.id = e.job_id
    left join public.companies c on c.id = j.company_id
    where e.stage in ('applied', 'contacted', 'interview', 'offer') and e.stage_changed_at < now() - interval '14 days' and e.followup_sent_at is null
    for update of e skip locked
  loop
    perform public.notify(v_row.candidate_id, 'external_followup',
      jsonb_build_object('job_title', v_row.title, 'job_slug', v_row.slug, 'company', v_row.company));
    update public.external_applications set followup_sent_at = now()
    where candidate_id = v_row.candidate_id and job_id = v_row.job_id;
    v_followups := v_followups + 1;
  end loop;

  return jsonb_build_object('followups', v_followups, 'stale', v_stale);
end;
$$;

revoke execute on function public.external_followups() from public, anon, authenticated;
grant execute on function public.external_followups() to service_role;

-- Quien se postuló (acá o en el sitio de la empresa) sigue viendo la oferta en su historial.
create or replace function public.applied_to_job(p_job_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.applications where job_id = p_job_id and candidate_id = (select auth.uid()))
    or exists (select 1 from public.external_applications where job_id = p_job_id and candidate_id = (select auth.uid()));
$$;

-- La descarga de los datos de la cuenta suma la etapa y el historial de cada postulación externa.
create or replace function public.export_my_data()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'exported_at', now(),
    'account', (select jsonb_build_object('id', u.id, 'email', u.email, 'created_at', u.created_at)
                from auth.users u where u.id = (select auth.uid())),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = (select auth.uid())),
    'person', (select jsonb_build_object('first_name', pe.first_name, 'middle_name', pe.middle_name, 'last_name', pe.last_name)
               from public.people pe where pe.user_id = (select auth.uid())),
    'candidate', (select to_jsonb(c) from public.candidates c where c.user_id = (select auth.uid())),
    'skills', coalesce((select jsonb_agg(jsonb_build_object('skill', s.slug, 'level', cs.level))
                        from public.candidate_skills cs join public.skills s on s.id = cs.skill_id
                        where cs.candidate_id = (select auth.uid())), '[]'::jsonb),
    'experiences', coalesce((select jsonb_agg(to_jsonb(e)) from public.candidate_experiences e where e.candidate_id = (select auth.uid())), '[]'::jsonb),
    'education', coalesce((select jsonb_agg(to_jsonb(e)) from public.candidate_education e where e.candidate_id = (select auth.uid())), '[]'::jsonb),
    'certifications', coalesce((select jsonb_agg(to_jsonb(e)) from public.candidate_certifications e where e.candidate_id = (select auth.uid())), '[]'::jsonb),
    'projects', coalesce((select jsonb_agg(to_jsonb(e)) from public.candidate_projects e where e.candidate_id = (select auth.uid())), '[]'::jsonb),
    'salary_expectation', (select to_jsonb(s) from public.candidate_salary_expectations s where s.candidate_id = (select auth.uid())),
    'blocked_companies', coalesce((select jsonb_agg(c.name) from public.candidate_blocked_companies b
                                   join public.companies c on c.id = b.company_id where b.candidate_id = (select auth.uid())), '[]'::jsonb),
    'applications', coalesce((select jsonb_agg(jsonb_build_object(
                                'job', j.title, 'company', co.name, 'status', a.status, 'applied_at', a.created_at,
                                'rejection_message', a.rejection_message,
                                'answers', (select jsonb_agg(jsonb_build_object('question', q.prompt, 'text', aa.answer_text, 'option', aa.answer_option))
                                            from public.application_answers aa join public.job_questions q on q.id = aa.question_id
                                            where aa.application_id = a.id),
                                'history', (select jsonb_agg(jsonb_build_object('status', ev.to_status, 'at', ev.created_at) order by ev.created_at)
                                            from public.application_events ev where ev.application_id = a.id)))
                              from public.applications a join public.jobs j on j.id = a.job_id join public.companies co on co.id = j.company_id
                              where a.candidate_id = (select auth.uid())), '[]'::jsonb),
    'company_membership', (select jsonb_build_object('company', c.name, 'role', m.member_role, 'since', m.created_at)
                           from public.company_members m join public.companies c on c.id = m.company_id
                           where m.user_id = (select auth.uid())),
    'saved_jobs', coalesce((select jsonb_agg(jsonb_build_object('job', j.title, 'saved_at', s.created_at))
                            from public.saved_jobs s join public.jobs j on j.id = s.job_id
                            where s.user_id = (select auth.uid())), '[]'::jsonb),
    'posts', coalesce((select jsonb_agg(jsonb_build_object('title', p.title, 'body', p.body, 'status', p.status, 'created_at', p.created_at))
                       from public.posts p where p.author_id = (select auth.uid())), '[]'::jsonb),
    'saved_posts', coalesce((select jsonb_agg(jsonb_build_object('post', p.title, 'saved_at', s.created_at))
                             from public.saved_posts s join public.posts p on p.id = s.post_id
                             where s.user_id = (select auth.uid())), '[]'::jsonb),
    'saved_companies', coalesce((select jsonb_agg(jsonb_build_object('company', c.name, 'saved_at', s.created_at))
                                 from public.saved_companies s join public.companies c on c.id = s.company_id
                                 where s.user_id = (select auth.uid())), '[]'::jsonb),
    'external_applications', coalesce((select jsonb_agg(jsonb_build_object('job', j.title, 'company', co.name, 'applied_at', x.created_at, 'stage', x.stage,
                                         'history', (select coalesce(jsonb_agg(jsonb_build_object('stage', ev.stage, 'at', ev.created_at) order by ev.created_at), '[]'::jsonb)
                                                     from public.external_application_events ev where ev.candidate_id = x.candidate_id and ev.job_id = x.job_id)))
                                       from public.external_applications x join public.jobs j on j.id = x.job_id
                                       join public.companies co on co.id = j.company_id
                                       where x.candidate_id = (select auth.uid())), '[]'::jsonb),
    'notifications', coalesce((select jsonb_agg(jsonb_build_object('kind', n.kind, 'data', n.data, 'at', n.created_at, 'read_at', n.read_at))
                               from public.notifications n where n.user_id = (select auth.uid())), '[]'::jsonb),
    'reports', coalesce((select jsonb_agg(jsonb_build_object('job_id', r.job_id, 'reason', r.reason, 'at', r.created_at))
                         from public.job_reports r where r.reporter_id = (select auth.uid())), '[]'::jsonb)
  );
$$;
