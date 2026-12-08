# Operación de Karen Studio

## Configuración local

Copiar `environment.example` a un archivo de entorno local ignorado por Git y completar:

- `ADMIN_PASSWORD`
- `ADMIN_SESSION_SECRET`
- `AGENCY_ALLOWED_ORIGINS`
- `GEMINI_API_KEY` si se usa generación de ideas o copy
- credenciales reales de pagos y Cloudinary

Iniciar el puente con:

```bash
set -a; . ./.env.local; set +a; node agency-bridge-server.mjs
```

No guardar la contraseña real en Git. La contraseña solicitada para el admin debe cargarse en `.env.local` o en el gestor de secretos del despliegue.

## Configuración de Vercel

Definir en el proyecto `karen-agency-vercel`:

- `ADMIN_PASSWORD`
- `ADMIN_SESSION_SECRET`
- `AGENCY_ALLOWED_ORIGINS=https://karen-agency-vercel.vercel.app`
- `REQUIRE_PERSISTENT_KV=true`
- `KV_REST_API_URL`
- `KV_REST_API_TOKEN`
- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_UPLOAD_PRESET`

No activar producción sin KV. El API devuelve `503` si falta persistencia.

## Cola de automatización

El puente local guarda los trabajos en `.agent/automation-jobs.json`.

Los renders de HyperFrames se guardan de forma independiente en `.agent/render-jobs.json`, para que un reinicio no pierda una producción en curso.

Tipos actuales:

- `publish_post`
- `dm_round`
- `drive_sync`
- `render_hyperframes`

La cola recupera trabajos que estaban en estado `running`, limita la concurrencia, evita duplicados mediante `idempotencyKey` y reintenta los fallos con espera progresiva.

El estado se consulta en:

```text
/api/agency/bridge/status
```

El estado de la fábrica se consulta en `/api/hyperframes/status` y el de un render concreto en `/api/hyperframes/jobs/:id`. Si una petición de render devuelve `202`, el trabajo continúa en segundo plano y debe consultarse con ese `jobId`.

## Recuperación

Si el puente se cierra durante una publicación, al reiniciar el trabajo vuelve a estado `queued`. Los posts fallidos se reintentan hasta tres veces y conservan `lastPublishError` para diagnóstico.

## Comprobación previa a producción

```bash
node --check agency-routes.mjs
node --check agency-manager.mjs
node --check agency-bridge-server.mjs
node --check karen-agency-vercel/api/index.js
```

Después del deploy revisar:

1. `/api/health`.
2. Login admin.
3. Lectura y escritura de KV.
4. Upload autenticado.
5. Inicio de una ronda DM.
6. Publicación de prueba.
7. Render y descarga de un reel.
