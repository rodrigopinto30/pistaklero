begin;
\ir ../support/helpers.inc

select plan(17);

select tests.create_user('rrhh@horario.pgtap.test') as rrhh \gset
select tests.authenticate_as(:'rrhh');
select public.onboard_recruiter('Rita', '', 'Horaria', 'Horario SA', 'https://horario.pgtap.test', 'es') as empresa \gset
insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, status)
values (:'empresa', 'Puesto con horario', 'es', 'junior', 'full_time', 'remote', 'draft')
returning id as job \gset

select lives_ok(
  format($$update public.jobs set work_hours_start = '09:00', work_hours_end = '18:00', work_timezone = 'America/Argentina/Buenos_Aires', flexible_hours = true where id = %L$$, :'job'),
  'la empresa carga horario, zona horaria y horario flexible'
);
select is((select work_hours_start::text || '-' || work_hours_end::text || ' ' || work_timezone from public.jobs where id = :'job'), '09:00:00-18:00:00 America/Argentina/Buenos_Aires', 'queda guardado');
select lives_ok(
  format($$update public.jobs set work_hours_start = '22:00', work_hours_end = '06:00' where id = %L$$, :'job'),
  'el horario puede cruzar la medianoche'
);
select lives_ok(
  format($$update public.jobs set work_hours_start = null, work_hours_end = null where id = %L$$, :'job'),
  'se pueden sacar las horas y dejar solo la zona horaria'
);
select throws_ok(
  format($$update public.jobs set work_hours_start = '09:00' where id = %L$$, :'job'),
  '23514', null, 'una sola hora, no'
);
select throws_ok(
  format($$update public.jobs set work_hours_start = '09:00', work_hours_end = '09:00' where id = %L$$, :'job'),
  '23514', null, 'la misma hora de inicio y de fin, no'
);
select throws_ok(
  format($$update public.jobs set work_hours_start = '09:00', work_hours_end = '18:00', work_timezone = null where id = %L$$, :'job'),
  '23514', null, 'las horas sin zona horaria, no'
);
select throws_ok(
  format($$update public.jobs set work_hours_start = '09:00:30', work_hours_end = '18:00' where id = %L$$, :'job'),
  '23514', null, 'las horas con segundos, no'
);
select throws_ok(
  format($$update public.jobs set work_hours_start = '00:00', work_hours_end = '24:00' where id = %L$$, :'job'),
  '23514', null, 'tampoco las 24:00'
);
select throws_ok(
  format($$update public.jobs set work_timezone = 'no es una zona' where id = %L$$, :'job'),
  '23514', null, 'una zona con formato inválido, no'
);
select throws_ok(
  format($$update public.jobs set work_timezone = %L where id = %L$$, repeat('A', 65), :'job'),
  '23514', null, 'ni una zona demasiado larga'
);
select lives_ok(
  format($$update public.jobs set work_timezone = null where id = %L$$, :'job'),
  'se puede sacar la zona horaria si no hay horas'
);

-- Una oferta que no dice nada del horario (como todas las que ya existían) queda sin horario y sin horario flexible.
insert into public.jobs (company_id, title, language, seniority, employment_type, work_mode, status)
values (:'empresa', 'Puesto sin horario', 'es', 'junior', 'full_time', 'remote', 'draft')
returning id as job2 \gset
select is((select row(work_hours_start, work_hours_end, work_timezone, flexible_hours)::text from public.jobs where id = :'job2'), '(,,,f)', 'sin horario ni horario flexible por defecto');
reset role;

-- Otra persona (candidata) no puede cambiarlo; anónimo lo lee en una oferta publicada.
update public.jobs set status = 'published', work_hours_start = '10:00', work_hours_end = '19:00', work_timezone = 'Europe/Madrid' where id = :'job';
select tests.create_user('cand@horario.pgtap.test') as cand \gset
select tests.authenticate_as(:'cand');
update public.jobs set work_hours_start = '01:00' where id = :'job';
reset role;
select is((select work_hours_start::text from public.jobs where id = :'job'), '10:00:00', 'una candidata no puede cambiar el horario de una oferta ajena');

-- Otra empresa tampoco: su update no toca la fila (la política solo deja editar las ofertas de la propia empresa).
select tests.create_user('rrhh2@horario.pgtap.test') as rrhh2 \gset
select tests.authenticate_as(:'rrhh2');
select public.onboard_recruiter('Raul', '', 'Otro', 'Otra Empresa SA', 'https://otra.horario.pgtap.test', 'es') as otra \gset
update public.jobs set work_hours_start = '02:00', work_timezone = 'Asia/Tokyo' where id = :'job';
reset role;
select is((select work_hours_start::text || ' ' || work_timezone from public.jobs where id = :'job'), '10:00:00 Europe/Madrid', 'otra empresa no puede cambiar el horario de una oferta ajena');

select tests.authenticate_as_anon();
select is((select work_timezone from public.jobs where id = :'job'), 'Europe/Madrid', 'sin ingresar se ve el horario de una oferta publicada');
select throws_ok(
  format($$update public.jobs set work_hours_start = '01:00' where id = %L$$, :'job'),
  '42501', null, 'sin ingresar no se puede escribir el horario'
);
reset role;

select * from finish();
rollback;
