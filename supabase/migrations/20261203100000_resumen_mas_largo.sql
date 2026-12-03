-- Las tarjetas de publicaciones muestran entre ~30 y ~120 palabras según la publicación (así la
-- grilla intercalada se ve despareja a propósito). El resumen guardado pasa de 280 a 1000
-- caracteres; el corte de cada tarjeta lo hace la app (src/lib/posts/card-excerpt.ts).
alter table public.posts drop column excerpt;
alter table public.posts add column excerpt text generated always as (
  left(trim(regexp_replace(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(
            regexp_replace(body, '<[^>]+>', '', 'g'),                    -- etiquetas (subrayado, colores)
            '!\[[^\]]*\]\([^)]*\)', '', 'g'),                         -- imágenes (GIFs)
          '\[([^\]]*)\]\([^)]*\)', '\1', 'g'),                       -- [texto](url) → texto
        '(^|\n)\s*([-+*]|\d+\.)\s+', '\1', 'g'),                      -- viñetas de listas
      '[#*_>`~|]+', '', 'g'),                                         -- títulos y énfasis
    '\s+', ' ', 'g')), 1000)
) stored;
