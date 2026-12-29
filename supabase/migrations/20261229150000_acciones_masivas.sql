-- Acciones masivas sobre postulantes: mover de etapa, descartar con la misma devolución y escribir a varios
-- a la vez (hasta 50 por tanda), más lo que hace falta para que no se dispare el gasto de emails.
--
-- 1) Los emails de cambio de etapa (plantilla `application_status`) quedan APAGADOS con una bandera en la base
--    (`app_flags.status_emails`). Mientras esté apagada nadie recibe email por preseleccionar, pasar a entrevista,
--    contratar, descartar, finalizar la búsqueda ni eliminar una oferta; la persona se entera por la campana y ve
--    la devolución en Mis postulaciones. Para prenderlos cuando esto genere ingresos (sin migración ni publicar):
--      update public.app_flags set enabled = true where name = 'status_emails';
--    Al apagarla de nuevo, los pendientes no salen. Los emails que no se guardaron nunca aparecen después.
-- 2) Tampoco salen los emails automáticos de todos los días: el aviso a la candidata a los 14 días sin novedades
--    (`application_slow`), el recordatorio a la empresa a los 7 días (`recruiter_reminder`) y el resumen diario de
--    postulaciones nuevas (`recruiter_digest`). Van con una segunda bandera, `scheduled_emails`, también apagada:
--      update public.app_flags set enabled = true where name = 'scheduled_emails';
--    Con la bandera apagada el mantenimiento diario sigue marcando a quién le tocaba, así que al prenderla no sale
--    lo atrasado. Quedan los de cuenta (los manda Supabase Auth), la invitación de equipo y el aviso de mensaje nuevo.
-- 3) Los mensajes que se mandan con «Escribir» a varias personas a la vez no mandan email: se ven en el sitio. Y el
--    aviso por email de una conversación nueva con alguien que se postuló a tu empresa (escrita de a uno) sale
--    después de los normales y de a 40 por cada 24 horas en todo el sitio: el plan gratis de Resend permite 100 por
--    día y los comparten los códigos de ingreso.
-- 4) Escribirle a quien se postuló a una oferta de tu empresa deja de contar en el tope de 20 conversaciones
--    nuevas por día. El tope de 60 mensajes por hora no cambia.
--
-- Ninguna firma cambia: el código que hoy está en producción sigue andando con esta migración.

-- ---------------------------------------------------------------------------
-- Banderas en la base (las de TypeScript no frenan lo que se encola dentro de la base)
-- ---------------------------------------------------------------------------

