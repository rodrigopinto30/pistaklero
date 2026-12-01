-- Bloqueos en Mensajes:
--   * Una caja "bloqueados" con las conversaciones de las personas que bloqueé, para desbloquearlas
--     sin tener que acordarse de dónde estaban (antes desaparecían de todas las listas).
--   * El número del ícono de mensajes ya no cuenta conversaciones bloqueadas (en ninguno de los dos
--     sentidos): bloquear una solicitud dejaba "1" para siempre, sin nada que leer.

/** Mis conversaciones: 'inbox' (aceptadas), 'requests' (solicitudes recibidas) o 'blocked' (las que bloqueé). */
create or replace function public.my_conversations(p_box text default 'inbox')
returns table (
  id uuid, other_id uuid, other_name text, other_avatar text, other_subtitle text,
  last_body text, last_sender uuid, last_message_at timestamptz, unread integer, waiting boolean,
  other_delivered_at timestamptz, other_read_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select cv.id, other.user_id, contact.full_name, contact.avatar_path, contact.subtitle,
    left(last.body, 140), last.sender_id, cv.last_message_at,
    (select count(*)::int from public.messages msg
      where msg.conversation_id = cv.id and msg.sender_id <> (select auth.uid())
        and msg.created_at > coalesce(me.last_read_at, '-infinity'::timestamptz)),
    other.state <> 'accepted',
    greatest(pr.messages_checked_at, case when other.state = 'accepted' then other.last_read_at end),
    case when other.state = 'accepted' then other.last_read_at end
  from public.conversation_members me
  join public.conversations cv on cv.id = me.conversation_id
  join public.conversation_members other on other.conversation_id = cv.id and other.user_id <> me.user_id
  join public.profiles pr on pr.id = other.user_id
  cross join lateral public.message_contact(other.user_id) contact
  left join lateral (
    select msg.body, msg.sender_id from public.messages msg where msg.conversation_id = cv.id order by msg.created_at desc limit 1
  ) last on true
  where me.user_id = (select auth.uid())
    and case p_box
      when 'blocked' then me.state <> 'ignored'
        and exists (select 1 from public.user_blocks b where b.blocker_id = me.user_id and b.blocked_id = other.user_id)
      when 'requests' then me.state = 'request' and not public.users_blocked(me.user_id, other.user_id)
      else me.state = 'accepted' and not public.users_blocked(me.user_id, other.user_id)
    end
  order by cv.last_message_at desc
  limit 100;
$$;

/** Cuántos mensajes sin leer (más las solicitudes) tengo, sin contar conversaciones bloqueadas. */
create or replace function public.unread_messages_count()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select (
    select count(*)::int from public.conversation_members me
    join public.conversation_members other on other.conversation_id = me.conversation_id and other.user_id <> me.user_id
    join public.messages msg on msg.conversation_id = me.conversation_id
    where me.user_id = (select auth.uid()) and me.state = 'accepted'
      and not public.users_blocked(me.user_id, other.user_id)
      and msg.sender_id <> me.user_id and msg.created_at > coalesce(me.last_read_at, '-infinity'::timestamptz)
  ) + (
    select count(*)::int from public.conversation_members me
    join public.conversation_members other on other.conversation_id = me.conversation_id and other.user_id <> me.user_id
    where me.user_id = (select auth.uid()) and me.state = 'request'
      and not public.users_blocked(me.user_id, other.user_id)
  );
$$;
