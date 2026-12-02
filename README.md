# Pistaklero

Bolsa de empleo con perfil-portfolio, postulación en 1 clic y sistema anti-ghosting.

## Requisitos

Solo **Docker** (con Compose v2) en Linux, con tu usuario en el grupo `docker`.
Node, pnpm y la CLI de Supabase corren dentro de contenedores: no se instala nada en tu sistema.

## Uso

| Comando | Qué hace |
|---|---|
| `./start.sh` | Levanta todo: Supabase local y la app |
| `./stop.sh` | Baja todo. Los datos de la base local se conservan |
| `./run.sh <comando>` | Corre un comando dentro del contenedor de herramientas |
| `./logs.sh` | Muestra los logs de la app en vivo |
| `./check.sh [--fast]` | Todas las verificaciones (tipos, lint, tests, base, build y e2e); corta en el primer fallo |
| `./e2e.sh [archivo]` | Tests de punta a punta y de accesibilidad (Playwright + axe), con la app levantada |

La CI (`.github/workflows/ci.yml`) corre los mismos pasos en cada push a `main` y en cada pull request.

Con todo arriba:

| Servicio | URL |
|---|---|
| App | http://127.0.0.1:3000 |
| Supabase API | http://127.0.0.1:54321 |
| Supabase Studio | http://127.0.0.1:54323 |
| Emails de prueba (Mailpit) | http://127.0.0.1:54324 |

### Ejemplos de `./run.sh`

```bash
./run.sh pnpm add zod                                   # agregar una dependencia
./run.sh pnpm lint                                      # lint
./run.sh pnpm typecheck                                 # chequeo de tipos
./run.sh pnpm test                                      # tests unitarios (Vitest)
./run.sh pnpm build                                     # build de producción
./run.sh pnpm exec supabase migration new crear_tabla   # nueva migración
./run.sh pnpm db:reset                                  # recrear la base local con las migraciones
./run.sh pnpm db:test                                   # tests de la base (pgTAP)
./run.sh pnpm db:types                                  # regenerar los tipos de TypeScript
./run.sh pnpm admin:grant persona@ejemplo.com           # dar rol de admin a una cuenta nueva (el primero; después, desde /admin)
./run.sh pnpm cron                                      # correr la tarea diaria (anti-ghosting + emails)
./run.sh pnpm cron import                               # sincronizar los tableros de Greenhouse, Lever, Ashby y Workable
```


## Variables de entorno

`./start.sh` escribe en `.env.local` las variables de Supabase local, dentro de un bloque marcado.
Tus propias claves (Resend, Anthropic, OAuth…) agregalas en el mismo archivo **fuera de ese bloque**: se conservan entre arranques.
La lista completa está en `.env.example`.

Después de cambiar el esquema de la base: `./run.sh pnpm db:types` regenera los tipos de TypeScript.

## Ingreso

