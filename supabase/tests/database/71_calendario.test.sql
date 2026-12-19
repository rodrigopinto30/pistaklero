begin;
\ir ../support/helpers.inc

select plan(35);

select tests.create_profile('ana@calendario.pgtap.test', 'candidate') as ana \gset
select tests.create_profile('beto@calendario.pgtap.test', 'candidate') as beto \gset
select tests.create_profile('admin@calendario.pgtap.test', 'admin') as adm \gset
select tests.create_profile('susi@calendario.pgtap.test', 'candidate') as susi \gset
select tests.create_profile('cata@calendario.pgtap.test', 'candidate') as cata \gset
select tests.create_profile('dani@calendario.pgtap.test', 'candidate') as dani \gset

-- 1) Ana crea un evento con hora y otro de todo el día.
select tests.authenticate_as(:'ana');
select lives_ok(
  format($$insert into public.calendar_events (owner_id, kind, title, description, location, meeting_url, starts_at, ends_at, timezone)
    values (%L, 'meeting', 'Entrevista', 'Preparar el portfolio', 'Oficina', 'https://meet.example.com/abc-def', '2026-12-21 13:00+00', '2026-12-21 14:00+00', 'America/Argentina/Buenos_Aires')$$, :'ana'),
  'una cuenta crea un evento con hora');
select lives_ok(
  format($$insert into public.calendar_events (owner_id, kind, title, all_day, starts_at, ends_at)
    values (%L, 'birthday', 'Cumple de mamá', true, '2026-12-25 00:00+00', '2026-12-26 00:00+00')$$, :'ana'),
  'y uno de todo el día (a medianoche UTC, con el fin exclusivo)');
select is((select count(*)::int from public.calendar_events), 2, 'Ana ve los suyos');
select id as evento from public.calendar_events where title = 'Entrevista' \gset
reset role;

-- 2) Beto no ve, no cambia, no borra ni crea a nombre de Ana.
select tests.authenticate_as(:'beto');
select is((select count(*)::int from public.calendar_events), 0, 'otra cuenta no ve los eventos ajenos');
update public.calendar_events set title = 'Hackeado' where id = :'evento';
delete from public.calendar_events where id = :'evento';
select throws_ok(
  format($$insert into public.calendar_events (owner_id, title, starts_at, ends_at) values (%L, 'A nombre de Ana', now(), now())$$, :'ana'),
  '42501', null, 'tampoco crea eventos a nombre de otra cuenta');
reset role;
select is((select title from public.calendar_events where id = :'evento'), 'Entrevista', 'el evento de Ana sigue igual y en su lugar');

-- 3) Ana no le pasa un evento a otra persona, y el admin no lee agendas ajenas.
select tests.authenticate_as(:'ana');
select throws_ok(
  format($$update public.calendar_events set owner_id = %L where id = %L$$, :'beto', :'evento'),
  '42501', null, 'el dueño de un evento no se cambia');
update public.calendar_events set title = 'Entrevista técnica' where id = :'evento';
select is((select title from public.calendar_events where id = :'evento'), 'Entrevista técnica', 'pero sí puede editar su evento');
reset role;
select tests.authenticate_as(:'adm');
select is((select count(*)::int from public.calendar_events), 0, 'ni el admin lee la agenda de otra cuenta');
reset role;

-- 4) Un visitante sin cuenta no toca nada.
select tests.authenticate_as_anon();
select throws_ok($$select count(*) from public.calendar_events$$, '42501', null, 'un visitante no lee eventos');
select throws_ok($$insert into public.calendar_events (owner_id, title, starts_at, ends_at) values (gen_random_uuid(), 'x', now(), now())$$, '42501', null, 'ni crea');
reset role;

