-- Calculadora de salario deseado (para candidatos, con o sin cuenta): cuánto se paga en las ofertas de
-- Pistaklero para un área, una experiencia y, si se quiere, un país.
-- - Mismas reglas que el salario estimado de una oferta: ofertas con el rango completo, publicadas en los
--   últimos 12 meses (publicadas, cerradas o con la búsqueda finalizada; no las ocultas, borradores ni
--   eliminadas), una sola moneda, período y bruto/neto (la combinación más común), mediana y rango del medio
--   (percentiles 25 a 75) redondeados, y como mínimo 5 ofertas de 3 empleadores distintos.
-- - Para que no se la pueda manipular con cuentas descartables (publicar, cerrar y cambiar el salario sin
--   que se vea): solo cuentan ofertas de empresas activas y verificadas (la verificación pide el dominio de
--   la empresa), y ningún empleador puede aportar más de la mitad de las ofertas del grupo.
-- - Con país: cuentan las que lo incluyen, las de una región que lo incluye y las globales. Si en ese país no
--   alcanza, se amplía a todos los países y se devuelve `scope = 'any'` para que la app lo avise. Si ni así
--   alcanza, no devuelve nada.
-- - Empleadores distintos: las importadas están todas a nombre de la empresa oficial, así que se cuenta el
--   nombre escrito de su empresa, sin mayúsculas, signos ni «S.A.»/«SRL»/«Inc» al final (las confidenciales,
--   todas juntas como una sola).
-- Lee ofertas que quien consulta ya no puede ver (las finalizadas), por eso es security definer. Solo devuelve
-- números de grupos de al menos 3 empleadores, nunca una oferta puntual ni quién la publicó.

create function public.salary_reference(p_area text, p_seniority public.seniority, p_country text default null)
returns table (
  salary_low numeric,
  salary_median numeric,
  salary_high numeric,
  currency public.currency,
  period public.salary_period,
  basis public.salary_basis,
  sample int,
  scope text
)
language sql
stable
security definer
set search_path = ''
as $$
  with base as (
    select
      case
        when j.external_employer then 'x:' || coalesce(
          nullif(regexp_replace(
            regexp_replace(lower(j.employer_name), '[\s.,]+(s\.?a\.?s?|s\.?r\.?l|inc|llc|ltda?|gmbh|corp|co)[\s.]*$', ''),
            '[^a-z0-9]', '', 'g'), ''),
          '?')
        else 'c:' || j.company_id::text
      end as employer,
      j.salary_currency, j.salary_period, j.salary_basis,
      (j.salary_min + j.salary_max) / 2 as mid,
      j.countries, j.regions, j.is_global
    from public.jobs j
    join public.companies c on c.id = j.company_id and c.status = 'active' and c.verified_at is not null
    where j.area = p_area
      and j.seniority = p_seniority
      and j.salary_min is not null
      and j.salary_max is not null
      and j.status in ('published', 'closed', 'ended')
      and j.deleted_at is null
      and j.published_at >= now() - interval '12 months'
  ),
  scoped as (
    select 1 as stage, b.* from base b
    where p_country ~ '^[A-Z]{2}$'
      and (p_country = any (b.countries)
           or b.is_global
           or exists (select 1 from public.region_countries rc where rc.region = any (b.regions) and rc.country = p_country))
    union all
    select 2 as stage, b.* from base b
  ),
  counted as (
    select s.*,
      count(*) over (partition by s.stage, s.salary_currency, s.salary_period, s.salary_basis, s.employer) as employer_offers
    from scoped s
  ),
  grouped as (
    select
      stage,
      salary_currency,
      salary_period,
      salary_basis,
      count(*)::int as n,
      count(distinct employer) as employers,
      max(employer_offers) as top_employer,
      percentile_cont(0.25) within group (order by mid) as p25,
      percentile_cont(0.5) within group (order by mid) as p50,
      percentile_cont(0.75) within group (order by mid) as p75
    from counted
    group by stage, salary_currency, salary_period, salary_basis
  )
  select
    public.round_salary(p25::numeric),
    public.round_salary(p50::numeric),
    public.round_salary(p75::numeric),
    salary_currency,
    salary_period,
    salary_basis,
    n,
    case stage when 1 then 'country' else 'any' end
  from grouped
  where n >= 5 and employers >= 3 and top_employer * 2 <= n
  order by stage, n desc, employers desc, salary_currency, salary_period, salary_basis
  limit 1;
$$;

revoke execute on function public.salary_reference(text, public.seniority, text) from public;
grant execute on function public.salary_reference(text, public.seniority, text) to anon, authenticated;

-- Para no recorrer todas las ofertas: se filtra primero por área, nivel y fecha.
create index jobs_salary_reference_idx on public.jobs (area, seniority, published_at) where salary_min is not null;
