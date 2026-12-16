-- La descripción de una oferta importada (`summary`) pasa de 600 a 8000 caracteres, como la de las
-- ofertas de empresas: no entraban los beneficios. Con las etiquetas de formato puede ocupar hasta el
-- triple. Como ahora puede llevar etiquetas (color, subrayado), el buscador se las saca también a ella.

alter table public.jobs
  drop constraint jobs_summary_check,
  add constraint jobs_summary_check check (char_length(summary) <= 24000);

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
