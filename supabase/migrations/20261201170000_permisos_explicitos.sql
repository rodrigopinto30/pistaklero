-- Permisos explícitos, igual en la base local y en la nube.
--
-- Los proyectos de Supabase creados desde mayo de 2026 ya no dan permisos automáticos sobre las
-- tablas nuevas de `public` a anon, authenticated ni service_role. Las migraciones ya le quitan todo
-- a anon y authenticated y les dan solo lo que necesitan. service_role, en cambio, dependía de esos
-- permisos automáticos. El servidor lo usa para la cola de emails, la importación, las visitas a
-- ofertas, las fotos y el panel de admin. Saltea RLS y nunca llega al navegador.

grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- De acá en adelante, ninguna tabla nueva recibe permisos automáticos, ni acá ni en la nube: cada
-- migración da los suyos (también a service_role). El test 39 avisa si falta alguno.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated, service_role;
