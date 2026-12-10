-- Tableros sincronizados (Greenhouse, Lever, Ashby, Workable): una oferta en varias ubicaciones guarda
-- todos sus países (antes, solo el primero). La app manda `countries` (lista); si llega el `country`
-- de antes (un solo país), se sigue aceptando. Misma firma: se reemplaza.

-- Los países, sin vacíos (array_to_string los saltea, así que el check de antes no los veía).
alter table public.jobs drop constraint jobs_countries_valid;
alter table public.jobs add constraint jobs_countries_valid check (
  cardinality(countries) <= 30
  and array_position(countries, null) is null
  and array_to_string(countries, ',') ~ '^([A-Z]{2}(,[A-Z]{2})*)?$'
);
create or replace function public.sync_import_source(p_source_id uuid, p_jobs jsonb, p_skipped int default 0)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source public.import_sources%rowtype;
  v_job jsonb;
  v_external_id text;
  v_ids text[] := '{}';
  v_inserted boolean;
  v_created int := 0;
  v_updated int := 0;
  v_skipped int := greatest(coalesce(p_skipped, 0), 0);
  v_closed int := 0;
  v_result jsonb;
begin
  select * into v_source from public.import_sources where id = p_source_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_jobs) is distinct from 'array' then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  for v_job in select value from jsonb_array_elements(p_jobs) limit 500 loop
    begin
      v_external_id := lower(v_source.board_token) || ':' || (v_job ->> 'externalId');
      v_inserted := null;
      insert into public.jobs (company_id, source, status, title, summary, language, seniority, employment_type, work_mode,
        countries, city, salary_min, salary_max, salary_currency, salary_period, salary_basis, valid_through,
        external_url, external_provider, external_id, import_source_id)
      values (
        v_source.company_id, 'imported', 'published', v_job ->> 'title', coalesce(v_job ->> 'summary', ''),
        (v_job ->> 'language')::public.app_locale, (v_job ->> 'seniority')::public.seniority,
        (v_job ->> 'employmentType')::public.employment_type, (v_job ->> 'workMode')::public.work_mode,
        case
          when jsonb_typeof(v_job -> 'countries') = 'array'
            -- Sin vacíos ni repetidos, en el orden en que llegan.
            then array(
              select c from jsonb_array_elements_text(v_job -> 'countries') with ordinality as e(c, i)
              where c is not null group by c order by min(i) limit 30
            )
          else coalesce(array_remove(array[v_job ->> 'country'], null), '{}')
        end,
        v_job ->> 'city',
        (v_job ->> 'salaryMin')::numeric, (v_job ->> 'salaryMax')::numeric,
        (v_job ->> 'salaryCurrency')::public.currency, (v_job ->> 'salaryPeriod')::public.salary_period,
        case when v_job ->> 'salaryMin' is not null then 'gross'::public.salary_basis end,
        now() + interval '30 days', v_job ->> 'url', v_source.provider, v_external_id, v_source.id
      )
      on conflict (external_provider, external_id) do update set
        title = excluded.title,
        summary = excluded.summary,
        language = excluded.language,
        seniority = excluded.seniority,
        employment_type = excluded.employment_type,
        work_mode = excluded.work_mode,
        countries = excluded.countries,
        city = excluded.city,
        salary_min = excluded.salary_min,
        salary_max = excluded.salary_max,
        salary_currency = excluded.salary_currency,
        salary_period = excluded.salary_period,
        salary_basis = excluded.salary_basis,
        external_url = excluded.external_url,
        -- Una oferta dura como mucho 90 días desde que se creó.
        valid_through = least(excluded.valid_through, public.jobs.created_at + interval '90 days'),
        -- Si reaparece en el tablero, vuelve a publicarse; lo que ocultó la moderación sigue oculto.
        status = case
          when public.jobs.status = 'hidden' then public.jobs.status
          when least(excluded.valid_through, public.jobs.created_at + interval '90 days') <= now() then public.jobs.status
          else 'published'::public.job_status
        end,
        updated_at = now()
      -- Nunca pisa una oferta de otro tablero.
      where public.jobs.import_source_id = v_source.id
      returning (xmax = 0) into v_inserted;

      if v_inserted is null then
        v_skipped := v_skipped + 1;
      else
        v_ids := v_ids || v_external_id;
        if v_inserted then v_created := v_created + 1; else v_updated := v_updated + 1; end if;
      end if;
    exception
      when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range
           or string_data_right_truncation or raise_exception then
        v_skipped := v_skipped + 1;
    end;
  end loop;

  update public.jobs set status = 'closed'
  where import_source_id = v_source.id and status = 'published' and not (external_id = any (v_ids));
  get diagnostics v_closed = row_count;

  v_result := jsonb_build_object('created', v_created, 'updated', v_updated, 'skipped', v_skipped, 'closed', v_closed);
  update public.import_sources
  set last_attempt_at = now(), last_synced_at = now(), last_error = null, last_result = v_result
  where id = v_source.id;
  return v_result;
end;
$$;