Con Google (si está configurado, ver abajo) o con email y contraseña. La contraseña pide 10+ caracteres
con mayúscula, minúscula, número y símbolo, y se repite al crearla. Al crear la cuenta, el email se
confirma una vez con un código de 6 dígitos;
"¿Olvidaste tu contraseña?" manda otro código para elegir una nueva. En local, los emails llegan a
Mailpit (http://127.0.0.1:54324). Las cuentas creadas antes de la contraseña (con el link mágico)
entran eligiendo una desde "¿Olvidaste tu contraseña?".

En producción, en el panel de Supabase (Authentication):
- confirmar el email, largo mínimo 10 con "lowercase, uppercase letters, digits and symbols" y
  "Require current password when updating" activados;
- las plantillas de `supabase/templates` (código en vez de link) y el aviso de contraseña cambiada;
- el límite por IP de Supabase ve la IP del servidor: la app lleva su propio límite de intentos
  (tabla `auth_throttle`). Para que Supabase vea la IP de cada persona, activar
  `security_sb_forwarded_for_enabled` y mandar `Sb-Forwarded-For` (ver la guía de rate limits).

## Login con Google o GitHub (opcional)

Para probar OAuth:

1. Creá la app OAuth en Google Cloud o en GitHub con la URL de callback `http://127.0.0.1:54321/auth/v1/callback`.
2. Poné las credenciales en `supabase/.env` (no se versiona):
   ```
   SUPABASE_AUTH_EXTERNAL_GITHUB_CLIENT_ID=...
   SUPABASE_AUTH_EXTERNAL_GITHUB_SECRET=...
   ```
3. En `supabase/config.jsonc`, cambiá `"enabled": false` a `true` en ese proveedor.
4. En `.env.local`, fuera del bloque generado: `AUTH_OAUTH_PROVIDERS=github` (o `google,github`).
5. `./stop.sh && ./start.sh`.

## Emails

Los emails de la app pasan por una cola en la base (`email_outbox`): se encolan, se envían apenas termina la respuesta y, si fallan, se reintentan con espera creciente (hasta 5 veces).

- En desarrollo llegan a Mailpit: http://127.0.0.1:54324
- En producción se envían con Resend (`RESEND_API_KEY`, `EMAIL_FROM`).
- `POST /api/internal/outbox` con `Authorization: Bearer $OUTBOX_SECRET` vacía la cola (lo llama el cron).

## Tableros sincronizados

Desde `/admin/importar` se cargan tableros públicos de Greenhouse, Lever, Ashby o Workable (solo el identificador, sin credenciales).
`GET /api/internal/import-sync` (Vercel Cron, una vez por día) crea o actualiza sus ofertas como importadas (resumen + enlace al original),
cierra las que desaparecieron y nunca reactiva lo que ocultó la moderación. Las ofertas presenciales sin país reconocible se saltean.

## Tarea diaria (anti-ghosting)

`GET /api/internal/cron` corre una vez por día (Vercel Cron, ver `vercel.json`) con `Authorization: Bearer $CRON_SECRET`:

- 7 días sin cambios en una postulación: recordatorio agrupado a la empresa.
- 14 días: aviso a la candidata.
- 30 días: se cierra como "Sin respuesta".
- Recalcula el badge público de velocidad de respuesta de cada empresa (últimos 90 días).
- Resumen de las postulaciones nuevas de las últimas 24 h para cada reclutador (se apaga en Ajustes, junto con el recordatorio de 7 días).

En local: `./run.sh pnpm cron`.

## Producción

La app corre en Vercel y la base en Supabase (São Paulo). Las claves de producción van en
`.env.production.local`, que no se versiona:

```
SUPABASE_PROJECT_REF=...            # el código en la URL del panel de Supabase
SUPABASE_ACCESS_TOKEN=sbp_...       # supabase.com/dashboard/account/tokens
SUPABASE_DB_PASSWORD=...
NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SECRET_KEY=sb_secret_...
RESEND_API_KEY=re_...                # Resend: SMTP del login de Supabase (solo envío, solo pistaklero.com)
SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID=....apps.googleusercontent.com   # ingreso con Google
SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET=GOCSPX-...
NEXT_PUBLIC_SITE_URL=https://pistaklero.com
```

```bash
./run.sh pnpm prod:supabase                                              # sube migraciones y configuración de login
./run.sh pnpm admin:grant persona@ejemplo.com --env .env.production.local   # el primer admin
```

`prod:supabase` sube las migraciones pendientes y la configuración de `supabase/config.jsonc`,
con lo que cambia en producción en `remotes.production` (URLs, SMTP). Al terminar, desvincula el
proyecto para que ningún comando de desarrollo apunte a producción.

Ingreso con Google en producción: el cliente OAuth de Google Cloud (tipo "Aplicación web") lleva
como URI de redireccionamiento `https://<ref>.supabase.co/auth/v1/callback`; sus credenciales van en
`.env.production.local` (las sube `prod:supabase`) y en Vercel `AUTH_OAUTH_PROVIDERS=google` muestra
el botón. La pantalla de consentimiento tiene que estar publicada ("En producción"), sin logo para no
pedir verificación de marca.

Las tablas nuevas no reciben permisos automáticos, ni en local ni en la nube: cada migración da los
suyos con `grant`, también a `service_role`. El test de la base 39 avisa si falta alguno.

## Cómo funciona

- `docker/dev.Dockerfile`: imagen con Node 24 LTS y pnpm.
- `compose.yaml`: dos servicios con la misma imagen.
  - **`web`**: corre `pnpm dev`.
  - **`tools`**: corre comandos sueltos. Es el único con acceso al socket de Docker, porque la CLI de Supabase levanta sus propios contenedores.
- Los contenedores usan la red del host, así que la app y Supabase se ven en `127.0.0.1` tanto desde el navegador como desde el servidor.
- La app escucha solo en `127.0.0.1`. Supabase local, en cambio, publica sus puertos en todas las interfaces (la CLI no permite cambiarlo): usa claves de desarrollo conocidas, así que no lo dejes corriendo en redes públicas.
- Corren con tu usuario. `node_modules` y los archivos generados quedan en la carpeta del proyecto y son tuyos, no de root.
