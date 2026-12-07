-- Salario estimado (tanda 11): si una oferta publicada no informa el salario, Pistaklero muestra una
-- referencia calculada con ofertas parecidas que sí lo publicaron.
-- - Parecidas: mismo seniority, título parecido (trigramas, similitud >= 0,45: "Analista de datos" y
--   "Analista de Datos Sr" sí; "Analista de datos" y "Analista contable" no), publicadas en los
--   últimos 12 meses, y del mismo lugar (algún país en común; o, si la oferta es global o no dice
--   dónde, otras globales o sin país).
-- - Se compara en una sola moneda, período y modalidad (bruto o neto): la combinación más común.
-- - Del punto medio de cada rango: la mediana y el rango del medio (percentiles 25 a 75), redondeados.
-- - Mínimo 5 ofertas de al menos 3 empresas: con menos no se muestra nada (ni sería confiable, ni se
--   debe poder deducir el salario de una oferta puntual).
-- Lee ofertas que quien consulta no puede ver (las finalizadas), por eso es security definer; solo
-- devuelve números agregados.

create extension if not exists pg_trgm with schema extensions;

/** Redondea a 2 cifras significativas: 1.234 → 1.200; 1.234.567 → 1.200.000; 27,5 → 28. */
create function public.round_salary(p_value numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case
    when p_value is null or p_value <= 0 then p_value
    else round(p_value / power(10::numeric, floor(log(p_value)) - 1)) * power(10::numeric, floor(log(p_value)) - 1)
  end;
$$;

create function public.job_salary_estimate(p_job_id uuid)
returns table (
  salary_low numeric,
  salary_median numeric,
  salary_high numeric,
  currency public.currency,
  period public.salary_period,
  basis public.salary_basis,
  sample int
)
language sql
stable
security definer
set search_path = ''
as $$
  with target as (
    select j.id, j.seniority, lower(extensions.unaccent(j.title)) as title, j.countries
    from public.jobs j
    where j.id = p_job_id and j.status = 'published' and j.salary_min is null
  ),
  comparable as (
    select c.company_id, c.salary_currency, c.salary_period, c.salary_basis, (c.salary_min + c.salary_max) / 2 as mid
    from target t
    join public.jobs c
      on c.id <> t.id
      and c.seniority = t.seniority
      and c.salary_min is not null
      and c.status in ('published', 'closed', 'ended')
      and c.published_at >= now() - interval '12 months'
      and extensions.similarity(lower(extensions.unaccent(c.title)), t.title) >= 0.45
      and case when cardinality(t.countries) > 0 then c.countries && t.countries else cardinality(c.countries) = 0 end
  ),
  grouped as (
    select
      salary_currency,
      salary_period,
      salary_basis,
      count(*)::int as n,
      count(distinct company_id) as companies,
      percentile_cont(0.25) within group (order by mid) as p25,
      percentile_cont(0.5) within group (order by mid) as p50,
      percentile_cont(0.75) within group (order by mid) as p75
    from comparable
    group by salary_currency, salary_period, salary_basis
  )
  select
    public.round_salary(p25::numeric),
    public.round_salary(p50::numeric),
    public.round_salary(p75::numeric),
    salary_currency,
    salary_period,
    salary_basis,
    n
  from grouped
  where n >= 5 and companies >= 3
  order by n desc, companies desc, salary_currency, salary_period, salary_basis
  limit 1;
$$;

revoke execute on function public.job_salary_estimate(uuid) from public;
grant execute on function public.job_salary_estimate(uuid) to anon, authenticated;

-- Para no recorrer todas las ofertas: se filtra primero por seniority y fecha.
create index jobs_salary_estimate_idx on public.jobs (seniority, published_at) where salary_min is not null;
