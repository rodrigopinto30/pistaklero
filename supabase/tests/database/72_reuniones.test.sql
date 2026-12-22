begin;
\ir ../support/helpers.inc

select plan(136);

-- Ayudantes del test (se descartan con la transacción).
create function tests.meet(p_app uuid, p_in interval default interval '2 days', p_len interval default interval '1 hour', p_title text default 'Entrevista')
returns uuid language sql as $$
  select public.schedule_meeting(p_app, p_title, 'nota interna', 'Oficina', 'https://meet.example.com/abc', now() + p_in, now() + p_in + p_len,
                                 'America/Argentina/Buenos_Aires', 'Hola');
$$;
grant execute on function tests.meet(uuid, interval, interval, text) to anon, authenticated;
create function tests.make_candidate(p_name text) returns uuid language plpgsql as $$
declare v uuid := tests.create_profile(p_name || '@reuniones.pgtap.test', 'candidate');
begin
  insert into public.people (user_id, first_name, last_name) values (v, initcap(p_name), 'Candidata');
  insert into public.candidates (user_id, slug) values (v, p_name || '-reuniones-pgtap');
  return v;
end $$;

-- Dos empresas, cada una con una oferta publicada.
select tests.create_user('rita@reuniones.pgtap.test') as rita \gset
select tests.authenticate_as(:'rita');
select public.create_company('Acme Reuniones', 'https://acme-reuniones.pgtap.test', 'es') as acme \gset
reset role;
select tests.create_user('otto@reuniones.pgtap.test') as otto \gset
select tests.authenticate_as(:'otto');
select public.create_company('Beta Reuniones', 'https://beta-reuniones.pgtap.test', 'es') as beta \gset
reset role;
insert into public.people (user_id, first_name, last_name) values (:'rita', 'Rita', 'Reclutadora') on conflict (user_id) do nothing;
insert into public.jobs (company_id, title, description, language, seniority, employment_type, work_mode, salary_min, salary_max, salary_currency, salary_period, salary_basis, valid_through, status)
values (:'acme', 'Oferta de Acme', 'Una oferta para probar las reuniones.', 'es', 'junior', 'full_time', 'remote', 1000, 1500, 'USD', 'month', 'gross', now() + interval '30 days', 'published')
returning id as job \gset
insert into public.jobs (company_id, title, description, language, seniority, employment_type, work_mode, salary_min, salary_max, salary_currency, salary_period, salary_basis, valid_through, status)
values (:'beta', 'Oferta de Beta', 'Otra oferta para probar las reuniones.', 'es', 'junior', 'full_time', 'remote', 1000, 1500, 'USD', 'month', 'gross', now() + interval '30 days', 'published')
returning id as jobb \gset
-- La empresa oficial (el equipo admin) con una oferta propia y una importada de una empresa externa.
select tests.create_profile('admin@reuniones.pgtap.test', 'admin') as adm \gset
insert into public.company_members (company_id, user_id, member_role) values (public.official_company_id(), :'adm', 'owner');
insert into public.people (user_id, first_name, last_name) values (:'adm', 'Alma', 'Admin');
insert into public.jobs (company_id, title, description, language, seniority, employment_type, work_mode, salary_min, salary_max, salary_currency, salary_period, salary_basis, valid_through, status)
values (public.official_company_id(), 'Oferta oficial', 'Una oferta de la empresa oficial para probar las reuniones.', 'es', 'junior', 'full_time', 'remote', 1000, 1500, 'USD', 'month', 'gross', now() + interval '30 days', 'published')
returning id as jobo \gset
insert into public.jobs (company_id, source, external_provider, external_url, external_employer, employer_name, title, summary, language, seniority, employment_type, work_mode, status)
values (public.official_company_id(), 'imported', 'manual', 'https://externa.reuniones.pgtap.test/1', true, 'Empresa Externa', 'Oferta externa', 'Resumen de la oferta importada.', 'es', 'junior', 'full_time', 'remote', 'published')
returning id as jobx \gset

-- Candidatas y candidatos, cada uno con su postulación.
select tests.make_candidate('ana') as ana \gset
select tests.make_candidate('beto') as beto \gset
select tests.make_candidate('cata') as cata \gset
select tests.make_candidate('dani') as dani \gset
select tests.make_candidate('eli') as eli \gset
select tests.make_candidate('fran') as fran \gset
select tests.make_candidate('gus') as gus \gset
select tests.make_candidate('hugo') as hugo \gset
select tests.make_candidate('ines') as ines \gset
insert into public.applications (job_id, candidate_id) values (:'job', :'ana') returning id as app_ana \gset
insert into public.applications (job_id, candidate_id) values (:'jobb', :'ana') returning id as app_ana_beta \gset
insert into public.applications (job_id, candidate_id) values (:'job', :'beto') returning id as app_beto \gset
insert into public.applications (job_id, candidate_id, status) values (:'job', :'cata', 'interview') returning id as app_cata \gset
insert into public.applications (job_id, candidate_id) values (:'job', :'dani') returning id as app_dani \gset
insert into public.applications (job_id, candidate_id) values (:'job', :'eli') returning id as app_eli \gset
insert into public.applications (job_id, candidate_id) values (:'job', :'fran') returning id as app_fran \gset
-- Hoy un disparador impide postularse a una oferta importada: se lo saltea acá para probar la segunda barrera.
set local session_replication_role = replica;
insert into public.applications (job_id, candidate_id) values (:'jobx', :'gus') returning id as app_gus \gset
set local session_replication_role = origin;
insert into public.applications (job_id, candidate_id) values (:'job', :'hugo') returning id as app_hugo \gset
insert into public.applications (job_id, candidate_id) values (:'jobo', :'ines') returning id as app_ines \gset

