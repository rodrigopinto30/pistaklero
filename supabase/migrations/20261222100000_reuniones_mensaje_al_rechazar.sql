-- Reuniones con invitación: al rechazar, la persona puede dejarle un mensaje (opcional) a quien la invitó.
--
-- El texto vive en una sola columna de la invitación y solo existe mientras la invitación está rechazada: si la persona
-- vuelve a aceptar, o la empresa cambia el horario y se le pide otra respuesta, o se cancela, el mensaje se borra (no
-- queda un motivo viejo colgado de otra situación). Lo lee únicamente quien organizó (la política de lectura ya existente
-- de meeting_invitations); la persona invitada no tiene cómo leer la tabla. El aviso a la empresa no copia el texto: solo
-- dice que hay un mensaje, así el dato personal queda en un único lugar.

alter table public.meeting_invitations
  add column response_message text,
  add constraint meeting_invitations_response_message check (response_message is null or char_length(response_message) <= 500),
  add constraint meeting_invitations_response_message_declined check (response_message is null or status = 'declined');

-- La regla vale para cualquier camino que cambie el estado (la función de abajo y los disparadores de cambio de horario o cierre).
create function public.meeting_invitations_clear_response_message()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status <> 'declined' then
    new.response_message := null;
  end if;
  return new;
end;
$$;

revoke execute on function public.meeting_invitations_clear_response_message() from public, anon, authenticated;

create trigger meeting_invitations_clear_response_message
  before update of status on public.meeting_invitations
  for each row execute function public.meeting_invitations_clear_response_message();

-- La firma cambia (un parámetro más): se borra la vieja para que no queden dos.
drop function public.respond_to_invitation(uuid, boolean);

create function public.respond_to_invitation(p_invitation uuid, p_accept boolean, p_message text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_inv public.meeting_invitations;
  v_event public.calendar_events;
  v_new public.meeting_invitation_status := case when p_accept then 'accepted' else 'declined' end;
  -- Solo al rechazar; sin saltos de línea de Windows ni espacios o renglones vacíos en las puntas. Vacío es lo mismo que
  -- no escribir nada.
  v_message text := case when p_accept then null
                         else nullif(btrim(replace(coalesce(p_message, ''), E'\r\n', E'\n'), E' \t\r\n'), '') end;
begin
  if v_user is null or p_accept is null or public.is_suspended(v_user) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if char_length(v_message) > 500 then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  -- Con bloqueo de fila: dos clics a la par no mandan dos avisos.
  select * into v_inv from public.meeting_invitations where id = p_invitation and invitee_id = v_user for update;
  -- Una invitación que ya no corresponde (cancelada, bloqueo, postulación cerrada, quien organizaba ya no está en la
  -- empresa…) es, para esta persona, una que no existe: no se revela por qué.
  if not found
     or v_inv.status = 'cancelled'
     or v_inv.event_id is null
     or not public.meeting_relation_ok(v_inv.organizer_id, v_inv.invitee_id, v_inv.application_id, public.meeting_kept_statuses()) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  select * into v_event from public.calendar_events where id = v_inv.event_id;
  if v_event.starts_at <= now() then
    raise exception 'expired' using errcode = 'P0001';
  end if;
  -- Sin cambios: no se avisa dos veces (ni se reescribe el mensaje).
  if v_inv.status = v_new then
    return;
  end if;

  update public.meeting_invitations
  set status = v_new, responded_at = now(), response_message = v_message
  where id = v_inv.id;
  -- Los cambios de opinión mientras el aviso sigue sin leer se juntan en uno solo (y dicen lo último).
  perform public.notify(v_inv.organizer_id, 'meeting_response',
    jsonb_build_object('invitee', v_inv.invitee_name, 'accepted', p_accept, 'title', left(v_event.title, 120),
                       'has_message', v_message is not null),
    'meeting_response:' || v_inv.id::text);
end;
$$;

revoke execute on function public.respond_to_invitation(uuid, boolean, text) from public, anon;
grant execute on function public.respond_to_invitation(uuid, boolean, text) to authenticated;
