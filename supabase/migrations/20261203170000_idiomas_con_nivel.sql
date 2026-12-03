-- Idiomas con nivel (como LinkedIn): cada idioma es {"code": "en", "level": "full_professional"}.
-- El nivel puede faltar (null): así quedan los que ya estaban cargados, que no tenían nivel.
create function public.languages_valid(p_languages jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p_languages) = 'array'
    and jsonb_array_length(p_languages) <= 20
    and not exists (
      select 1 from jsonb_array_elements(p_languages) as item
      where jsonb_typeof(item) <> 'object'
         or coalesce(item ->> 'code', '') !~ '^[a-z]{2,3}$'
         or (item ? 'level' and item -> 'level' <> 'null'::jsonb
             and item ->> 'level' not in ('elementary', 'limited_working', 'professional_working', 'full_professional', 'native'))
         or (select count(*) from jsonb_object_keys(item)) > 2
    )
    and (select count(distinct item ->> 'code') from jsonb_array_elements(p_languages) as item) = jsonb_array_length(p_languages);
$$;

-- La conversión no puede usar subconsultas: va en una función aparte, que se borra al final.
create function public.languages_from_codes(p_codes text[])
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', code, 'level', null) order by ordinality), '[]'::jsonb)
  from unnest(p_codes) with ordinality as code;
$$;

alter table public.candidates drop constraint candidates_languages_check;
alter table public.candidates alter column languages drop default;
alter table public.candidates alter column languages type jsonb using public.languages_from_codes(languages);
alter table public.candidates alter column languages set default '[]'::jsonb;
alter table public.candidates add constraint candidates_languages_valid check (public.languages_valid(languages));

drop function public.languages_from_codes(text[]);