-- 1) La empresa agenda una reunión con quien se postuló: el evento, la invitación y el aviso.
select tests.authenticate_as(:'rita');
select lives_ok(format($$select tests.meet(%L)$$, :'app_ana'), 'la empresa agenda una reunión con quien se postuló');
select is((select count(*)::int from public.calendar_events where kind = 'meeting'), 1, 'queda el evento en su calendario');
select is((select count(*)::int from public.meeting_invitations), 1, 'y ve la invitación que mandó');
reset role;
select id as inv, event_id as ev from public.meeting_invitations where invitee_id = :'ana' \gset
select is((select count(*)::int from public.notifications where user_id = :'ana' and kind = 'meeting_invited'), 1, 'la persona recibe el aviso de la invitación');

-- 2) Lo que ve la persona invitada: solo columnas seguras, sin el enlace hasta aceptar.
select tests.authenticate_as(:'ana');
select is((select count(*)::int from public.my_invited_events(now(), now() + interval '30 days')), 1, 'la persona ve su invitación');
select is((select status::text from public.my_invited_events(now(), now() + interval '30 days')), 'pending', 'pendiente');
select is((select meeting_url from public.my_invited_events(now(), now() + interval '30 days')), null, 'sin enlace de videollamada mientras no acepte');
select is((select count(*)::int from public.my_invited_events(now(), now() + interval '30 days') r where to_jsonb(r)::text like '%nota interna%'), 0, 'nunca recibe las notas privadas del evento');
select is((select count(*)::int from public.calendar_events), 0, 'no lee el calendario de la empresa');
select is((select count(*)::int from public.meeting_invitations), 0, 'ni la tabla de invitaciones');
reset role;
select tests.authenticate_as(:'beto');
select is((select count(*)::int from public.my_invited_events(now(), now() + interval '30 days')), 0, 'otra persona no ve invitaciones ajenas');
select throws_ok(format($$select public.respond_to_invitation(%L, true)$$, :'inv'), 'P0001', 'not_found', 'ni responde una invitación ajena');
reset role;

-- 3) Nadie escribe la tabla a mano.
select tests.authenticate_as(:'ana');
select throws_ok(format($$update public.meeting_invitations set status = 'accepted' where id = %L$$, :'inv'), '42501', null, 'la persona no se acepta sola');
select throws_ok(format($$delete from public.meeting_invitations where id = %L$$, :'inv'), '42501', null, 'ni borra la invitación');
select throws_ok(format($$insert into public.meeting_invitations (event_id, organizer_id, invitee_id, organizer_name, company_name, invitee_name) values (%L, %L, %L, 'x', 'x', 'x')$$, :'ev', :'rita', :'ana'), '42501', null, 'ni crea invitaciones');
reset role;
select tests.authenticate_as(:'rita');
select throws_ok(format($$update public.meeting_invitations set status = 'accepted' where id = %L$$, :'inv'), '42501', null, 'la empresa no responde por la persona');
select throws_ok(format($$delete from public.meeting_invitations where id = %L$$, :'inv'), '42501', null, 'ni borra invitaciones a mano');
reset role;

-- 4) Responder: aceptar, aceptar de nuevo, rechazar y volver a aceptar.
select tests.authenticate_as(:'ana');
select lives_ok(format($$select public.respond_to_invitation(%L, true)$$, :'inv'), 'la persona acepta');
select is((select meeting_url from public.my_invited_events(now(), now() + interval '30 days')), 'https://meet.example.com/abc', 'al aceptar ve el enlace');
reset role;
select is((select data->>'accepted' from public.notifications where user_id = :'rita' and kind = 'meeting_response'), 'true', 'la empresa recibe el aviso: aceptó');
select tests.authenticate_as(:'ana');
select lives_ok(format($$select public.respond_to_invitation(%L, true)$$, :'inv'), 'aceptar de nuevo no falla');
reset role;
select is((select count from public.notifications where user_id = :'rita' and kind = 'meeting_response'), 1, 'pero no avisa dos veces');
select tests.authenticate_as(:'ana');
select lives_ok(format($$select public.respond_to_invitation(%L, false)$$, :'inv'), 'la persona cambia de opinión y rechaza');
select is((select count(*)::int from public.my_invited_events(now(), now() + interval '30 days')), 0, 'una invitación rechazada sale de su calendario');
reset role;
select is((select data->>'accepted' from public.notifications where user_id = :'rita' and kind = 'meeting_response'), 'false', 'el aviso sin leer muestra la última respuesta');
select is((select count(*)::int from public.notifications where user_id = :'rita' and kind = 'meeting_response'), 1, 'y los cambios de opinión se juntan en un solo aviso');
select tests.authenticate_as(:'ana');
select lives_ok(format($$select public.respond_to_invitation(%L, true)$$, :'inv'), 'vuelve a aceptar');
reset role;
select tests.authenticate_as(:'rita');
select is((select status::text from public.meeting_invitations where id = :'inv'), 'accepted', 'la empresa ve que aceptó');
reset role;

