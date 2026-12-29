-- Editar una oferta importada a mano. El admin ya podía cambiar casi todos sus datos (título, descripción, lugar,
-- salario, cierre, enlace…): faltaba el permiso de columna para el nombre escrito de la empresa y su sitio, que
-- hasta ahora solo se cargaban al crear la oferta.
--
-- Quién puede editar no cambia: la política de UPDATE de `jobs` deja a cada empresa editar solo sus ofertas
-- propias (nativas) y al admin cualquiera. El constraint `jobs_external_employer` impide escribir un nombre en
-- una oferta propia, y `external_employer` sigue sin permiso de UPDATE: una oferta no pasa de propia a externa
-- (ni al revés). El trigger de búsqueda ya vuelve a calcular el buscador si cambia el nombre.

grant update (employer_name, employer_website) on public.jobs to authenticated;
