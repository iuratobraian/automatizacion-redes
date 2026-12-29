# NOTEBOOK CONEXIÓN — sumar la notebook como "segunda PC" de producción

Guía para el agente (Antigravity) que trabaja en la notebook. Objetivo: que la notebook produzca contenido
(por ejemplo carruseles e historias) **sin publicar nada**. Publicar, DMs, estadísticas y calendario los hace
siempre la PC principal.

## Cómo funciona (resumen)

- Cada puente local se identifica con la variable `KS_PC_ID` en `.env.local`: `principal` (por defecto) o `segunda`.
- El reparto se elige desde el panel de la PC principal: **Control del sistema → 🖥️ PCs que producen**.
  Se guarda en la base como `pcFleet` y viaja por la nube (`https://autredes.vercel.app`).
- El puente sincroniza solo con la nube cada 4 minutos (`routes/pc-fleet-routes.mjs`). No hace falta tener
  el panel abierto.
- La segunda PC sube a Cloudinary los archivos de lo que produce, para que la principal pueda publicarlo.
- Mientras la notebook no reciba el reparto de la nube, **no hace nada** (arranque seguro).
- Código clave: `pc-roles.mjs`, `karen-agency-vercel/api/_shared/pc-fleet.mjs`, `routes/pc-fleet-routes.mjs`.

## Límites para el agente

- **NO** cambiar `KS_PC_ID` a `principal` en la notebook: publicaría lo mismo que la PC principal (posts duplicados).
- **NO** publicar, mandar mensajes, ni tocar cuentas de clientes.
- **NO** hacer commit ni push desde la notebook: si algo del código hay que corregir, reportarlo.
- **NO** copiar claves ni contraseñas en archivos del repo ni en el chat. Los valores de `.env.local` los
  pasa el usuario desde su PC principal.

## Pasos

1. **Código actualizado.** Clonar o actualizar el repo `automatizacion-redes` (rama `main`):
   `git pull origin main`. Debe incluir el commit `feat(pcs): selector de PCs…` o uno posterior.
   Comprobar que existen `pc-roles.mjs` y `routes/pc-fleet-routes.mjs`.
2. **Dependencias.** Node 22 o superior. Correr `npm install` en la carpeta del repo.
3. **Variables.** En `.env.local` (si no existe, copiar `environment.example`):
   - `KS_PC_ID=segunda` ← obligatorio.
   - El resto (`ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET`, `AGENCY_REMOTE_QUEUE_SECRET`, `PIXABAY_API_KEY`, claves
     de Pexels, Cloudinary, Gemini, etc.) con **los mismos valores que la PC principal**. Pedírselos al usuario.
   - `AGENCY_CLOUD_URL` vacío o `https://autredes.vercel.app` (no usar `karen-agency-vercel.vercel.app`, está apagada).
4. **Arrancar el puente:** `bash iniciar-servidor-notebook.sh` (o `node agency-bridge-server.mjs`).
   En el registro tienen que aparecer estas dos líneas:
   - `🖥️  Esta PC es la segunda (…). Sincroniza sola con la nube cada 4 min.`
   - `🖥️  Segunda PC: la cola de publicación queda apagada (publica la principal).`
5. **Sesión de la nube.** Abrir `http://localhost:5680/admin` en la notebook e iniciar sesión una vez.
   Eso guarda la sesión en `.agent/remote-queue-auth.json`, que el puente usa para sincronizar.
6. **Cuentas de las herramientas.** Según lo que vaya a producir la notebook, iniciar sesión en sus perfiles de
   Chrome: ChatGPT y Meta AI para carruseles; las que usen avatar o dibujos si se le asignan esas tareas.
   Esto lo hace el usuario: el agente no escribe contraseñas.
7. **Habilitar desde la PC principal.** En el panel de la PC principal: Control del sistema → 🖥️ PCs que
   producen → activar **Segunda PC habilitada** y asignarle las tareas (por ejemplo Carruseles e Historias).
   Después, "☁️ Sincronizar ahora".

## Verificación (reportar cada punto como OK / FALLA con el detalle)

1. `node --check pc-roles.mjs routes/pc-fleet-routes.mjs karen-agency-vercel/api/_shared/pc-fleet.mjs`
   no da errores.
2. `node --test __tests__/pc-fleet.test.mjs __tests__/db-retention.test.mjs` pasa completo.
3. El registro del puente muestra las dos líneas del paso 4 y **ninguna** de estas en los primeros 10 minutos:
   `[REPROGRAMADO]`, `Cola remota`, `[AGENCY-SCHEDULER]`, `publicando`, `DM`.
   Si aparece alguna, el puente está corriendo como principal: detenerlo y avisar.
4. Dentro de los 5 minutos de arrancar no aparece `[SYNC-NUBE] segunda: …`. Si aparece, copiar el error
   (lo más común: falta iniciar sesión en el panel, paso 5).
5. En el panel de la **PC principal**, la sección PCs muestra "Segunda PC … última señal hace X min" con
   menos de 5 minutos y el estado 🟢 "Habilitada y conectada".
6. Con alguna tarea asignada, en el registro de la notebook aparece producción de esa tarea (por ejemplo
   `[Cloudflare Banco Diario]`, `AUTO-HISTORIAS` o carruseles), y luego
   `☁️  [SEGUNDA-PC] N archivo(s) subidos a Cloudinary…` cuando haya piezas con archivos locales.
7. En el panel de la PC principal, esas piezas aparecen en el calendario. Las publica la principal a su hora,
   **una sola vez**.

## Si algo falla

- La notebook se apaga o pierde internet: no pasa nada. A los 15 minutos sin señales, la PC principal
  retoma sola las tareas que tenía la notebook.
- Para sacar la notebook del reparto: en el panel de la principal, desactivar "Segunda PC habilitada".