-- 5) La empresa cambia la reunión.
select tests.authenticate_as(:'rita');
update public.calendar_events set description = 'otra nota privada' where id = :'ev';
select is((select status::text from public.meeting_invitations where id = :'inv'), 'accepted', 'cambiar las notas privadas no vuelve a pedir respuesta');
update public.calendar_events set starts_at = starts_at + interval '1 day', ends_at = ends_at + interval '1 day' where id = :'ev';
select is((select status::text from public.meeting_invitations where id = :'inv'), 'pending', 'cambiar el horario vuelve la invitación a pendiente');
reset role;
select is((select count(*)::int from public.notifications where user_id = :'ana' and kind = 'meeting_changed'), 1, 'y se le avisa a la persona');
select tests.authenticate_as(:'ana');
select is((select meeting_url from public.my_invited_events(now(), now() + interval '30 days')), null, 'el enlace vuelve a ocultarse hasta que acepte de nuevo');
select is((select count(*)::int from public.my_invited_events(now(), now() + interval '2 years', true)), 1, 'solo pendientes: la ve');
select lives_ok(format($$select public.respond_to_invitation(%L, true)$$, :'inv'), 'acepta el cambio');
select is((select count(*)::int from public.my_invited_events(now(), now() + interval '2 years', true)), 0, 'solo pendientes: ya no');
reset role;

-- 5b) Al rechazar, la persona puede dejarle un mensaje (opcional) a quien organizó. Vive solo mientras la invitación está rechazada.
select tests.authenticate_as(:'ana');
select lives_ok(format($$select public.respond_to_invitation(%L, false, %L)$$, :'inv', E'  No puedo ese día.\r\n¿Puede ser el jueves?  '), 'rechaza con un mensaje');
select is((select count(*)::int from public.meeting_invitations), 0, 'la persona no lee la tabla de invitaciones (ni su propio mensaje)');
reset role;
select tests.authenticate_as(:'rita');
select is((select response_message from public.meeting_invitations where id = :'inv'), E'No puedo ese día.\n¿Puede ser el jueves?', 'la empresa lo lee, sin espacios de más ni saltos de Windows');
reset role;
select is((select data->>'has_message' from public.notifications where user_id = :'rita' and kind = 'meeting_response'), 'true', 'el aviso dice que hay un mensaje');
select is((select count(*)::int from public.notifications where user_id = :'rita' and kind = 'meeting_response' and data::text like '%jueves%'), 0, 'pero no copia el texto');
select tests.authenticate_as(:'ana');
select is((select e->>'reply' from jsonb_array_elements(public.export_my_data()->'meeting_invitations') e where e->>'as' = 'invitee'), E'No puedo ese día.\n¿Puede ser el jueves?', 'la descarga de datos de quien lo escribió lo incluye');
reset role;
select tests.authenticate_as(:'rita');
select is((select e->>'reply' from jsonb_array_elements(public.export_my_data()->'meeting_invitations') e where e->>'as' = 'organizer'), E'No puedo ese día.\n¿Puede ser el jueves?', 'y la de quien lo recibió también');
reset role;
select tests.authenticate_as(:'ana');
select lives_ok(format($$select public.respond_to_invitation(%L, true)$$, :'inv'), 'vuelve a aceptar');
reset role;
select is((select response_message from public.meeting_invitations where id = :'inv'), null, 'al aceptar se borra el mensaje');
select tests.authenticate_as(:'ana');
select lives_ok(format($$select public.respond_to_invitation(%L, false, %L)$$, :'inv', E'   \n  '), 'rechaza con el mensaje en blanco');
reset role;
select is((select response_message from public.meeting_invitations where id = :'inv'), null, 'un mensaje en blanco es no escribir nada');
select is((select data->>'has_message' from public.notifications where user_id = :'rita' and kind = 'meeting_response'), 'false', 'y el aviso no dice que hay un mensaje');
-- Ya rechazada sin mensaje (otra pantalla seguía abierta) y llega uno: se guarda esa única vez y no se reescribe después.
select tests.authenticate_as(:'ana');
select lives_ok(format($$select public.respond_to_invitation(%L, false, 'Tarde pero seguro')$$, :'inv'), 'un mensaje que llega con la invitación ya rechazada sin mensaje');
reset role;
select is((select response_message from public.meeting_invitations where id = :'inv'), 'Tarde pero seguro', 'se guarda');
select is((select data->>'has_message' from public.notifications where user_id = :'rita' and kind = 'meeting_response'), 'true', 'y el aviso lo dice');
select tests.authenticate_as(:'ana');
select lives_ok(format($$select public.respond_to_invitation(%L, false, 'Otro distinto')$$, :'inv'), 'otro mensaje después no falla');
reset role;
select is((select response_message from public.meeting_invitations where id = :'inv'), 'Tarde pero seguro', 'pero no pisa el que ya estaba');
select tests.authenticate_as(:'ana');
select throws_ok(format($$select public.respond_to_invitation(%L, false, repeat('a', 501))$$, :'inv'), 'P0001', 'invalid_input', 'un mensaje de más de 500 letras no entra');
select lives_ok(format($$select public.respond_to_invitation(%L, true)$$, :'inv'), 'acepta otra vez');
select lives_ok(format($$select public.respond_to_invitation(%L, false, repeat('a', 500))$$, :'inv'), 'uno de 500 justas sí');
reset role;
select is((select char_length(response_message) from public.meeting_invitations where id = :'inv'), 500, 'y se guarda entero');
select tests.authenticate_as(:'rita');
update public.calendar_events set starts_at = starts_at + interval '1 day', ends_at = ends_at + interval '1 day' where id = :'ev';
select is((select status::text from public.meeting_invitations where id = :'inv'), 'pending', 'si la empresa cambia el horario, vuelve a pendiente');
select is((select response_message from public.meeting_invitations where id = :'inv'), null, 'y el mensaje viejo se borra');
reset role;
select tests.authenticate_as(:'ana');
select lives_ok(format($$select public.respond_to_invitation(%L, true, 'esto no corresponde')$$, :'inv'), 'aceptar con un mensaje no falla');
reset role;
select is((select response_message from public.meeting_invitations where id = :'inv'), null, 'pero al aceptar no se guarda ninguno');
select tests.authenticate_as(:'rita');
select throws_ok(format($$update public.meeting_invitations set response_message = 'inventado' where id = %L$$, :'inv'), '42501', null, 'la empresa no escribe el mensaje por la persona');
reset role;
select throws_ok(format($$update public.meeting_invitations set response_message = 'x' where id = %L$$, :'inv'), '23514', null, 'y la base no admite un mensaje en una invitación que no está rechazada');

