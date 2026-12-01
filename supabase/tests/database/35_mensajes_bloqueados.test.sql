begin;
\ir ../support/helpers.inc

select plan(9);

-- Ana tiene una conversación con Beto y una solicitud de Ciro (sin leer).
select tests.create_profile('ana@bloqueados.pgtap.test', 'candidate') as ana \gset
select tests.create_profile('beto@bloqueados.pgtap.test', 'candidate') as beto \gset
select tests.create_profile('ciro@bloqueados.pgtap.test', 'candidate') as ciro \gset
insert into public.conversations (pair_key, started_by) values (least(:'ana', :'beto') || ':' || greatest(:'ana', :'beto'), :'beto') returning id as conv \gset
insert into public.conversation_members (conversation_id, user_id, state) values (:'conv', :'ana', 'accepted'), (:'conv', :'beto', 'accepted');
insert into public.conversations (pair_key, started_by) values (least(:'ana', :'ciro') || ':' || greatest(:'ana', :'ciro'), :'ciro') returning id as req \gset
insert into public.conversation_members (conversation_id, user_id, state) values (:'req', :'ana', 'request'), (:'req', :'ciro', 'accepted');
insert into public.messages (conversation_id, sender_id, body) values (:'conv', :'beto', 'Hola Ana'), (:'req', :'ciro', 'Comprá ya');

select tests.authenticate_as(:'ana');
select is(public.unread_messages_count(), 2, 'un mensaje sin leer y una solicitud');
select is((select count(*)::int from public.my_conversations('blocked')), 0, 'todavía no bloqueó a nadie');

-- Bloquea la solicitud de Ciro: sale de Solicitudes y del contador, y queda en Bloqueados.
select public.block_user(:'ciro');
select is((select count(*)::int from public.my_conversations('requests')), 0, 'la solicitud bloqueada sale de Solicitudes');
select is(public.unread_messages_count(), 1, 'y deja de contar en el ícono');
select is((select array_agg(id) from public.my_conversations('blocked')), array[:'req'::uuid], 'queda en Bloqueados para desbloquearla');

-- Bloquea a Beto también.
select public.block_user(:'beto');
select is(public.unread_messages_count(), 0, 'nada bloqueado suma en el ícono');
select is((select count(*)::int from public.my_conversations('blocked')), 2, 'los dos en Bloqueados');

-- Desbloquear a Ciro lo devuelve a Solicitudes.
select public.unblock_user(:'ciro');
select is((select array_agg(id) from public.my_conversations('requests')), array[:'req'::uuid], 'desbloqueada, vuelve a Solicitudes');
reset role;

-- Beto no ve una caja de bloqueados ajena: para él, Ana no lo bloqueó a él "en su lista".
select tests.authenticate_as(:'beto');
select is((select count(*)::int from public.my_conversations('blocked')), 0, 'quien fue bloqueado no ve nada en Bloqueados');
reset role;

select * from finish();
rollback;
