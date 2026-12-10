# Karen Studio — Contexto del proyecto

Leer esto primero en cada sesión. Mantenerlo corto: actualizar el mapa si cambia algo y sumar 3-4 líneas a la bitácora.

## Qué es
Agencia de marketing en redes. Tres partes:
- **Puente local** (`agency-bridge-server.mjs`, puerto 5680): se arranca a mano con el acceso "Karen Studio — Puente Local & Bots" (`start-agency-bridge.sh`). Sirve el portal y corre los bots (Playwright) por cliente.
- **Portal web**: `/agency` (landing), `/admin`, `/client/<handle>`, `/soporte`, `/fabrica-de-reels`.
- **Vercel**: https://karen-agency-vercel.vercel.app — se publica desde la carpeta `karen-agency-vercel/` con `vercel --prod` (no desde GitHub). Repo: github.com/iuratobraian/automatizacion-redes.

## Fuentes únicas (no duplicar)
| Qué | Dónde se edita | Quién lo usa |
|---|---|---|
| Páginas del portal y recursos | `karen-agency-vercel/public/` (`agency-assets/` para css/js/imágenes) | Puente local **y** Vercel |
| Fábrica de Reels (front) | `fabrica de reels/` | Puente local directo; Vercel recibe una copia con `preparar-deploy-vercel.sh` |
| Lógica compartida de los dos servidores | `karen-agency-vercel/api/shared/` | Puente (`import` desde ahí) y Vercel |
| Guías de contenido | `GUIAS/` | Se copian a la Fábrica en cada publicación |

## Archivos clave
- `agency-routes.mjs` — todas las rutas del puente (grande; buscar con grep).
- `agency-manager.mjs` — base de clientes `.agent/agency-db.json` (copias por hora en `.agent/backups/`).
- `karen-agency-vercel/api/index.js` — servidor de Vercel (datos en KV). **Todavía no tiene las mismas rutas que el puente** (ver pendientes).
- Bots: `ig-publisher.mjs` (feed/reel/historia; busca "Compartir" con Tab verificando el foco: 13 en reels, 15 en feed), `dm-monitor.mjs`, `ig-dm.mjs`, `ig-comments-bot.mjs`, `threads-quotes-bot.mjs`.
- `bot-activity-log.mjs` — historial de bots por cliente (`.agent/bot-activity.json`) + avisos Telegram.
- `reel-scripts.mjs` — guiones (rubro del cliente, fórmulas de gancho, tipos de interacción, prompt de Gemini).
- `reel-style-presets.mjs` — 8 estilos ffmpeg para reels armados por el servidor.
- `fabrica de reels/render-presets.js` — plantillas; `curatedConfigForIndex` = rotación elegante para lotes.
- `fabrica de reels/ideas-library.js` — guiones sin IA (v2 con fórmulas y cierres variados).
- `persistent-job-queue.mjs` — cola persistente (`.agent/automation-jobs.json`): publicaciones, rondas DM, Drive.

## Configuración
- `.env.local` (no se sube a Git; lo carga `load-env.mjs` al arrancar): `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET`, `GEMINI_API_KEY`, opcional `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID`.
- Vercel necesita sus propias variables en el panel de Vercel (ver `OPERATIONS.md`).

## Cómo publicar
`bash actualizar-repo.sh "mensaje"` → copia la Fábrica, revisa sintaxis y pruebas, `git push` y `vercel --prod`. Después reiniciar el puente.
Al terminar una sesión de trabajo: `bash actualizar-repo.sh --solo-git "mensaje"` (o doble clic en `Subir-Cambios.desktop`) hace solo commit y push. El repo es **público**: `voxstudio/` queda fuera.
Desde 2026-12-10 el proyecto de Vercel tiene como carpeta raíz `karen-agency-vercel`: **cada push a `main` despliega solo**. Ya no se usa `vercel --prod` desde la subcarpeta (con esa carpeta raíz duplicaría la ruta).

## Editor de la Fábrica (módulos)
`studio-audio.js` (música, voz, SRT, mezclador), `studio-items.js` (mensajes, textos y emojis movibles), `studio-library.js` (cambiar clip, plantillas libres); lógica con pruebas en `audio-timeline.js` y `subtitles.js`.