-- 6) Una reunión que ya pasó no se responde ni avisa cambios.
insert into public.calendar_events (owner_id, kind, title, starts_at, ends_at)
values (:'rita', 'meeting', 'Reunión pasada', now() - interval '3 days', now() - interval '3 days' + interval '1 hour') returning id as past \gset
insert into public.meeting_invitations (event_id, organizer_id, invitee_id, application_id, status, organizer_name, company_name, invitee_name)
values (:'past', :'rita', :'ana', :'app_ana', 'accepted', 'Rita', 'Acme Reuniones', 'Ana') returning id as past_inv \gset
select tests.authenticate_as(:'ana');
select throws_ok(format($$select public.respond_to_invitation(%L, false)$$, :'past_inv'), 'P0001', 'expired', 'una reunión que ya pasó no se responde');
reset role;
select tests.authenticate_as(:'rita');
update public.calendar_events set title = 'Reunión pasada y editada' where id = :'past';
select is((select status::text from public.meeting_invitations where id = :'past_inv'), 'accepted', 'y editarla no vuelve a pedir respuesta');
reset role;

-- 7) Lo que no se puede al agendar.
select tests.authenticate_as(:'rita');
select throws_ok(format($$select tests.meet(%L)$$, :'app_ana_beta'), 'P0001', 'not_found', 'la postulación de otra empresa no se puede usar');
select throws_ok($$select tests.meet(gen_random_uuid())$$, 'P0001', 'not_found', 'ni una que no existe (mismo error)');
select throws_ok(format($$select tests.meet(%L, interval '-1 hour')$$, :'app_beto'), 'P0001', 'invalid_input', 'el inicio tiene que ser futuro');
select throws_ok(format($$select tests.meet(%L, interval '2 days', interval '-1 hour')$$, :'app_beto'), 'P0001', 'invalid_input', 'el fin no puede ser antes del inicio');
select throws_ok(format($$select tests.meet(%L, interval '2 days', interval '9 hours')$$, :'app_beto'), 'P0001', 'invalid_input', 'dura 8 horas como máximo');
select throws_ok(format($$select tests.meet(%L, interval '400 days')$$, :'app_beto'), 'P0001', 'invalid_input', 'ni más de un año adelante');
select throws_ok(format($$select public.schedule_meeting(%L, 'Entrevista', '', '', 'http://meet.example.com/abc', now() + interval '2 days', now() + interval '2 days 1 hour', null, '')$$, :'app_beto'), '23514', null, 'el enlace tiene que ser https');
select throws_ok(format($$select public.schedule_meeting(%L, 'Entrevista', '', '', 'https://meet.google.com@otro.example.com/x', now() + interval '2 days', now() + interval '2 days 1 hour', null, '')$$, :'app_beto'), '23514', null, 'ni un enlace con usuario antes del dominio');
select throws_ok(format($$select public.schedule_meeting(%L, '', '', '', '', now() + interval '2 days', now() + interval '2 days 1 hour', null, '')$$, :'app_beto'), '23514', null, 'el título no puede estar vacío');
select throws_ok(format($$select public.schedule_meeting(%L, 'Entrevista', '', '', '', now() + interval '2 days', now() + interval '2 days 1 hour', null, %L)$$, :'app_beto', repeat('a', 501)), '23514', null, 'el mensaje tiene hasta 500 caracteres');
reset role;
select is((select count(*)::int from public.calendar_events where owner_id = :'rita' and title = 'Entrevista'), 1, 'ninguno de los intentos fallidos dejó un evento a medias');
select tests.authenticate_as(:'ana');
select throws_ok(format($$select tests.meet(%L)$$, :'app_ana'), 'P0001', 'not_authorized', 'una candidata no agenda reuniones');
reset role;
select tests.authenticate_as_anon();
select throws_ok(format($$select tests.meet(%L)$$, :'app_ana'), '42501', null, 'un visitante tampoco');
reset role;

