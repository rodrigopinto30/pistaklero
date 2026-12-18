begin;
\ir ../support/helpers.inc

select plan(4);

select ok('feature_announcement' = any(enum_range(null::public.notification_kind)::text[]), 'existe el tipo de aviso de novedades');

-- Lo crea el sistema para una persona; ella lo ve, y nadie puede crearse uno desde la app.
select tests.create_profile('empresa@novedades.pgtap.test', 'recruiter') as u \gset
select lives_ok(
  format($$select public.notify(%L, 'feature_announcement', '{"feature": "job_schedule"}'::jsonb, 'feature_announcement:job_schedule')$$, :'u'),
  'el sistema le avisa a una persona'
);
select tests.authenticate_as(:'u');
select is((select count(*) from public.notifications where kind = 'feature_announcement'), 1::bigint, 'la persona ve su aviso');
select throws_ok(
  format($$insert into public.notifications (user_id, kind, data) values (%L, 'feature_announcement', '{}'::jsonb)$$, :'u'),
  '42501', null, 'nadie se crea un aviso desde la app'
);
reset role;

select * from finish();
rollback;
