begin;
\ir ../support/helpers.inc

select plan(14);

select tests.create_user('rrhh@talento.pgtap.test') as owner \gset
select tests.authenticate_as(:'owner');
select public.create_company('Talento Pgtap', 'https://talento.pgtap.test', 'es') as company \gset
reset role;

-- Tres candidatas: pública, solo empresas y oculta.
select tests.create_profile('pub@talento.pgtap.test', 'candidate') as pub \gset
select tests.create_profile('emp@talento.pgtap.test', 'candidate') as emp \gset
select tests.create_profile('oculta@talento.pgtap.test', 'candidate') as oculta \gset
insert into public.people (user_id, first_name, last_name) values
  (:'pub', 'Paula', 'Talentopgtap'), (:'emp', 'Ema', 'Talentopgtap'), (:'oculta', 'Olga', 'Talentopgtap');
insert into public.candidates (user_id, slug, headline, visibility) values
  (:'pub', 'pub-talento-pgtap', 'Frontend', 'public'),
  (:'emp', 'emp-talento-pgtap', 'Backend', 'companies_only'),
  (:'oculta', 'oculta-talento-pgtap', 'Datos', 'hidden');
insert into public.candidate_skills (candidate_id, skill_id) select :'pub', id from public.skills where slug = 'react';

select tests.authenticate_as(:'owner');
select is((select count(*)::int from public.talent_cards('talentopgtap')), 2, 'la empresa ve a quienes no se ocultaron');
select is((select full_name from public.talent_cards('talentopgtap', 'react')), 'Paula Talentopgtap', 'filtra por habilidad');
reset role;

-- Si la candidata bloquea a la empresa, deja de aparecer.
insert into public.candidate_blocked_companies (candidate_id, company_id) values (:'emp', :'company');
select tests.authenticate_as(:'owner');
select is((select count(*)::int from public.talent_cards('talentopgtap')), 1, 'los bloqueos se respetan');
reset role;

-- Quien no es empresa también explora, pero ve solo los perfiles públicos (no los «solo empresas» ni los ocultos).
select tests.authenticate_as(:'emp');
select is((select full_name from public.talent_cards('talentopgtap')), 'Paula Talentopgtap', 'una candidata ve solo a quienes son públicos');
reset role;
select tests.authenticate_as_anon();
select is((select count(*)::int from public.talent_cards('talentopgtap')), 1, 'un visitante también, y solo ve públicos');
reset role;

select tests.authenticate_as(:'owner');
select is((select count(*)::int from public.talent_cards('talentopgtap', p_availability => 'not_looking')), 0, 'filtra por disponibilidad');
reset role;

-- Diez perfiles públicos más: el visitante recibe una muestra (8 filas, sin desplazamiento y sin el total).
do $$
declare
  v_id uuid;
begin
  for i in 1..10 loop
    v_id := tests.create_profile(format('cap%s@talento.pgtap.test', i), 'candidate');
    insert into public.people (user_id, first_name, last_name) values (v_id, 'Cap' || i, 'Capatalento');
    insert into public.candidates (user_id, slug, headline, visibility) values (v_id, format('cap-%s-talento-pgtap', i), 'Datos', 'public');
  end loop;
end $$;

select tests.authenticate_as_anon();
select is((select count(*)::int from public.talent_cards('capatalento', p_limit => 60)), 8, 'el visitante recibe como máximo 8 filas');
select is((select max(total_count)::int from public.talent_cards('capatalento')), 9, 'y el total queda tapado: 9 quiere decir «hay más de 8»');
select is((select count(*)::int from public.talent_cards('capatalento', p_offset => 8)), 8, 'el desplazamiento no le sirve para ver el resto');
reset role;

-- Con sesión pero sin bienvenida terminada, o con la cuenta suspendida, también es solo la muestra.
select tests.create_user('sinperfil@talento.pgtap.test') as sinperfil \gset
select tests.create_profile('susp@talento.pgtap.test', 'candidate') as susp \gset
update public.profiles set suspended_at = now() where id = :'susp';
select tests.authenticate_as(:'sinperfil');
select is((select count(*)::int from public.talent_cards('capatalento', p_limit => 60)), 8, 'sin la bienvenida terminada, solo la muestra');
select is((select max(total_count)::int from public.talent_cards('capatalento')), 9, 'con el total tapado');
reset role;
select tests.authenticate_as(:'susp');
select is((select count(*)::int from public.talent_cards('capatalento', p_limit => 60)), 8, 'una cuenta suspendida, también solo la muestra');
reset role;

select tests.authenticate_as(:'emp');
select is((select count(*)::int from public.talent_cards('capatalento')), 10, 'con sesión se ven todos');
select is((select max(total_count)::int from public.talent_cards('capatalento')), 10, 'con el total real');
reset role;

select * from finish();
rollback;