-- 8) Tope de reuniones activas por postulación: 3.
select tests.authenticate_as(:'rita');
select lives_ok(format($$select tests.meet(%L, interval '3 days')$$, :'app_ana'), 'la segunda reunión activa con la misma postulación entra');
select lives_ok(format($$select tests.meet(%L, interval '4 days')$$, :'app_ana'), 'la tercera también');
select throws_ok(format($$select tests.meet(%L, interval '5 days')$$, :'app_ana'), 'P0001', 'limit_reached', 'la cuarta no');
reset role;

-- 9) La postulación se cierra: las reuniones futuras se cancelan solas y sin avisos de más. Contratada no cancela.
select tests.authenticate_as(:'rita');
select lives_ok(format($$select tests.meet(%L)$$, :'app_beto'), 'agenda con Beto');
select lives_ok(format($$select tests.meet(%L)$$, :'app_cata'), 'y con Cata (en la etapa de entrevista)');
reset role;
update public.applications set status = 'rejected' where id = :'app_beto';
update public.applications set status = 'hired' where id = :'app_cata';
select is((select status::text from public.meeting_invitations where invitee_id = :'beto'), 'cancelled', 'al descartar la postulación, la invitación se cancela');
select is((select status::text from public.meeting_invitations where invitee_id = :'cata'), 'pending', 'al contratar, no');
select tests.authenticate_as(:'beto');
select is((select count(*)::int from public.my_invited_events(now(), now() + interval '2 years')), 0, 'la persona ya no la ve');
reset role;
select is((select count(*)::int from public.notifications where user_id = :'beto' and kind::text like 'meeting_%'), 1, 'y no recibe avisos de más: solo el de la invitación original');
select tests.authenticate_as(:'rita');
select throws_ok(format($$select tests.meet(%L)$$, :'app_beto'), 'P0001', 'unavailable', 'con la postulación cerrada no se puede agendar');
reset role;

-- 10) Bloqueos, suspensiones y ofertas importadas: el mismo error genérico.
insert into public.user_blocks (blocker_id, blocked_id) values (:'dani', :'rita');
insert into public.candidate_blocked_companies (candidate_id, company_id) values (:'eli', :'acme');
update public.profiles set suspended_at = now() where id = :'fran';
select tests.authenticate_as(:'rita');
select throws_ok(format($$select tests.meet(%L)$$, :'app_dani'), 'P0001', 'unavailable', 'quien bloqueó a la empresa no recibe invitaciones');
select throws_ok(format($$select tests.meet(%L)$$, :'app_eli'), 'P0001', 'unavailable', 'tampoco quien bloqueó a la empresa en su perfil');
select throws_ok(format($$select tests.meet(%L)$$, :'app_fran'), 'P0001', 'unavailable', 'ni una cuenta suspendida');
reset role;
select tests.authenticate_as(:'adm');
select lives_ok(format($$select tests.meet(%L)$$, :'app_ines'), 'el equipo admin sí agenda con quien se postuló a una oferta de la empresa oficial');
select throws_ok(format($$select tests.meet(%L)$$, :'app_gus'), 'P0001', 'unavailable', 'pero no con quien se postuló a una oferta importada de una empresa externa');
reset role;