## Reglas
- Topes seguros de Instagram: máx. 2 publicaciones de feed/reel por día; los lotes de reels se reparten 1 por día (12:30 / 19:30).
- No inventar cifras ni testimonios en guiones ni reportes.
- Lo viejo de TradeShare va a `_archivo-tradeshare/` (script `archivar-tradeshare.sh`).

## Pendientes
1. Unificar servidores: pasar a `karen-agency-vercel/api/shared/` las rutas que solo existen en un lado (contraseña de cliente, Google Photos, editor de landing, limpiar publicados, TiendaCloud, Drive del cliente).
2. Kit de marca por cliente cargado automáticamente en la Fábrica (requiere tocar `fabrica de reels/app.js`).
3. Tope global de navegadores abiertos a la vez (bots).
4. Que solo el puente escriba la base: `dm-monitor` e `ig-comments-bot` escriben `agency-db.json` directo.

## Bitácora
- 2026-12-09 · Portal unificado (puente sirve `karen-agency-vercel/public`), registro de actividad de bots, copias de seguridad de clientes, auto-publicador por cola persistente, contraseña admin por `.env.local`, publicador de reels con Tab verificado, imágenes WebP (9,8 MB → 1 MB), motor de guiones y estilos de reels, rotación elegante de plantillas, bandeja "Hoy" + seguimiento de interesados + reporte mensual + aprobación del cliente (lógica compartida), avisos Telegram, `actualizar-repo.sh`.
- 2026-12-09 · Editor: voz en off separada de la música, inicio y cortes de música, SRT, mezclador, cambiar contenido de un clip, mensajes dinámicos movibles, plantillas libres, subtítulos en Motion Studio (método de VoxStudio), commit y push con doble clic.
- 2026-12-10 · TikTok: `tiktok-publisher.mjs` (verificar sesión / publicar) con el mismo perfil de navegador del cliente y sesión en `.agent/tiktok_auth_<cuenta>.json`; rutas `/tiktok/status|verify|publish`; casilla "También publicar en TikTok" en reels y auto-publicación programada; el sync nube→PC no pisa el estado de TikTok. Motion Studio sube archivos grandes directo a Cloudinary (arregla el 413 de Vercel). Menú "⚡ Acciones" del admin reorganizado por grupos con estado de cada red.
- 2026-12-10 · Eliminar cuentas (con lista `deletedClientIds` para que el sync no las reviva; el import conserva las claves que no viajan). Prospección de la agencia: `agency-prospect-hunter.mjs` (hashtags → perfiles reales → puntaje "necesita marketing"), cuenta designada para la agencia y ronda de DMs con tope diario y pausas de 2-5 min. Fábrica: plantillas con ✏️ editar / 🔒 bloquear / 🗑 eliminar / crear desde cero (guardan TODA la configuración; las bloqueadas no entran en automático), biblioteca guardada en el servidor (`/api/agency/admin/factory-library`), guiones editables/borrables y "🤖 Traer guiones nuevos a la BD" (Gemini con 12 enfoques rotativos, sin duplicados), mensajes dinámicos con 10 fondos + 8 botones + 9 alturas y 5 alineaciones (editable por mensaje y "🎲 Variar todos"), selector Reels / Historias / Ambos, panel Pixabay (API oficial, `PIXABAY_API_KEY`).
- 2026-12-10 · `ig-publisher.mjs`: nuevo `openIgUploadDialog` (Crear → Publicación/Reel → archivo) usado por Reel y Feed. Evita el enlace "Reels" de la barra lateral (a 1280 px de ancho la barra muestra texto y el bot navegaba a /reels/), no vuelve a clicar "Crear" con el menú abierto (lo cerraba), usa el selector de archivos del botón "Seleccionar de la computadora" si no hay `<input>` y deja un "diagnóstico" en el log. Reels automáticos del servidor (`reel-style-presets.mjs`): de 8 a 258 estilos (paleta × posición × caja), elegidos al azar sin repetir y evitando los últimos usados. Sigue siendo un motor distinto (ffmpeg) del de la Fábrica (canvas); queda como respaldo.
- 2026-12-10 · **Cola de creación automática** (`content-queue.mjs`, `fabrica-auto-render.mjs`, rutas `/api/agency/admin/content-queue*`, tarjeta "🏭 Cola de creación automática" en el admin). Cada video nuevo (subido en el puente o llegado por sync, solo los posteriores a la activación) entra a `.agent/content-queue.json`; cada 30 s el puente (si no hay otro bot con navegador) lanza Chrome oculto con la Fábrica de Reels, que elige plantilla/guion/música por video, graba reel (y historia si "Reel + historia") y lo guarda con `save-production`, con horarios de `nextReelPublishSlots`. Por defecto queda "pendiente de aprobación" (opción "Programar y publicar solo"). Si la Fábrica falla 2 veces se usa el método rápido ffmpeg. Perfil propio del navegador en `.agent/factory-browser-profile`. Probado con Chrome real: 2 videos → 2 reels + 2 historias guardados. IG (`ig-publisher.mjs`): causa real del "se va al perfil y cancela": `shareAlreadyDone` daba por publicado el estado "Compartiendo…"; ahora `waitForIgShareComplete` espera hasta 6 min la confirmación y se quitaron los Tab+Enter a ciegas. Menú Crear de IG hoy: Publicación / Video en vivo / Anuncio (sin "Reel").

