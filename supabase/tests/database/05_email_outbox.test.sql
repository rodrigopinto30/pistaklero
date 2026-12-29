begin;
\ir ../support/helpers.inc

select plan(36);

select tests.create_profile('ana@pgtap.test', 'candidate') as ana \gset

-- Nadie desde el cliente accede a la cola
select tests.authenticate_as(:'ana');
select throws_ok('select * from public.email_outbox', '42501', null, 'un usuario no puede leer la cola de emails');
select throws_ok($$select public.enqueue_email('x@pgtap.test', null, 'spam', 'es', '{}')$$, '42501', null, 'un usuario no puede encolar emails');
select throws_ok('select * from public.claim_email_batch(10)', '42501', null, 'un usuario no puede tomar emails para enviar');
reset role;

-- El sistema encola sin duplicar
select public.enqueue_email('ana@pgtap.test', :'ana', 'team_invitation', 'es', '{"a":1}', 'pgtap:uno');
select public.enqueue_email('ana@pgtap.test', :'ana', 'team_invitation', 'es', '{"a":2}', 'pgtap:uno');
select is((select count(*)::int from public.email_outbox where dedupe_key = 'pgtap:uno'), 1, 'la misma clave no se encola dos veces');

-- Tomar un lote
select is((select count(*)::int from public.claim_email_batch(100) where dedupe_key = 'pgtap:uno'), 1, 'el lote incluye el email pendiente');
select is((select attempts from public.email_outbox where dedupe_key = 'pgtap:uno'), 1, 'cuenta el intento');
select is((select count(*)::int from public.claim_email_batch(100) where dedupe_key = 'pgtap:uno'), 0, 'un email tomado no se vuelve a tomar enseguida');

-- Emails de cambio de etapa: la bandera de la base los apaga (la migración la deja apagada).
select public.enqueue_email('ana@pgtap.test', :'ana', 'application_status', 'es', '{}', 'status:pgtap:uno');
select is((select count(*)::int from public.email_outbox where dedupe_key = 'status:pgtap:uno'), 0, 'con la bandera apagada no se guarda un email de etapa');
select public.enqueue_email('ana@pgtap.test', :'ana', 'new_message', 'es', '{}', 'pgtap:demora');
select is((select count(*)::int from public.email_outbox where dedupe_key = 'pgtap:demora'), 1, 'pero los demás emails se encolan igual');
update public.app_flags set enabled = true where name = 'status_emails';
select public.enqueue_email('ana@pgtap.test', :'ana', 'application_status', 'es', '{}', 'status:pgtap:dos');
select is((select count(*)::int from public.email_outbox where dedupe_key = 'status:pgtap:dos'), 1, 'prendida, el email de etapa se encola');
update public.app_flags set enabled = false where name = 'status_emails';
select is((select count(*)::int from public.claim_email_batch(100) where dedupe_key = 'status:pgtap:dos'), 0, 'apagada otra vez, el pendiente no sale');
select is((select count(*)::int from public.email_outbox where dedupe_key = 'status:pgtap:dos'), 0, 'y se borra');
delete from public.app_flags where name = 'status_emails';
select public.enqueue_email('ana@pgtap.test', :'ana', 'application_status', 'es', '{}', 'status:pgtap:tres');
select is((select count(*)::int from public.email_outbox where dedupe_key = 'status:pgtap:tres'), 0, 'si la fila de la bandera no existe, se comporta como apagada');
insert into public.app_flags (name, enabled) values ('status_emails', false);

-- Emails automáticos de todos los días (aviso de 14 días, recordatorio y resumen): los apaga `scheduled_emails`.
select is((select enabled from public.app_flags where name = 'scheduled_emails'), false, 'la migración deja apagada la bandera de los emails automáticos');
select public.enqueue_email('ana@pgtap.test', :'ana', 'application_slow', 'es', '{}', 'auto:lento');
select public.enqueue_email('ana@pgtap.test', :'ana', 'recruiter_reminder', 'es', '{}', 'auto:recordatorio');
select public.enqueue_email('ana@pgtap.test', :'ana', 'recruiter_digest', 'es', '{}', 'auto:resumen');
select is((select count(*)::int from public.email_outbox where dedupe_key like 'auto:%'), 0, 'con la bandera apagada no se guarda ninguno de los tres');
update public.app_flags set enabled = true where name = 'scheduled_emails';
select public.enqueue_email('ana@pgtap.test', :'ana', 'application_slow', 'es', '{}', 'auto:lento');
select public.enqueue_email('ana@pgtap.test', :'ana', 'recruiter_reminder', 'es', '{}', 'auto:recordatorio');
select public.enqueue_email('ana@pgtap.test', :'ana', 'recruiter_digest', 'es', '{}', 'auto:resumen');
select is((select count(*)::int from public.email_outbox where dedupe_key like 'auto:%'), 3, 'prendida, se guardan los tres');
update public.app_flags set enabled = false where name = 'scheduled_emails';
select is((select count(*)::int from public.claim_email_batch(100) where dedupe_key like 'auto:%'), 0, 'apagada otra vez, los pendientes no salen');
select is((select count(*)::int from public.email_outbox where dedupe_key like 'auto:%'), 0, 'y se borran');