-- 11) Si la persona bloquea a quien invitó, deja de ver la reunión y no la responde.
insert into public.user_blocks (blocker_id, blocked_id) values (:'cata', :'rita');
select id as cata_inv from public.meeting_invitations where invitee_id = :'cata' \gset
select tests.authenticate_as(:'cata');
select is((select count(*)::int from public.my_invited_events(now(), now() + interval '2 years')), 0, 'una persona bloqueada no aparece en el calendario de quien la bloqueó');
select throws_ok(format($$select public.respond_to_invitation(%L, true)$$, :'cata_inv'), 'P0001', 'not_found', 'ni se le puede responder (y no se le dice por qué)');
reset role;

-- 12) La descarga de mis datos incluye las invitaciones y no las notas privadas.
select tests.authenticate_as(:'ana');
select ok(jsonb_array_length(public.export_my_data()->'meeting_invitations') >= 1, 'la descarga de datos incluye las invitaciones');
select ok(position('nota interna' in public.export_my_data()::text) = 0, 'sin las notas privadas de la empresa');
reset role;

-- 13) Tope de invitaciones por día: 30 por cuenta.
insert into public.calendar_events (owner_id, kind, title, starts_at, ends_at)
select :'rita', 'meeting', 'Relleno ' || g, now() + interval '10 days', now() + interval '10 days 1 hour' from generate_series(1, 30) g;
insert into public.meeting_invitations (event_id, organizer_id, invitee_id, organizer_name, company_name, invitee_name)
select e.id, :'rita', :'dani', 'Rita', 'Acme Reuniones', 'Dani' from public.calendar_events e where e.owner_id = :'rita' and e.title like 'Relleno %';
select tests.authenticate_as(:'rita');
select throws_ok(format($$select tests.meet(%L)$$, :'app_hugo'), 'P0001', 'limit_reached', 'el día se corta en 30 invitaciones por cuenta');
reset role;

-- 14) Cancelar: borrar una reunión futura avisa; una pasada o una ya cancelada, no.
select tests.authenticate_as(:'rita');
select lives_ok(format($$delete from public.calendar_events where id = %L$$, :'ev'), 'la empresa borra la reunión');
reset role;
select is((select count(*)::int from public.notifications where user_id = :'ana' and kind = 'meeting_cancelled'), 1, 'la persona recibe el aviso de la cancelación');
select is((select status::text || ':' || coalesce(event_id::text, 'sin evento') from public.meeting_invitations where id = :'inv'), 'cancelled:sin evento', 'y la invitación queda cancelada, sin el evento (así sigue contando para los topes)');
select tests.authenticate_as(:'rita');
select lives_ok(format($$delete from public.calendar_events where id = %L$$, :'past'), 'borrar una reunión que ya pasó funciona');
select lives_ok(format($$delete from public.calendar_events where id in (select event_id from public.meeting_invitations where invitee_id = %L)$$, :'beto'), 'y una con la invitación ya cancelada');
reset role;
select is((select count(*)::int from public.notifications where user_id = :'ana' and kind = 'meeting_cancelled'), 1, 'esas no avisan');
select is((select count(*)::int from public.notifications where user_id = :'beto' and kind = 'meeting_cancelled'), 0, 'ni a quien ya no la veía');

-- 14b) Endurecimiento: editar o borrar el evento no saltea las reglas del alta. Quien organiza es el equipo admin.
create function tests.churn(p_app uuid, p_times int) returns void language plpgsql as $$
declare v_inv uuid; v_ev uuid;
begin
  for i in 1..p_times loop
    v_inv := tests.meet(p_app, interval '3 days');
    select event_id into v_ev from public.meeting_invitations where id = v_inv;
    delete from public.calendar_events where id = v_ev;
  end loop;
end $$;
grant execute on function tests.churn(uuid, int) to authenticated;
select tests.make_candidate('jose') as jose \gset
select tests.make_candidate('kari') as kari \gset
select tests.make_candidate('lola') as lola \gset
select tests.make_candidate('maru') as maru \gset
select tests.make_candidate('nico') as nico \gset
select tests.make_candidate('omar') as omar \gset
select tests.make_candidate('pia') as pia \gset
select tests.make_candidate('quique') as quique \gset
insert into public.applications (job_id, candidate_id) values (:'jobo', :'jose') returning id as app_jose \gset
insert into public.applications (job_id, candidate_id) values (:'jobo', :'kari') returning id as app_kari \gset
insert into public.applications (job_id, candidate_id) values (:'jobo', :'lola') returning id as app_lola \gset
insert into public.applications (job_id, candidate_id) values (:'jobo', :'maru') returning id as app_maru \gset
insert into public.applications (job_id, candidate_id) values (:'jobo', :'nico') returning id as app_nico \gset
insert into public.applications (job_id, candidate_id) values (:'jobo', :'omar') returning id as app_omar \gset
insert into public.applications (job_id, candidate_id) values (:'jobo', :'pia') returning id as app_pia \gset
insert into public.applications (job_id, candidate_id) values (:'jobo', :'quique') returning id as app_quique \gset

