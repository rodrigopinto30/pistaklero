-- Aviso a las empresas que ya subieron ofertas: ahora pueden indicar el horario y la zona horaria (y elegir entre
-- todos los países y marcar «Contractor»). Es un envío único.
-- Va separado del tipo de aviso y se corre después de publicar el código que sabe mostrarlo: con el código anterior
-- en línea, un aviso de un tipo desconocido rompería la página de notificaciones.
-- Reciben el aviso las personas de equipos de empresas activas (no la oficial) con al menos una oferta propia que
-- no esté eliminada (en borrador, publicada, oculta o finalizada), si su cuenta no está suspendida y no lo recibieron antes.
-- Se corre una sola vez (la migración queda registrada y no se repite).

select public.notify(m.user_id, 'feature_announcement', '{"feature": "job_schedule"}'::jsonb, 'feature_announcement:job_schedule')
from public.company_members m
join public.companies c on c.id = m.company_id
join public.profiles p on p.id = m.user_id
where c.status = 'active'
  and not c.is_official
  and p.suspended_at is null
  and exists (select 1 from public.jobs j where j.company_id = c.id and j.source = 'native' and j.deleted_at is null)
  and not exists (
    select 1 from public.notifications n
    where n.user_id = m.user_id and n.kind = 'feature_announcement' and n.data ->> 'feature' = 'job_schedule'
  );