-- Un mensaje escrito en una acción masiva no manda email; si se prende la bandera de etapa, esos sí van como masivos.
select set_config('pistaklero.bulk', 'on', true);
select public.enqueue_email('ana@pgtap.test', :'ana', 'new_message', 'es', '{}', 'enmasa:mensaje');
update public.app_flags set enabled = true where name = 'status_emails';
select public.enqueue_email('ana@pgtap.test', :'ana', 'application_status', 'es', '{}', 'enmasa:etapa');
update public.app_flags set enabled = false where name = 'status_emails';
select set_config('pistaklero.bulk', 'off', true);
select is((select count(*)::int from public.email_outbox where dedupe_key = 'enmasa:mensaje'), 0, 'un mensaje escrito en una acción masiva no se encola');
select is((select bulk from public.email_outbox where dedupe_key = 'enmasa:etapa'), true, 'un email de etapa de una acción masiva (con su bandera prendida) queda como masivo');

-- Nadie desde afuera toca las banderas ni las funciones internas.
select tests.authenticate_as(:'ana');
select throws_ok('select * from public.app_flags', '42501', null, 'una cuenta no lee las banderas');
select throws_ok($$update public.app_flags set enabled = true where name = 'status_emails'$$, '42501', null, 'ni las cambia');
select throws_ok($$select public.flag_enabled('status_emails')$$, '42501', null, 'ni llama a flag_enabled');
reset role;

-- Prioridad y tope de los masivos: los normales van primero y de los masivos salen 40 por cada 24 horas.
delete from public.email_outbox;
select set_config('pistaklero.bulk', 'cap', true);
select public.enqueue_email('ana@pgtap.test', :'ana', 'new_message', 'es', '{}', 'masivo:' || g) from generate_series(1, 60) g;
select set_config('pistaklero.bulk', 'off', true);
select public.enqueue_email('ana@pgtap.test', :'ana', 'team_invitation', 'es', '{}', 'normal:uno');
select is((select count(*)::int from public.email_outbox where bulk), 60, 'los emails encolados dentro de una acción masiva quedan marcados');
select is((select bulk from public.email_outbox where dedupe_key = 'normal:uno'), false, 'y el normal no');
create temp table lote1 as select * from public.claim_email_batch(100);
select ok(exists (select 1 from lote1 where dedupe_key = 'normal:uno'), 'el normal sale en el primer lote, aunque los masivos se encolaron antes');
select is((select count(*)::int from lote1 where bulk), 40, 'y de los masivos salen 40, no los 60');
select is((select count(*)::int from public.email_outbox where bulk and status = 'pending' and attempts = 0), 20, 'los otros 20 siguen pendientes, sin gastar intentos');
select is((select count(*)::int from public.claim_email_batch(100)), 0, 'con los 40 en curso, otro lote no toma más masivos');
update public.email_outbox set status = 'sent', sent_at = now() where id in (select id from lote1);
select is((select count(*)::int from public.claim_email_batch(100)), 0, 'ya enviados, tampoco: el tope vale por 24 horas');
update public.email_outbox set sent_at = now() - interval '25 hours' where id in (select id from lote1);
select is((select count(*)::int from public.claim_email_batch(100)), 20, 'pasadas las 24 horas salen los 20 que quedaban');

-- Con lugar para uno solo, sale el normal aunque los masivos se hayan encolado antes.
delete from public.email_outbox;
select set_config('pistaklero.bulk', 'cap', true);
select public.enqueue_email('ana@pgtap.test', :'ana', 'new_message', 'es', '{}', 'prioridad:masivo:' || g) from generate_series(1, 3) g;
select set_config('pistaklero.bulk', 'off', true);
select public.enqueue_email('ana@pgtap.test', :'ana', 'team_invitation', 'es', '{}', 'prioridad:normal');
select is((select dedupe_key from public.claim_email_batch(1)), 'prioridad:normal', 'con lugar para uno solo, sale el normal aunque se encoló último');

-- Los masivos vencidos no salen: cuenta borrada o aviso de mensaje de alguien que apagó los emails.
delete from public.email_outbox;
select tests.create_profile('sinmail@pgtap.test', 'candidate') as sinmail \gset
update public.profiles set email_notifications = false where id = :'sinmail';
select set_config('pistaklero.bulk', 'cap', true);
select public.enqueue_email('sinmail@pgtap.test', :'sinmail', 'new_message', 'es', '{}', 'vencido:sin-avisos');
select public.enqueue_email('borrada@pgtap.test', null, 'new_message', 'es', '{}', 'vencido:cuenta-borrada');
select public.enqueue_email('ana@pgtap.test', :'ana', 'new_message', 'es', '{}', 'vigente:ana');
select set_config('pistaklero.bulk', 'off', true);
select is((select array_agg(dedupe_key) from public.claim_email_batch(100)), array['vigente:ana'], 'solo sale el aviso vigente');
select is((select count(*)::int from public.email_outbox where dedupe_key like 'vencido:%'), 0, 'los vencidos se borran sin salir');

-- Un masivo que lleva más de 48 horas sin poder salir se descarta: una empresa con mucha cola no hace esperar días a las demás.
delete from public.email_outbox;
select set_config('pistaklero.bulk', 'cap', true);
select public.enqueue_email('ana@pgtap.test', :'ana', 'new_message', 'es', '{}', 'viejo:49h');
select public.enqueue_email('ana@pgtap.test', :'ana', 'new_message', 'es', '{}', 'viejo:47h');
select set_config('pistaklero.bulk', 'off', true);
update public.email_outbox set created_at = now() - interval '49 hours' where dedupe_key = 'viejo:49h';
update public.email_outbox set created_at = now() - interval '47 hours' where dedupe_key = 'viejo:47h';
select is((select array_agg(dedupe_key) from public.claim_email_batch(100)), array['viejo:47h'], 'sale el de 47 horas y el de 49 no');
select is((select count(*)::int from public.email_outbox where dedupe_key = 'viejo:49h'), 0, 'el de más de 48 horas se borra');

select * from finish();
rollback;