-- La persona bloquea a quien la invitó: editar el evento no le avisa ni la vuelve a pendiente.
select tests.authenticate_as(:'adm');
select lives_ok(format($$select tests.meet(%L)$$, :'app_jose'), 'agenda con Jose');
reset role;
select event_id as jose_ev from public.meeting_invitations where invitee_id = :'jose' \gset
insert into public.user_blocks (blocker_id, blocked_id) values (:'jose', :'adm');
select tests.authenticate_as(:'adm');
update public.calendar_events set title = 'Otro título, con insultos' where id = :'jose_ev';
reset role;
select is((select count(*)::int from public.notifications where user_id = :'jose' and kind = 'meeting_changed'), 0, 'editar el evento de quien la bloqueó no le avisa');
select is((select status::text from public.meeting_invitations where invitee_id = :'jose'), 'cancelled', 'y la invitación queda cancelada, no vuelve a pendiente');

-- Lo mismo al borrar el evento.
select tests.authenticate_as(:'adm');
select lives_ok(format($$select tests.meet(%L)$$, :'app_kari'), 'agenda con Kari');
reset role;
select event_id as kari_ev from public.meeting_invitations where invitee_id = :'kari' \gset
insert into public.user_blocks (blocker_id, blocked_id) values (:'kari', :'adm');
select tests.authenticate_as(:'adm');
delete from public.calendar_events where id = :'kari_ev';
reset role;
select is((select count(*)::int from public.notifications where user_id = :'kari' and kind = 'meeting_cancelled'), 0, 'borrar el evento de quien la bloqueó tampoco avisa');

-- Rechazó y después se cerró la postulación: no revive ni se acepta.
select tests.authenticate_as(:'adm');
select lives_ok(format($$select tests.meet(%L)$$, :'app_lola'), 'agenda con Lola');
reset role;
select id as lola_inv, event_id as lola_ev from public.meeting_invitations where invitee_id = :'lola' \gset
select tests.authenticate_as(:'lola');
select lives_ok(format($$select public.respond_to_invitation(%L, false)$$, :'lola_inv'), 'Lola rechaza');
reset role;
update public.applications set status = 'rejected' where id = :'app_lola';
select is((select status::text from public.meeting_invitations where id = :'lola_inv'), 'cancelled', 'al cerrar la postulación, también se cancela la que había rechazado');
select tests.authenticate_as(:'adm');
update public.calendar_events set title = 'Reunión movida' where id = :'lola_ev';
reset role;
select is((select count(*)::int from public.notifications where user_id = :'lola' and kind = 'meeting_changed'), 0, 'editar el evento no le avisa');
select tests.authenticate_as(:'lola');
select throws_ok(format($$select public.respond_to_invitation(%L, true)$$, :'lola_inv'), 'P0001', 'not_found', 'y ya no puede aceptarla');
reset role;

-- Una reunión pasada con la postulación cerrada no se reactiva moviéndola al futuro.
insert into public.calendar_events (owner_id, kind, title, starts_at, ends_at)
values (:'adm', 'meeting', 'Reunión vieja', now() - interval '3 days', now() - interval '3 days' + interval '1 hour') returning id as maru_ev \gset
insert into public.meeting_invitations (event_id, organizer_id, invitee_id, application_id, status, organizer_name, company_name, invitee_name)
values (:'maru_ev', :'adm', :'maru', :'app_maru', 'accepted', 'Alma', 'Pistaklero', 'Maru') returning id as maru_inv \gset
update public.applications set status = 'rejected' where id = :'app_maru';
select tests.authenticate_as(:'adm');
update public.calendar_events set starts_at = now() + interval '3 days', ends_at = now() + interval '3 days 1 hour' where id = :'maru_ev';
reset role;
select is((select status::text from public.meeting_invitations where id = :'maru_inv'), 'cancelled', 'mover al futuro una reunión pasada con la postulación cerrada no la reactiva');
select is((select count(*)::int from public.notifications where user_id = :'maru' and kind = 'meeting_changed'), 0, 'ni avisa');

-- Quien organiza sale del equipo: editar el evento ya no le llega a la persona a nombre de la empresa.
select tests.create_profile('admin2@reuniones.pgtap.test', 'admin') as adm2 \gset
insert into public.company_members (company_id, user_id, member_role) values (public.official_company_id(), :'adm2', 'member');
insert into public.people (user_id, first_name, last_name) values (:'adm2', 'Berta', 'Admin');
select tests.authenticate_as(:'adm2');
select lives_ok(format($$select tests.meet(%L)$$, :'app_quique'), 'otra persona del equipo agenda con Quique');
reset role;
select event_id as quique_ev from public.meeting_invitations where invitee_id = :'quique' \gset
delete from public.company_members where user_id = :'adm2';
select tests.authenticate_as(:'adm2');
update public.calendar_events set title = 'Enlace nuevo', meeting_url = 'https://phishing.example.com/x' where id = :'quique_ev';
reset role;
select is((select status::text from public.meeting_invitations where invitee_id = :'quique'), 'cancelled', 'si quien organizó ya no está en el equipo, la invitación se cancela al editar');
select is((select count(*)::int from public.notifications where user_id = :'quique' and kind = 'meeting_changed'), 0, 'y no se le avisa a nombre de la empresa');

