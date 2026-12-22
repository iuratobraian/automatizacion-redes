# Fábrica de Reels → Director Audiovisual: diagnóstico y arquitectura

Fecha: 2026-12-22. Fuente oficial del código: `fabrica de reels/`. La copia de Vercel
(`karen-agency-vercel/public/fabrica-de-reels/`) se genera con `./preparar-deploy-vercel.sh` y **no se edita a mano**.

## 1. Mapa real del sistema (verificado en el código)

| Etapa del pipeline | Módulo actual | Estado |
|---|---|---|
| Brief / cliente | `strategy-panel.js` (biblia del cliente), `client-media-panel.js` | existe |
| Strategy (narrativa) | `premium-production.js` `parseNarrativeArchitecture` (6 etapas), `script-clarity.js`, `reel-brain.js` | existe, estructura fija de 6 etapas |
| Creative direction | `premium-production.js` `inferArchetype` (6 arquetipos + memoria anti-repetición), `director-design.js` | existe |
| Media selection | `premium-production.js` `selectClipsForStages` (cliente primero, stock por etapa), `pixabay-panel.js` | existe, asignación por turnos |
| Storyboard / assembly | `premium-production.js` `assembleMontageClips`, `reel-director.js` (Charla / Tarjetas) | existe |
| Animation / Motion | `motion-autopilot.js`, `dynamic-fx.js`, `motion-scenes-fx.js`, `motion-stickers.js`, `ks-layer.js` | existe |
| Composición | `layout-organizer.js` (cajas medidas, prioridades, zonas seguras) | **mejorado hoy** |
| Audio | `audio-timeline.js`, `voice-edit.js`, `studio-audio.js`, `music-library.js`, `sfx-engine.js` | existe |
| Quality control | `video-qc.js` (plan) + `media-probe.mjs` (archivo) | **nuevo hoy** |
| Render | `app.js` `recordOne` (Canvas + MediaRecorder), HyperFrames (`server.mjs` + `hyperframes-*.mjs`) | existe |
| Final validation | `media-probe.mjs` en `/api/hyperframes/render` y `/add-audio` | **nuevo hoy** |
| Delivery | `saveExportedBlobToAgency` en `app.js`, `fabrica-auto-render.mjs` (`job.saveUrl`, cabeceras `X-*`) | existe; suma `X-QC-Report` |
| Recetas | `reel-recipe.js` + `tools/fabrica-receta.mjs` (catalogo/validar/vista/exportar) | existe |

Flujo automático real: `handleVideoFiles` (`app.js`) → `ReelDirector.prepare` → `PremiumProducer.prepareReel`
→ Motion automático → cola de export `_exportRange` → `ensureQualityBeforeExport` → **VQC** → `recordOne` → guardado.

## 2. Los 12 problemas conocidos: estado comprobado

| # | Problema | Estado | Evidencia / cambio |
|---|---|---|---|
| 1 | Plantilla como pausa sin botón | Parcial | El botón existe pero se crea en JS (`app.js` «▧ + Pausas»), Premium la apaga. Pendiente: pausa con plantilla distinta por segmento. |
| 2 | Feed 4:5 recortado del 9:16 | Parcial | `ks-layer.js` usa composición nativa 1080×1350 si hay `feedTemplate`; si no, recorta. Pendiente: plantillas 4:5 para todo. |
| 3 | 21 transiciones vs 33 | **Resuelto antes** | La interfaz ofrece 39 y el renderer ejecuta las 39 (comprobado con script). |
| 4 | Editar la voz no resincroniza subtítulos | **Resuelto antes** | Velocidad, borrar tramo, quitar silencios, arrastrar y recortar pasan por `VoiceEdit.remap`. |
| 5 | Premium destruye el diseño | **Resuelto hoy** | Ver §3.1. Además se encontró que tras el control de calidad Premium **borraba los efectos manuales** y, sin voz, **borraba la voz subida por el usuario**. |
| 6 | HyperFrames sin música ni voz | **Resuelto hoy** | `render-audio-mix.js` + `muxEditorAudioIntoHyperframes` (`app.js`). Probado: pista AAC presente, ducking 0,35, sin clipping. |
| 7 | Motion sin composición cuidada | **Mejorado hoy** | Subtítulos como obstáculo, zonas seguras IG/TikTok, importancia CTA>editorial>widget>sticker. |
| 8 | Stickers que parecen pegados | **Mejorado hoy** | Sin stickers ni widgets de relleno: solo con señal semántica; SFX solo con entrada visual, ≥2,5 s entre sí. |
| 9 | Subtítulo y texto editorial duplicados | **Resuelto hoy** | VQC detecta por contenido + solapamiento y oculta el subtítulo (si no está bloqueado). |
| 10 | Clips mal sincronizados con la voz | Abierto | Premium asigna fuentes por turnos y alinea etapas a la voz, no clips a palabras. Próxima fase. |
| 11 | Material sin narrativa visual | Parcial | Prioridad cliente>stock existe; el material del cliente se puntúa solo contra la 1.ª etapa. Próxima fase. |
| 12 | Motion/transiciones/SFX no contextuales | Parcial | Motion y SFX ya por intención (hoy); transiciones de Premium siguen rotando por índice. |
| extra | Deploy a Vercel sin 3 scripts | **Resuelto hoy** | `layout-organizer.js`, `panel-collapse.js`, `viral-panel.js` no se copiaban → 404 en Vercel. |
| extra | No había QC que bloqueara | **Resuelto hoy** | `ensureQualityBeforeExport` devolvía `ok` siempre. Ahora VQC frena el reel (no el lote) en modo fábrica. |