-- 5) Datos inválidos: la base los rechaza aunque la app falle.
select tests.authenticate_as(:'ana');
select throws_ok(format($$insert into public.calendar_events (owner_id, title, starts_at, ends_at) values (%L, '', now(), now())$$, :'ana'), '23514', null, 'título vacío');
select throws_ok(format($$insert into public.calendar_events (owner_id, title, starts_at, ends_at) values (%L, ' con espacios', now(), now())$$, :'ana'), '23514', null, 'título con espacios en los bordes');
select throws_ok(format($$insert into public.calendar_events (owner_id, title, starts_at, ends_at) values (%L, %L, now(), now())$$, :'ana', repeat('a', 121)), '23514', null, 'título de más de 120');
select throws_ok(format($$insert into public.calendar_events (owner_id, title, starts_at, ends_at) values (%L, 'x', '2026-12-21 14:00+00', '2026-12-21 13:00+00')$$, :'ana'), '23514', null, 'que termine antes de empezar');
select throws_ok(format($$insert into public.calendar_events (owner_id, title, starts_at, ends_at) values (%L, 'x', '2026-12-01 00:00+00', '2027-02-01 00:00+00')$$, :'ana'), '23514', null, 'más de 31 días');
select throws_ok(format($$insert into public.calendar_events (owner_id, title, all_day, starts_at, ends_at) values (%L, 'x', true, '2026-12-25 03:00+00', '2026-12-26 03:00+00')$$, :'ana'), '23514', null, 'todo el día tiene que empezar y terminar a medianoche UTC');
select throws_ok(format($$insert into public.calendar_events (owner_id, title, all_day, starts_at, ends_at) values (%L, 'x', true, '2026-12-25 00:00+00', '2026-12-25 00:00+00')$$, :'ana'), '23514', null, 'y durar al menos un día');
select throws_ok(format($$insert into public.calendar_events (owner_id, title, meeting_url, starts_at, ends_at) values (%L, 'x', 'http://meet.example.com/a', now(), now())$$, :'ana'), '23514', null, 'la reunión es solo por https');
select throws_ok(format($$insert into public.calendar_events (owner_id, title, meeting_url, starts_at, ends_at) values (%L, 'x', 'javascript:alert(1)', now(), now())$$, :'ana'), '23514', null, 'ni javascript:');
select throws_ok(format($$insert into public.calendar_events (owner_id, title, meeting_url, starts_at, ends_at) values (%L, 'x', 'https://a.example.com/con espacio', now(), now())$$, :'ana'), '23514', null, 'ni con espacios');
select throws_ok(format($$insert into public.calendar_events (owner_id, title, timezone, starts_at, ends_at) values (%L, 'x', 'Mala; zona', now(), now())$$, :'ana'), '23514', null, 'la zona horaria tiene el formato de siempre');
select throws_ok(format($$insert into public.calendar_events (owner_id, title, meeting_url, starts_at, ends_at) values (%L, 'x', 'https://ejemplo.com/ñandú', now(), now())$$, :'ana'), '23514', null, 'el enlace solo lleva caracteres ASCII (la app codifica los demás)');
select throws_ok(format($$insert into public.calendar_events (owner_id, title, starts_at, ends_at) values (%L, 'x', '9999-01-01 00:00+00', '9999-01-01 01:00+00')$$, :'ana'), '23514', null, 'ni años fuera de lo que muestra el calendario');
reset role;

-- 6) Una cuenta suspendida no crea ni cambia, pero sí borra lo suyo.
select tests.authenticate_as(:'susi');
select lives_ok(format($$insert into public.calendar_events (owner_id, title, starts_at, ends_at) values (%L, 'Antes de la suspensión', now(), now())$$, :'susi'), 'antes de la suspensión crea');
reset role;
update public.profiles set suspended_at = now() where id = :'susi';
select tests.authenticate_as(:'susi');
select throws_ok(format($$insert into public.calendar_events (owner_id, title, starts_at, ends_at) values (%L, 'Suspendida', now(), now())$$, :'susi'), '42501', null, 'suspendida no crea');
update public.calendar_events set title = 'Cambiado' where owner_id = :'susi';
select is((select title from public.calendar_events where owner_id = :'susi'), 'Antes de la suspensión', 'ni cambia');
delete from public.calendar_events where owner_id = :'susi';
select is((select count(*)::int from public.calendar_events where owner_id = :'susi'), 0, 'pero sí borra lo suyo');
reset role;

-- 7) Topes por cuenta: 1000 en total y 100 altas por día.
select set_config('request.jwt.claims', '', true);
insert into public.calendar_events (owner_id, title, starts_at, ends_at, created_at)
  select :'cata', 'Evento ' || n, now() + n * interval '1 minute', now() + n * interval '1 minute', now() - interval '3 days' from generate_series(1, 1000) n;
select tests.authenticate_as(:'cata');
select throws_ok(format($$insert into public.calendar_events (owner_id, title, starts_at, ends_at) values (%L, 'Uno de más', now(), now())$$, :'cata'), 'P0001', 'limit_reached', 'a los 1000 eventos no entra otro');
reset role;

select set_config('request.jwt.claims', '', true);
insert into public.calendar_events (owner_id, title, starts_at, ends_at)
  select :'dani', 'Hoy ' || n, now() + n * interval '1 minute', now() + n * interval '1 minute' from generate_series(1, 100) n;
select tests.authenticate_as(:'dani');
select throws_ok(format($$insert into public.calendar_events (owner_id, title, starts_at, ends_at) values (%L, 'El 101 del día', now(), now())$$, :'dani'), 'P0001', 'limit_reached', 'a las 100 altas en el día no entra otra');
reset role;
-- Al día siguiente vuelve a poder.
update public.calendar_events set created_at = now() - interval '25 hours' where owner_id = :'dani';
select tests.authenticate_as(:'dani');
select lives_ok(format($$insert into public.calendar_events (owner_id, title, starts_at, ends_at) values (%L, 'Un día después', now(), now())$$, :'dani'), 'pasado el día, la cuenta vuelve a poder crear');
reset role;

-- 8) Vaciar la agenda, la función del tope que nadie llama suelta, y la descarga de mis datos incluye la agenda.
delete from public.calendar_events where owner_id = :'cata';
select is((select count(*)::int from public.calendar_events where owner_id = :'cata'), 0, 'el dueño puede vaciar su agenda');
select ok(not has_function_privilege('anon', 'public.calendar_events_limit()', 'EXECUTE'), 'un visitante no llama a la función del tope');
select tests.authenticate_as(:'ana');
select is(jsonb_array_length(public.export_my_data() -> 'calendar_events'), 2, 'la descarga de mis datos incluye mis eventos');
select is((public.export_my_data() -> 'calendar_events' -> 0 ->> 'title'), 'Entrevista técnica', 'con su título');
reset role;

select * from finish();
rollback;
