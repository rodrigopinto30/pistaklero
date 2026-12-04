#!/usr/bin/env bash
# Saca una copia de producción: la base (usuarios incluidos) y los archivos de los buckets.
# La corre todos los días .github/workflows/copia-diaria.yml; a mano:
#
#   BACKUP_DB_URL=... BACKUP_SUPABASE_URL=https://<ref>.supabase.co bash scripts/backup.sh <carpeta>
#
# BACKUP_DB_URL es la conexión "Session pooler" (puerto 5432) de Supabase: la directa es solo IPv6.
#
# Deja en <carpeta>:
#   roles.sql, schema.sql, data.sql   el volcado, en los tres archivos que pide Supabase para restaurar
#   storage/<bucket>/<archivo>        los archivos (los buckets son públicos: se bajan sin claves)
#   manifest.json                     fecha, commit, última migración y cantidad de archivos
#
# No cifra ni sube nada (eso lo hace el workflow) y no imprime datos: los logs de Actions son públicos.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

out="${1:?Uso: bash scripts/backup.sh <carpeta>}"
: "${BACKUP_DB_URL:?Falta BACKUP_DB_URL (la conexión Session pooler de Supabase).}"
: "${BACKUP_SUPABASE_URL:?Falta BACKUP_SUPABASE_URL (https://<ref>.supabase.co).}"
mkdir -p "$out"

supabase() { pnpm exec supabase "$@"; }

echo "▸ Roles…"
supabase db dump --remote="$BACKUP_DB_URL" --role-only -f "$out/roles.sql"
echo "▸ Esquema…"
supabase db dump --remote="$BACKUP_DB_URL" -f "$out/schema.sql"
echo "▸ Datos…"
# Las tablas de vectores de storage no las puede leer ni escribir el rol postgres (lo indica Supabase).
supabase db dump --remote="$BACKUP_DB_URL" --data-only --use-copy -x storage.buckets_vectors -x storage.vector_indexes -f "$out/data.sql"

echo "▸ Archivos…"
node scripts/backup-storage.mjs bajar "$out"

printf '✔ Copia lista: %s tablas con datos.\n' "$(grep -c '^COPY ' "$out/data.sql")"
