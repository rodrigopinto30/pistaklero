#!/usr/bin/env bash
# Prueba que una copia de scripts/backup.sh se puede restaurar: levanta un Supabase local nuevo y vacío
# (en otros puertos, así convive con el de desarrollo), restaura la base y los archivos con
# scripts/backup-restore.sh, y compara tabla por tabla la cantidad de filas con las del volcado.
#
#   bash scripts/backup-verify.sh <carpeta>
#
# Solo imprime nombres de tablas, nunca datos ni cantidades: los logs de GitHub Actions son públicos.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

dir="${1:?Uso: bash scripts/backup-verify.sh <carpeta>}"
dir="${dir%/}"
stack="$dir-verificacion"
supabase() { pnpm exec supabase --workdir "$stack" "$@"; }

rm -rf "$stack"
mkdir -p "$stack"
trap 'supabase stop --no-backup >/dev/null 2>&1 || true; rm -rf "$stack"' EXIT

echo "▸ Supabase vacío para restaurar…"
supabase init >/dev/null
# 543xx → 553xx: no choca con el Supabase de desarrollo.
sed -i -E 's/\b543([0-9]{2})\b/553\1/g' "$stack/supabase/config.jsonc"
# Las mismas versiones de Auth y Storage que producción (las anotó scripts/backup.sh): sus tablas cambian
# entre versiones y el volcado trae las columnas de producción.
mkdir -p "$stack/supabase/.temp"
for service in auth storage; do
  version=$(node -e 'const m = require(process.argv[1]); process.stdout.write(m.versions?.[process.argv[2]] ?? "")' "$(realpath "$dir/manifest.json")" "$service")
  file=$([ "$service" = auth ] && echo gotrue-version || echo storage-version)
  if [ -n "$version" ]; then
    echo "$version" > "$stack/supabase/.temp/$file"
    echo "  $service: $version (la de producción)"
  else
    echo "  $service: no sé qué versión usa producción; va la de la CLI"
  fi
done
supabase start -x realtime,imgproxy,mailpit,postgrest,postgres-meta,studio,edge-runtime,logflare,vector,supavisor >/dev/null
eval "$(supabase status -o env | grep -E '^(API_URL|DB_URL|SECRET_KEY)=')"

RESTORE_DB_URL="$DB_URL" RESTORE_SUPABASE_URL="$API_URL" RESTORE_SECRET_KEY="$SECRET_KEY" \
  bash scripts/backup-restore.sh "$dir" </dev/null

echo "▸ Comparando filas…"
# Filas por tabla en el volcado: en COPY, una fila es una línea (los saltos de línea van escapados).
expected=$(awk '/^COPY / { table = $2; rows = 0; inside = 1; next } inside && /^\\\.$/ { print table, rows; inside = 0; next } inside { rows++ }' "$dir/data.sql")
query=$(echo "$expected" | awk '{ printf "%sselect %s as t, count(*) as n from %s", (NR > 1 ? " union all " : ""), "\x27" $1 "\x27", $1 }')
docker pull -q postgres:17-alpine >/dev/null
actual=$(docker run --rm -i --network host -e DB_URL="$DB_URL" postgres:17-alpine \
  sh -c 'psql "$DB_URL" -At -F " " -f -' <<<"$query;")
differ=$(diff <(echo "$expected" | sort) <(echo "$actual" | sort) | grep -E '^[<>]' | awk '{ print $2 }' | sort -u || true)
if [ -n "$differ" ]; then
  echo "✘ No coinciden las filas de: $(tr "\n" " " <<<"$differ")" >&2
  exit 1
fi
echo "✔ La copia se restauró completa: $(echo "$expected" | wc -l) tablas con las mismas filas."