## 3. Arquitectura (sobre lo existente, sin motores paralelos)

Responsabilidades → módulo real:

- **VideoDirector**: `reel-director.js` (elige Charla / Tarjetas / Premium) + `premium-production.js` (prepareReel).
- **ScriptAnalyzer / StoryboardBuilder**: `parseNarrativeArchitecture` + `script-clarity.js`. *Pendiente*: arquitecturas
  por tipo de video (educativo, comercial, testimonial…) y 10 tipos de hook en vez de 6 etapas fijas.
- **MediaSelector**: `selectClipsForStages`. *Pendiente*: puntuar cada fuente contra cada frase/rango de palabras.
- **SceneComposer**: `layout-organizer.js` (cajas medidas, zonas, importancia).
- **MotionEngine**: `motion-autopilot.js` + `director-design.js`.
- **AudioEngine**: `audio-timeline.js` (cortes), `voice-edit.js` (resincronía), `render-audio-mix.js` (mezcla offline).
- **BrandProfileManager**: `strategy-panel.js` (`clientMeta.visualProfile`).
- **AI locks (nuevo)**: `ai-locks.js`.
- **QualityControl + AutoRepair (nuevo)**: `video-qc.js` (plan) y `media-probe.mjs` (archivo).
- **RenderManager**: `recordOne` (Canvas) y HyperFrames (`server.mjs`).
- **ProductionQueue**: `_exportRange` + `fabrica-auto-render.mjs`.

### 3.1 Candados (edición no destructiva)

- Por reel: `row.cfg.aiLocks = { clips, voice, subtitles, style, music }`, desde «🔒 Proteger de la IA» en la barra.
- Por capa: `locked: true` en cualquier elemento (KS, stickers, textos, SFX, efectos).
- Lo manual (sin `auto`/`autoDirector`/`motionAuto`) se conserva siempre. Premium, `MotionAutopilot.strip`,
  `LayoutOrganizer` y `ReelQC.repair` respetan ambos.
- Premium solo quita una voz que generó él (`voice.generatedBy = 'premium'`).
- Cada pasada deja `row.directorPlan.aiReport = { respected, changes, keptLayers }`.

### 3.2 VQC

- `ReelQC.evaluate(row, { total, voiceRequired, maxDuration })`: 5 categorías ponderadas (narrativa 20, visual 25,
  tipografía 20, movimiento 15, audio 20). Cualquier crítico ⇒ `rechazado`, sin importar el puntaje.
- Críticos: voz faltante, voz cortada o >90 s, subtítulos desincronizados, fondo vacío (clips que no cubren el reel),
  CTA cortado. Archivo (`media-probe.mjs`): render sin duración, tamaño incorrecto, sin audio o mudo, pantalla negra.
- `ReelQC.repair`: como máximo 2 pasadas; oculta subtítulos duplicados, recorta subtítulos fuera de tiempo, raleo de
  SFX automáticos, máximo 3 stickers automáticos, la mitad de las transiciones fuertes pasa a corte. Nada manual ni bloqueado.
- El informe queda en `row.qcReport`, viaja como `X-QC-Report` y en la salida de `fabrica-auto-render.mjs`
  (`qcStatus`, `qcScore`; los reels rechazados se listan para reintentarlos solos).

## 4. Límites técnicos de duración

La receta y `effectiveReelDuration` tienen un tope de 90 s; `music-library.js` genera hasta 90 s. HyperFrames no tiene
tope propio pero renderiza cuadro a cuadro (1–3 min por reel). Subir a 180 s exige: ampliar `clamp` en
`reel-recipe.js`, `effectiveReelDuration` y `music-library.render`, y revisar la memoria de MediaRecorder en `recordOne`.
No se cambió todavía: el VQC marca como crítico una voz que pase el máximo.

## 5. Pendiente (próximas fases)

1. Fase 2: arquitecturas narrativas por tipo de video y 10 tipos de hook con variantes.
2. Fase 3: asignar clips a rangos de palabras de la voz y puntuar el material del cliente por frase (problemas 10–11).
3. Transiciones de Premium por contexto (cambio de tema, revelación, comparación) en vez de rotación.
4. `organizeRowLayout` (`app.js`) todavía no pasa `safeZone`/`subtitleBand`: falta el selector de plataforma en la interfaz.
5. AI Video Factory (pantalla de lote con estados por reel) y storyboard previo al render.
6. Plantillas 4:5 nativas y pausa con plantilla por segmento.
7. VQC sobre el WebM del render en el navegador (hoy el probe de archivo corre solo en HyperFrames).
8. Pruebas A–G con videos reales de clientes (necesitan material y VoxStudio abierto).
