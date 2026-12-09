-- Una sola área de trabajo por persona (antes, hasta 3). La columna sigue siendo una lista (de 0 o 1)
-- para no cambiar quién la lee ni la bienvenida (onboard_candidate recibe p_areas).
-- Quienes habían elegido más de una (se guardaban en orden alfabético, no por preferencia) vuelven a
-- elegir: se les borra el área y les llega el aviso "Completá tu área de trabajo".

with cleared as (
  update public.candidates set areas = '{}'
  where cardinality(areas) > 1
  returning user_id, setup_completed_at
)
select public.notify(c.user_id, 'complete_profile', '{"field": "areas"}'::jsonb, 'complete_profile:areas')
from cleared c
join public.profiles p on p.id = c.user_id
where c.setup_completed_at is not null and p.suspended_at is null;

alter table public.candidates drop constraint candidates_areas_check;
alter table public.candidates add constraint candidates_areas_check check (
  cardinality(areas) <= 1
  and areas <@ array['technology', 'data', 'design', 'product', 'telecom', 'marketing', 'sales', 'admin_finance', 'hr',
                      'legal', 'logistics', 'engineering', 'health', 'education', 'other']
);