- 2026-12-10 · Fábrica: la velocidad por defecto era 0.75× (por eso los videos subidos se veían en cámara lenta); ahora 1×, barra de 0.5× a 2× con botones 0.75/1/1.25/1.5/2 y migración de proyectos guardados. Vercel: carpeta raíz `karen-agency-vercel`, se borró el `vercel.json` de la raíz y el despliegue es automático por push.
- 2026-12-10 · **Piloto automático de contenido** (`gemini-growth.mjs`, `ig-post-metrics.mjs`). (1) Antes de renderizar, Gemini 2.5 Flash **ve cada video** (versión liviana 360 px/60 s) y escribe gancho, segunda línea, caption, hashtags y pilar sobre lo que se ve, elige el mejor tramo (mín. 5 s) y marca videos inutilizables; queda en `upload.geminiIdea`. La Fábrica usa ese guion (`fabrica-auto-render.mjs`) y avisa la plantilla usada (`post.templateId`, `post.pillar`). (2) **Control de calidad**: Gemini puntúa cada pieza terminada (`post.quality`); < `minScore` (60) se descarta y se rehace una vez con otro guion/plantilla (`status: discarded`, cola `redo`); ≥ `autoApproveScore` (80) se programa sola si la cola tiene "Gemini aprueba si el puntaje es alto"; el resto espera aprobación. Sin clave de Gemini se comporta como antes. (3) **Medición y aprendizaje**: cada 20 min el puente mide un cliente (publicaciones de 24 h a 21 días, cada 48 h) con su perfil de navegador → `post.metrics` (reproducciones, likes, comentarios; IG no da guardados/compartidos fuera de las estadísticas del dueño). Una vez por semana, con ≥ 3 publicaciones medidas, Gemini arma `client.growthInsights` (reglas, plantillas que rinden/no rinden, mejores horarios, confianza); se usa en los próximos guiones, en la elección de plantillas (60 % de las tandas con las que rinden) y en los horarios (si la confianza no es baja). Panel "📈 Aprendizaje del cliente abierto" dentro de la cola. Pruebas: `__tests__/gemini-growth.test.mjs`.
- 2026-12-10 · Historias IG: se adaptan a 1080×1920 sin estirar (pieza entera centrada + fondo desenfocado, `normalizeStoryMedia`), la captura compuesta usa `scale: 'css'` y se quitó la etiqueta falsa de música (solo hay música si se elige una canción). TikTok: `dismissPopups` ya no toca "Cancelar" (cancelaba la subida) y `waitForUploadReady` exige 3 lecturas seguidas de "cargado" (hasta 10 min). Fábrica: "Crear lote exacto", Gemini, CSV y ejemplo cambian solo los textos y conservan videos/fotos/clips (`loadRows(..., { keepMedia })`); reels largos (≥ 12 s o varios clips ≥ 9 s, `autoLongTiming`): gancho ~3 s, mensajes dinámicos automáticos en cada corte de clip o cada ~2,6 s con frases del guion (`row.messages` de Gemini, revelación, descripción) y revelación en los últimos 4-5 s. Panel **VoxStudio** en la sección de audio (`vox-panel.js`): crea la voz con VoxStudio vía `/api/voiceover/generate` y la carga como voz en off del reel o de todo el lote. Barra superior nueva en admin (dónde estoy, cliente, Inicio/Fábrica/Cola/Prospectos/Bots/PC, avisos, menú de cuenta) y cliente (Subir material, secciones, soporte); repaso visual en `agency-assets/styles.css` (clases `ks-*`).
