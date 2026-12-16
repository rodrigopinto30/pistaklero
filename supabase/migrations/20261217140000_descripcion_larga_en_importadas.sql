-- La descripción de una oferta importada (`summary`) pasa de 600 a 8000 caracteres visibles (con las
-- etiquetas de formato, hasta el triple): no entraban los beneficios. El tope grande es solo para las
-- importadas: en las propias `summary` no se muestra y una empresa no puede usarlo para llenar el
-- buscador con texto que nadie ve. Como ahora puede llevar etiquetas (color, subrayado), el buscador se
-- las saca también a ella.

alter table public.jobs
  drop constraint jobs_summary_check,
  add constraint jobs_summary_check check (char_length(summary) <= case when source = 'imported' then 24000 else 600 end);

CREATE OR REPLACE FUNCTION public.refresh_job_search_vector(p_job_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_config regconfig;
begin
  select case j.language when 'en' then 'pg_catalog.english'::regconfig else 'pg_catalog.spanish'::regconfig end
  into v_config from public.jobs j where j.id = p_job_id;

  update public.jobs j
  set search_vector =
    setweight(to_tsvector(v_config, extensions.unaccent(j.title)), 'A')
    || setweight(to_tsvector(v_config, extensions.unaccent(case when j.external_employer then coalesce(j.employer_name, '') else c.name end)), 'B')
    || setweight(to_tsvector(v_config, extensions.unaccent(coalesce((
         select string_agg(r.name, ' ') from public.job_requirements r where r.job_id = j.id), ''))), 'B')
    || setweight(to_tsvector(v_config, extensions.unaccent(regexp_replace(j.description || ' ' || j.summary, '<[^>]+>', ' ', 'g'))), 'C')
  from public.companies c
  where j.id = p_job_id and c.id = j.company_id;
end;
$function$;
