#!/usr/bin/env bash
# Sube a la base de producción las migraciones pendientes y la configuración de supabase/config.jsonc
# (URLs de login, reglas de contraseña, códigos y templates de email), con lo que cambia en
# producción tomado de "remotes.production".
#
#   ./run.sh pnpm prod:supabase            # sube todo
#   ./run.sh pnpm prod:supabase --estado   # solo muestra qué migraciones faltan subir
#
# Lee .env.production.local (no se versiona): SUPABASE_PROJECT_REF, SUPABASE_ACCESS_TOKEN,
# SUPABASE_DB_PASSWORD, RESEND_API_KEY (el SMTP del login) y las credenciales de Google
# (SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID y _SECRET). Al terminar desvincula el proyecto,
# así ningún comando de desarrollo apunta a producción por error.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

ENV_FILE="${PROD_ENV_FILE:-.env.production.local}"
if [ ! -f "$ENV_FILE" ]; then
  echo "No existe $ENV_FILE. Creálo con las claves del proyecto de Supabase en la nube." >&2
  exit 1
fi

# Línea por línea y no con `source`: un valor como "Pistaklero <hola@...>" no es bash válido.
while IFS= read -r line || [ -n "$line" ]; do
  line="${line%$'\r'}"
  [[ "$line" =~ ^([A-Z_][A-Z0-9_]*)=(.*)$ ]] || continue
  name="${BASH_REMATCH[1]}"
  value="${BASH_REMATCH[2]}"
  [[ "$value" =~ ^\"(.*)\"$ ]] && value="${BASH_REMATCH[1]}"
  export "$name=$value"
done < "$ENV_FILE"

required="SUPABASE_PROJECT_REF SUPABASE_ACCESS_TOKEN SUPABASE_DB_PASSWORD"
[ "${1:-}" = "--estado" ] || required="$required RESEND_API_KEY SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET"
for name in $required; do
  if [ -z "${!name:-}" ]; then
    echo "Falta $name en $ENV_FILE." >&2
    exit 1
  fi
done

# Sin el bloque de producción, config push subiría las URLs locales (127.0.0.1) al proyecto real.
if ! grep -q "\"project_id\": \"$SUPABASE_PROJECT_REF\"" supabase/config.jsonc; then
  echo "supabase/config.jsonc no tiene \"remotes.production\" con project_id \"$SUPABASE_PROJECT_REF\"." >&2
  exit 1
fi

# Ojo: desde la CLI 3, db push apunta a la base local salvo que se pase --remote.
supabase() { pnpm exec supabase "$@"; }
trap 'supabase unlink >/dev/null 2>&1 || true' EXIT

echo "▸ Vinculando el proyecto $SUPABASE_PROJECT_REF…"
supabase link --project-ref "$SUPABASE_PROJECT_REF"

if [ "${1:-}" = "--estado" ]; then
  supabase db push --remote --dry-run
  exit 0
fi

echo "▸ Migraciones…"
supabase db push --remote --yes

echo "▸ Configuración de login y emails…"
supabase config push --yes

printf '\n✔ Supabase de producción al día.\n'
