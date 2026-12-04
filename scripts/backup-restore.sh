#!/usr/bin/env bash
# Restaura una copia de scripts/backup.sh en un proyecto de Supabase NUEVO (vacío: sin las migraciones).
#
# Paso a paso, si se perdió la base de producción:
#   1. Bajar la copia más nueva del bucket de R2 (pistaklero-AAAA-MM-DDTHHMMZ.tar.gz.age).
#   2. Descifrarla con la clave privada (la que guardaste en el gestor de contraseñas). Desde la raíz del repo:
#        mkdir -p .backups/restaurar
#        docker run --rm -i -v "$HOME/pistaklero-backup.key:/key:ro" alpine:3.22 \
#          sh -c 'apk add -q age && age -d -i /key' < pistaklero-....tar.gz.age | tar -xz -C .backups/restaurar
#   3. Crear el proyecto nuevo en Supabase y restaurar (pide las claves sin mostrarlas):
#        ./run.sh bash scripts/backup-restore.sh .backups/restaurar
#      - La base: la conexión "Session pooler" del proyecto nuevo.
#      - Los archivos: la URL del proyecto y su clave secreta (sb_secret_...). Vacío = solo la base.
#   4. Apuntar .env.production.local y Vercel al proyecto nuevo y correr ./run.sh pnpm prod:supabase:
#      no sube migraciones (ya están en la base) pero sí la configuración de login y emails.
#      Las migraciones que tenía producción: manifest.json, "lastMigration".
#   5. Borrar .backups/restaurar: tiene datos personales sin cifrar.
#
# Lo que se cargó después de la copia (como mucho un día) se pierde.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

dir="${1:?Uso: bash scripts/backup-restore.sh <carpeta descifrada>}"
for file in roles.sql schema.sql data.sql manifest.json; do
  [ -f "$dir/$file" ] || { echo "No encuentro $dir/$file." >&2; exit 1; }
done

ask() { # ask <variable> <pregunta>: la pide sin mostrarla si no vino en el entorno.
  if [ -z "${!1:-}" ] && [ -t 0 ]; then
    read -rsp "$2: " "$1"
    echo
  fi
}
ask RESTORE_DB_URL "Conexión a la base nueva (postgresql://...)"
: "${RESTORE_DB_URL:?Falta RESTORE_DB_URL.}"
export RESTORE_DB_URL

# psql de la imagen oficial: nada instalado en la máquina. La conexión va por el entorno, no por argumentos
# (así no aparece en la lista de procesos).
echo "▸ Base…"
docker pull -q postgres:17-alpine >/dev/null
log="$dir/restaurar.log"
if ! {
  cat "$dir/roles.sql" "$dir/schema.sql"
  echo "SET session_replication_role = replica;"
  cat "$dir/data.sql"
} | docker run --rm -i --network host -e RESTORE_DB_URL postgres:17-alpine \
  sh -c 'psql "$RESTORE_DB_URL" --single-transaction -v ON_ERROR_STOP=1 -q -f -' >/dev/null 2>"$log"; then
  # El detalle del error puede traer datos: queda en el archivo; en pantalla, solo dónde falló.
  line=$(grep -oE '^psql:<stdin>:[0-9]+' "$log" | head -1 | cut -d: -f3)
  if [ -n "$line" ]; then
    statement=$({ cat "$dir/roles.sql" "$dir/schema.sql"; echo; cat "$dir/data.sql"; } \
      | awk -v n="$line" 'NR <= n && /^(COPY|CREATE|ALTER|SET|GRANT|REVOKE|COMMENT|SELECT|INSERT|DO)/ { last = $0 } NR == n { print substr(last, 1, 120); exit }' || true)
    echo "✘ La restauración falló en la línea $line, en: $statement" >&2
  fi
  echo "  El detalle está en $log (no quedó nada a medias: fue una sola transacción)." >&2
  exit 1
fi
rm -f "$log"

if [ "${RESTORE_SKIP_FILES:-}" != "1" ]; then
  ask RESTORE_SUPABASE_URL "URL del proyecto nuevo (https://<ref>.supabase.co; vacío = sin archivos)"
  if [ -n "${RESTORE_SUPABASE_URL:-}" ]; then
    ask RESTORE_SECRET_KEY "Clave secreta del proyecto nuevo (sb_secret_...)"
    export RESTORE_SUPABASE_URL RESTORE_SECRET_KEY
    echo "▸ Archivos…"
    node scripts/backup-storage.mjs subir "$dir"
  fi
fi

echo "✔ Copia restaurada."