create table public.app_flags (
  name text primary key check (name ~ '^[a-z_]{1,40}$'),
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
comment on table public.app_flags is
  'Banderas de la aplicación que se cambian sin publicar. Solo las lee la base. status_emails: emails de cambio de etapa (application_status). scheduled_emails: avisos automáticos diarios (application_slow, recruiter_reminder, recruiter_digest).';

alter table public.app_flags enable row level security;
revoke all on public.app_flags from anon, authenticated;
grant all on public.app_flags to service_role;

insert into public.app_flags (name, enabled) values ('status_emails', false), ('scheduled_emails', false);

/** ¿Está prendida la bandera? Si la fila no existe, está apagada. Interna: no la llama nadie desde afuera. */
create or replace function public.flag_enabled(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select f.enabled from public.app_flags f where f.name = p_name), false);
$$;
revoke execute on function public.flag_enabled(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Cola de emails: bandera, marca de masivo, prioridad y tope diario
-- ---------------------------------------------------------------------------

alter table public.email_outbox add column bulk boolean not null default false;
comment on column public.email_outbox.bulk is 'Sale después de los normales y con tope diario: avisos de conversaciones nuevas con postulantes propios y, si se prende la bandera de etapa, los de acciones masivas.';
create index email_outbox_bulk_sent_idx on public.email_outbox (sent_at) where bulk and status = 'sent';

-- Encola desde otras funciones. Con la bandera apagada no guarda los emails de cambio de etapa (`status_emails`) ni los
-- automáticos de todos los días (`scheduled_emails`): así no queda un dato personal guardado para nada ni salen viejos
-- al prenderla. La marca `pistaklero.bulk` (variable local de la transacción, igual que `pistaklero.system`) vale
-- 'on' dentro de una acción masiva (un mensaje escrito en masa no manda email) y 'cap' en el aviso de una
-- conversación nueva con un postulante propio; ambas dejan el email como masivo (después de los normales, con tope).
create or replace function public.enqueue_email(
  p_to_email text,
  p_to_user_id uuid,
  p_template text,
  p_locale public.app_locale,
  p_payload jsonb,
  p_dedupe_key text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_marker text := coalesce(current_setting('pistaklero.bulk', true), '');
begin
  if p_template = 'application_status' and not public.flag_enabled('status_emails') then
    return;
  end if;
  if p_template in ('application_slow', 'recruiter_reminder', 'recruiter_digest') and not public.flag_enabled('scheduled_emails') then
    return;
  end if;
  -- Un mensaje escrito a varias personas a la vez no manda email: cada una lo ve en el sitio.
  if p_template = 'new_message' and v_marker = 'on' then
    return;
  end if;
  insert into public.email_outbox (to_email, to_user_id, template, locale, payload, dedupe_key, bulk)
  values (
    p_to_email, p_to_user_id, p_template, p_locale, coalesce(p_payload, '{}'::jsonb), p_dedupe_key,
    v_marker in ('on', 'cap')
  )
  on conflict (dedupe_key) do nothing;
end;
$$;
revoke execute on function public.enqueue_email(text, uuid, text, public.app_locale, jsonb, text) from public, anon, authenticated;
grant execute on function public.enqueue_email(text, uuid, text, public.app_locale, jsonb, text) to service_role;

-- Toma un lote para enviar. SKIP LOCKED: dos envíos en paralelo nunca toman el mismo email. Si el envío se corta
-- a mitad de camino, el email vuelve a quedar disponible en 10 minutos.
--   · Bandera apagada: los de cambio de etapa pendientes se borran (la persona ya tiene el aviso en la campana) y,
--     con `scheduled_emails` apagada, también los automáticos de todos los días.
--   · Los masivos vencidos se borran: más de 48 horas sin poder salir (así una empresa con mucha cola no hace esperar
--     días a las demás), cuenta eliminada, aviso de mensaje de alguien que apagó los emails o, si algún día se
--     prenden los de etapa, una postulación que ya cambió de etapa.
--   · Primero los normales; los masivos, hasta 40 en 24 horas (enviados + en curso), con un candado para que dos
--     envíos a la par no se pasen del tope. Los que no entran siguen pendientes, sin gastar intentos.
create or replace function public.claim_email_batch(p_limit int)
returns setof public.email_outbox
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit int := least(greatest(p_limit, 1), 100);
  v_normal bigint[];
  v_bulk bigint[];
  v_used int;
  v_room int;
begin
  perform pg_advisory_xact_lock(hashtextextended('pistaklero.claim_email_batch', 0));

  if not public.flag_enabled('status_emails') then
    delete from public.email_outbox o
    where o.template = 'application_status' and o.status = 'pending' and o.next_attempt_at <= now();
  end if;
  if not public.flag_enabled('scheduled_emails') then
    delete from public.email_outbox o
    where o.template in ('application_slow', 'recruiter_reminder', 'recruiter_digest')
      and o.status = 'pending' and o.next_attempt_at <= now();
  end if;

  delete from public.email_outbox o
  where o.bulk and o.status = 'pending' and o.next_attempt_at <= now()
    and (
      o.created_at < now() - interval '48 hours'
      or o.to_user_id is null
      or (o.template = 'new_message' and exists (
        select 1 from public.profiles p where p.id = o.to_user_id and not p.email_notifications
      ))
      or (o.template = 'application_status' and not exists (
        select 1 from public.applications a
        where 'status:' || a.id::text || ':' || a.status::text = o.dedupe_key
      ))
    );

  select array_agg(s.id) into v_normal from (
    select e.id from public.email_outbox e
    where e.status = 'pending' and e.next_attempt_at <= now() and not e.bulk
    order by e.id
    limit v_limit
    for update skip locked
  ) s;

  select count(*) into v_used from public.email_outbox o
  where o.bulk and (
    (o.status = 'sent' and o.sent_at > now() - interval '24 hours')
    or (o.status = 'pending' and o.attempts > 0 and o.next_attempt_at > now())
  );
  v_room := least(greatest(40 - v_used, 0), v_limit - coalesce(cardinality(v_normal), 0));
  if v_room > 0 then
    select array_agg(s.id) into v_bulk from (
      select e.id from public.email_outbox e
      where e.status = 'pending' and e.next_attempt_at <= now() and e.bulk
      order by e.id
      limit v_room
      for update skip locked
    ) s;
  end if;

  return query
  update public.email_outbox o
  set attempts = o.attempts + 1,
      next_attempt_at = now() + interval '10 minutes'
  where o.id = any (coalesce(v_normal, '{}'::bigint[]) || coalesce(v_bulk, '{}'::bigint[]))
  returning o.*;
end;
$$;
revoke execute on function public.claim_email_batch(int) from public, anon, authenticated;
grant execute on function public.claim_email_batch(int) to service_role;

-- ---------------------------------------------------------------------------
-- Mensajes: el tope de 20 conversaciones nuevas por día deja de contar a los postulantes de la propia empresa
-- ---------------------------------------------------------------------------

/**
 * ¿Esta persona se postuló alguna vez a una oferta de esa empresa (aunque después se haya retirado)?
 * Va en un solo sentido, de empresa a postulante: no se reutiliza `users_share_application`, que es simétrica.
 * No vale para una empresa suspendida ni si la candidata la bloqueó: ahí rige el tope de siempre.
 * Interna: expuesta, revelaría quién se postuló a dónde.
 */
create or replace function public.applied_to_company(p_candidate uuid, p_company uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_company is not null and exists (
    select 1 from public.applications a
    join public.jobs j on j.id = a.job_id
    join public.companies c on c.id = j.company_id
    where a.candidate_id = p_candidate and j.company_id = p_company and c.status = 'active'
      and not exists (
        select 1 from public.candidate_blocked_companies b where b.candidate_id = p_candidate and b.company_id = p_company
      )
  );
$$;
revoke execute on function public.applied_to_company(uuid, uuid) from public, anon, authenticated;

create index if not exists conversations_started_by_idx on public.conversations (started_by, created_at);

create or replace function public.start_conversation(p_recipient uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_company uuid := public.my_company_id();
  v_key text;
  v_id uuid;
  v_new boolean := false;
  v_bulk text;
begin
  if v_me is null or not public.can_message(v_me, p_recipient) then
    raise exception 'not_available' using errcode = 'P0001';
  end if;
  v_key := least(v_me::text, p_recipient::text) || ':' || greatest(v_me::text, p_recipient::text);
  select id into v_id from public.conversations where pair_key = v_key;

  if v_id is null then
    v_new := true;
    -- 20 conversaciones nuevas por día con desconocidos; las de quienes se postularon a tu empresa no cuentan.
    if not public.applied_to_company(p_recipient, v_company)
       and (
         select count(*) from public.conversations c
         where c.started_by = v_me and c.created_at > now() - interval '1 day'
           and not exists (
             select 1 from public.conversation_members m
             where m.conversation_id = c.id and m.user_id <> v_me and public.applied_to_company(m.user_id, v_company)
           )
       ) >= 20 then
      raise exception 'rate_limited' using errcode = 'P0001';
    end if;
    insert into public.conversations (pair_key, started_by) values (v_key, v_me) returning id into v_id;
    insert into public.conversation_members (conversation_id, user_id, state) values
      (v_id, v_me, 'accepted'),
      (v_id, p_recipient, case when public.users_share_application(v_me, p_recipient) then 'accepted' else 'request' end::public.conversation_state);
  end if;

  -- Sin el tope de 20 para los postulantes propios, el aviso por email de una conversación nueva con uno de ellos,
  -- escrita de a uno, entra en el cupo de los masivos (marca 'cap'): si no, escribir de a uno esquivaría el tope de
  -- emails. Dentro de una acción masiva ('on') no hay email.
  v_bulk := coalesce(current_setting('pistaklero.bulk', true), '');
  if v_new and v_bulk <> 'on' and public.applied_to_company(p_recipient, v_company) then
    perform set_config('pistaklero.bulk', 'cap', true);
    perform public.post_message(v_id, p_body);
    perform set_config('pistaklero.bulk', v_bulk, true);
  else
    perform public.post_message(v_id, p_body);
  end if;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Acciones masivas
-- ---------------------------------------------------------------------------

/**
 * Validación común de las tres acciones: entre 1 y 50 ids sin repetir y una oferta de la empresa de quien llama
 * (no eliminada, no externa, empresa activa). Todo lo que no cumple devuelve `not_found`, sin decir por qué.
 * Devuelve los ids ordenados: recorrerlos siempre en el mismo orden evita bloqueos cruzados entre dos personas
 * del equipo. Interna.
 */
create or replace function public.bulk_check(p_job_id uuid, p_application_ids uuid[])
returns uuid[]
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.my_company_id() is null or not exists (
    select 1 from public.jobs j join public.companies c on c.id = j.company_id
    where j.id = p_job_id and j.company_id = public.my_company_id()
      and j.deleted_at is null and not j.external_employer and c.status = 'active'
  ) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if p_application_ids is null or cardinality(p_application_ids) not between 1 and 50
     or array_position(p_application_ids, null) is not null
     or cardinality(p_application_ids) <> (select count(distinct x) from unnest(p_application_ids) x) then
    raise exception 'invalid_selection' using errcode = 'P0001';
  end if;
  return (select array_agg(x order by x) from unnest(p_application_ids) x);
end;
$$;
revoke execute on function public.bulk_check(uuid, uuid[]) from public, anon, authenticated;

/** Mover a Preseleccionada o Entrevista. Cada persona por separado: si a una no se puede, las demás siguen. */
create or replace function public.bulk_change_application_status(
  p_job_id uuid,
  p_application_ids uuid[],
  p_to public.application_status
)
returns table (application_id uuid, result text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
  v_id uuid;
begin
  if p_to is null or p_to not in ('shortlisted', 'interview') then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  v_ids := public.bulk_check(p_job_id, p_application_ids);
  perform set_config('pistaklero.bulk', 'on', true);
  foreach v_id in array v_ids loop
    application_id := v_id;
    if not exists (select 1 from public.applications a where a.id = v_id and a.job_id = p_job_id) then
      result := 'not_found';
    else
      begin
        perform public.change_application_status(v_id, p_to);
        result := 'ok';
      exception when sqlstate 'P0001' then
        result := case sqlerrm when 'invalid_transition' then 'invalid_transition' else 'unavailable' end;
      end;
    end if;
    return next;
  end loop;
  perform set_config('pistaklero.bulk', 'off', true);
end;
$$;
revoke execute on function public.bulk_change_application_status(uuid, uuid[], public.application_status) from public, anon;
grant execute on function public.bulk_change_application_status(uuid, uuid[], public.application_status) to authenticated;

/** Descartar con la misma devolución (qué se priorizó y mensaje). Se valida una vez, antes de tocar a nadie. */
create or replace function public.bulk_reject_applications(
  p_job_id uuid,
  p_application_ids uuid[],
  p_message text,
  p_skills text[],
  p_criteria text[]
)
returns table (application_id uuid, result text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
  v_id uuid;
  v_error text := public.feedback_error(p_skills, p_criteria);
begin
  v_ids := public.bulk_check(p_job_id, p_application_ids);
  if v_error is not null then
    raise exception '%', v_error using errcode = 'P0001';
  end if;
  if char_length(nullif(trim(coalesce(p_message, '')), '')) > 1000 then
    raise exception 'message_too_long' using errcode = 'P0001';
  end if;
  perform set_config('pistaklero.bulk', 'on', true);
  foreach v_id in array v_ids loop
    application_id := v_id;
    if not exists (select 1 from public.applications a where a.id = v_id and a.job_id = p_job_id) then
      result := 'not_found';
    else
      begin
        perform public.reject_application(v_id, p_message, p_skills, p_criteria);
        result := 'ok';
      exception when sqlstate 'P0001' then
        result := case sqlerrm when 'invalid_transition' then 'invalid_transition' else 'unavailable' end;
      end;
    end if;
    return next;
  end loop;
  perform set_config('pistaklero.bulk', 'off', true);
end;
$$;
revoke execute on function public.bulk_reject_applications(uuid, uuid[], text, text[], text[]) from public, anon;
grant execute on function public.bulk_reject_applications(uuid, uuid[], text, text[], text[]) to authenticated;

/**
 * Escribirle el mismo mensaje, en privado, a cada postulante. Se saltean las postulaciones cerradas, las de quien
 * bloqueó a la empresa y lo que `start_conversation` no deje (bloqueos entre personas, solicitud vieja sin aceptar,
 * tope de mensajes). Repetir el mismo pedido no duplica: si esta cuenta ya mandó el mismo texto a esa conversación
 * en los últimos 10 minutos, cuenta como enviado.
 */
create or replace function public.bulk_message_applicants(
  p_job_id uuid,
  p_application_ids uuid[],
  p_body text
)
returns table (application_id uuid, result text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_company uuid := public.my_company_id();
  v_body text := btrim(coalesce(p_body, ''));
  v_ids uuid[];
  v_id uuid;
  v_candidate uuid;
  v_status public.application_status;
  v_key text;
begin
  v_ids := public.bulk_check(p_job_id, p_application_ids);
  if char_length(v_body) not between 1 and 2000 then
    raise exception 'invalid_body' using errcode = 'P0001';
  end if;
  -- Un solo envío masivo a la vez por cuenta: así dos pedidos repetidos no se pisan al comprobar duplicados.
  perform pg_advisory_xact_lock(hashtextextended('pistaklero.bulk_message:' || v_me::text, 0));
  perform set_config('pistaklero.bulk', 'on', true);
  foreach v_id in array v_ids loop
    application_id := v_id;
    select a.candidate_id, a.status into v_candidate, v_status
    from public.applications a where a.id = v_id and a.job_id = p_job_id;
    if not found then
      result := 'not_found';
    elsif v_status in ('hired', 'rejected', 'no_response', 'withdrawn', 'job_closed') then
      result := 'closed';
    elsif exists (
      select 1 from public.candidate_blocked_companies b where b.candidate_id = v_candidate and b.company_id = v_company
    ) then
      result := 'unavailable';
    else
      v_key := least(v_me::text, v_candidate::text) || ':' || greatest(v_me::text, v_candidate::text);
      if exists (
        select 1 from public.messages m join public.conversations c on c.id = m.conversation_id
        where c.pair_key = v_key and m.sender_id = v_me and m.body = v_body and m.created_at > now() - interval '10 minutes'
      ) then
        result := 'ok';
      else
        begin
          perform public.start_conversation(v_candidate, v_body);
          result := 'ok';
        exception
          when sqlstate 'P0001' then
            result := case sqlerrm when 'rate_limited' then 'rate_limited' else 'unavailable' end;
          when unique_violation then
            -- La persona abrió esa misma conversación en este instante: se saltea y las demás siguen.
            result := 'unavailable';
        end;
      end if;
    end if;
    return next;
  end loop;
  perform set_config('pistaklero.bulk', 'off', true);
end;
$$;
revoke execute on function public.bulk_message_applicants(uuid, uuid[], text) from public, anon;
grant execute on function public.bulk_message_applicants(uuid, uuid[], text) to authenticated;