-- Editar una reunión con invitación no puede estirarla más allá de lo que permite el alta.
select tests.authenticate_as(:'adm');
select lives_ok(format($$select tests.meet(%L)$$, :'app_omar'), 'agenda con Omar');
reset role;
select event_id as omar_ev from public.meeting_invitations where invitee_id = :'omar' \gset
select tests.authenticate_as(:'adm');
select throws_ok(format($$update public.calendar_events set ends_at = starts_at + interval '10 hours' where id = %L$$, :'omar_ev'), 'P0001', 'invalid_input', 'no se estira a más de 8 horas');
select throws_ok(format($$update public.calendar_events set all_day = true where id = %L$$, :'omar_ev'), 'P0001', 'invalid_input', 'ni a todo el día');
reset role;

-- Las rechazadas cuentan para el tope de 3 por postulación.
select tests.authenticate_as(:'adm');
select tests.meet(:'app_pia', interval '3 days') as pia1 \gset
select tests.meet(:'app_pia', interval '4 days') as pia2 \gset
select tests.meet(:'app_pia', interval '5 days') as pia3 \gset
reset role;
update public.meeting_invitations set status = 'declined' where application_id = :'app_pia';
select tests.authenticate_as(:'adm');
select throws_ok(format($$select tests.meet(%L, interval '6 days')$$, :'app_pia'), 'P0001', 'limit_reached', 'no se reinvita sin parar a quien ya rechazó tres veces');
reset role;

-- Agendar y borrar en bucle no reinicia el tope diario ni llena la campana.
select greatest(0, 30 - count(*))::int as sobran from public.meeting_invitations where organizer_id = :'adm' and created_at > now() - interval '24 hours' \gset
select tests.authenticate_as(:'adm');
select tests.churn(:'app_nico', :sobran);
select throws_ok(format($$select tests.meet(%L)$$, :'app_nico'), 'P0001', 'limit_reached', 'agendar y borrar en bucle no reinicia el tope de 30 por día');
reset role;
select is((select count(*)::int from public.notifications where user_id = :'nico' and kind = 'meeting_invited'), 1, 'la persona recibe un solo aviso de invitación, no uno por vuelta');
select is((select count(*)::int from public.notifications where user_id = :'nico' and kind = 'meeting_cancelled'), 1, 'ni un aviso de cancelación por vuelta');

-- La descarga de datos no muestra la agenda actual de otra cuenta.
select tests.authenticate_as(:'jose');
select is((select (public.export_my_data()->'meeting_invitations'->0->>'title')), null, 'una invitación cancelada no muestra el título actual del evento');
reset role;
select tests.authenticate_as(:'omar');
select is((select (public.export_my_data()->'meeting_invitations'->0->>'title')), 'Entrevista', 'una pendiente sí muestra su título');
select ok(position('meet.example.com' in public.export_my_data()::text) = 0, 'pero nunca el enlace de la videollamada');
reset role;

-- Las funciones internas no se llaman desde la API.
select tests.authenticate_as(:'adm');
select throws_ok(format($$select public.can_invite_to_meeting(%L, %L, %L)$$, :'adm', :'omar', :'app_omar'), '42501', null, 'can_invite_to_meeting no se ejecuta desde la API');
select throws_ok(format($$select public.meeting_relation_ok(%L, %L, %L, public.meeting_kept_statuses())$$, :'adm', :'omar', :'app_omar'), '42501', null, 'ni meeting_relation_ok');
reset role;
select tests.authenticate_as_anon();
select throws_ok(format($$select public.respond_to_invitation(%L, true)$$, :'inv'), '42501', null, 'un visitante no responde invitaciones');
select throws_ok($$select * from public.my_invited_events(now(), now() + interval '30 days')$$, '42501', null, 'ni lee invitaciones');
reset role;

-- 15) Al borrar una cuenta se borran sus invitaciones (y si es quien organiza, se avisa de lo que quedaba pendiente).
delete from auth.users where id = :'cata';
select is((select count(*)::int from public.meeting_invitations where invitee_id = :'cata'), 0, 'al borrar a la persona invitada se borran sus invitaciones');
delete from auth.users where id = :'rita';
select is((select count(*)::int from public.meeting_invitations where organizer_id = :'rita'), 0, 'al borrar a quien organiza se borran las suyas');
select is((select coalesce(sum(count), 0)::int from public.notifications where user_id = :'ana' and kind = 'meeting_cancelled'), 3, 'y las reuniones futuras que quedaban se avisan como canceladas (juntas en un solo aviso)');

select * from finish();
rollback;
