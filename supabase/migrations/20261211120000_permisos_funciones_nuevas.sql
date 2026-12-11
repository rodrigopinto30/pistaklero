-- Permisos por defecto de las funciones nuevas, iguales en todos los entornos.
--
-- 20261211100000 sacó EXECUTE a PUBLIC y a anon. En una base creada desde cero (CI y quizás producción)
-- las cuentas también lo recibían solo a través de PUBLIC, así que las funciones nuevas quedaban
-- cerradas para ellas. Acá se da explícito: cuentas y servidor sí, visitantes nunca (a propósito, con
-- su grant y en la lista del pgTAP 63_superficie_publica).
alter default privileges for role postgres in schema public grant execute on functions to authenticated, service_role;

-- La versión vieja de los clics: el código en producción ya usa register_external_click (cfc16de).
drop function public.record_external_click(uuid);
