begin;

-- En la nube las tablas nuevas no reciben permisos automáticos: cada migración tiene que darlos.
-- Si falta alguno, el servidor (service_role) recibe "permission denied" solo en producción.
select plan(3);

select ok(
  not exists (
    select 1
    from pg_default_acl d
    join pg_namespace n on n.oid = d.defaclnamespace
    cross join lateral aclexplode(d.defaclacl) a
    where n.nspname = 'public'
      and d.defaclrole = 'postgres'::regrole
      and d.defaclobjtype in ('r', 'S')
      and a.grantee in ('anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole)
  ),
  'las tablas nuevas no reciben permisos automáticos (como en la nube)'
);

select is(
  array(
    select c.relname::text
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p', 'v', 'm')
      and not (
        has_table_privilege('service_role', c.oid, 'select')
        and has_table_privilege('service_role', c.oid, 'insert')
        and has_table_privilege('service_role', c.oid, 'update')
        and has_table_privilege('service_role', c.oid, 'delete')
      )
    order by 1
  ),
  '{}'::text[],
  'el servidor puede leer y escribir todas las tablas'
);

select is(
  array(
    select s.sequencename::text
    from pg_sequences s
    where s.schemaname = 'public'
      and not has_sequence_privilege('service_role', format('%I.%I', s.schemaname, s.sequencename), 'usage')
    order by 1
  ),
  '{}'::text[],
  'y usar sus secuencias'
);

select * from finish();
rollback;
