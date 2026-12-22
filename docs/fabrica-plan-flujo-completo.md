# Fábrica de Reels — plan de revisión del flujo completo

Fecha: 2026-12-22. Objetivo: contenido orgánico y entretenido, desde que se carga material hasta el reel exportado,
tanto en modo automático (Fábrica / Director / Premium) como manual.

## Flujo nuevo (orden de pasos)

1. **Clips y Audio**: subir material, armar la secuencia (video → plantilla → imagen → plantilla…), voz y música.
2. **Guiones**: elegir o generar el texto, guardado en la carpeta del tema que corresponde.
3. **Diseño**: plantilla de reel o de feed, capas, subtítulos y efectos.
4. **Exportar**: video 9:16, video 4:5 real o imágenes de feed.

Hecho en esta sesión: el orden de los pasos (la página abre en Clips y Audio) y la Estrategia del cliente comprimida
y desplegable.

## Cómo está hoy (mapas de muse, con archivo:línea)

Los detalles están en las notas compartidas `mapa-a.md` … `mapa-d.md`. Resumen:

- **Carpetas de guiones**: «Traer guiones» y «Generar con IA» crean una lista `ia-<slug>` nueva cuando el tema es «all»
  o es texto libre (`app.js:2592-2653`, con `window.prompt`). Con un tema base no se crea nada nuevo.
- **Plantillas**: hay 28 propias y 15 KS+. Usan 19 layouts; el renderer ya sabe dibujar «dividido», «polaroid» y otros
  que ninguna plantilla usa. El feed 4:5 es un recorte del 9:16 y el video «Feed 4:5» sale en 9:16 (`app.js:8896`).
- **Plantilla como pausa entre clips**: ya existe (`templateSegments`, `app.js:1745-1841`). Pero está apagada
  (`interleaveTemplate` exige `true` y no hay ningún botón para activarlo) y usa la misma plantilla de toda la fila.
- **Fábrica, Premium y Director**: Premium reemplaza la plantilla por un «arquetipo» y al exportar borra las capas KS,
  los stickers y los SFX (`premium-production.js:1580`). El estilo «Tarjetas» le pasa el trabajo a Premium.
- **Capas y efectos**: hay 7 tipos de capa KS, 18 stickers y 6 estilos de subtítulo. Las escenas Canvas se registran
  con 1 entrada en `motion-scenes-fx.js:436`. Las transiciones del renderer (33) no coinciden con las de la interfaz (21).
- **Voz**: no hay velocidad ni forma de quitar silencios. Cortar o editar la voz no vuelve a calcular los subtítulos,
  así que se desincronizan.

## Frentes (cada uno en su sesión, con archivos propios)

| Frente | Qué se hace | Archivos dueños |
|---|---|---|
| A · Guiones y carpetas | Al traer o generar guiones, preguntar en qué carpeta van (las existentes o una nueva con nombre); no crear carpetas sueltas; agrupar las pastillas; guiones positivos en Trading y en cada tema | `ideas-library.js`, `factory-library-store.mjs`, la parte de guiones de `server.mjs`, funciones de biblioteca de `app.js` (2400-2660, 7970-8060, 8400-8530) |
| B · Plantillas | Las 20 plantillas nuevas (`plantillas-20.json`) con layouts reales; sector «Feed» con plantillas estáticas 4:5 nativas; una plantilla distinta por segmento (video → plantilla → imagen → plantilla); que la pausa con plantilla se pueda activar desde la interfaz | `render-presets.js`, sección de layouts de `reel-renderer.js` (1000-2300), `post-designer.js`, `ks-layer.js`, partes de plantillas y segmentos de `app.js` (800-930, 1740-2050, 3760-3900, 4420-4510) |
| C · Fábrica, Director y efectos | +20 escenas Motion Studio; mejores stickers y emojis vivos, botones, cajas y capas KS; un modelo de subtítulos nuevo; transiciones de la interfaz iguales a las del renderer; Premium deja de borrar el diseño manual; Director más variado | `motion-scenes-fx.js`, `motion-stickers.js`, `ks-templates.js`, `subtitles.js` (estilos), `sfx-engine.js`, `premium-production.js`, `reel-director.js`, `director-design.js`, sección de transiciones de `reel-renderer.js` (350-800) |
| D · Voz y sincronía | Velocidad de la voz, cortar voz, quitar silencios con un botón y redistribución automática sincronizada con subtítulos y video | `audio-timeline.js`, `studio-audio.js`, `vox-panel.js`, inspector de voz en `app.js` (6620-6730) |

Reglas comunes: es la misma carpeta de trabajo (los cambios sin commit se comparten). En `app.js` e `index.html` solo
se edita con reemplazos exactos dentro de la zona propia, se vuelve a leer antes de editar y nunca se reescribe el
archivo entero. Sin commits: los hace la sesión principal cuando el usuario lo pide. Equipo: `codex` lee código largo y
corre `node --check`; `muse` revisa y edita lo mecánico; subagentes Haiku/Sonnet para el contenido.

## Recorrido de verificación (al cerrar los 4 frentes)

1. Manual: subir 2 videos y 1 foto → intercalar 2 plantillas distintas → guion de Trading → voz al 1,2× sin silencios →
   exportar en 9:16 y en feed.
2. Automático: Modo fábrica + Premium con 1 video; Director «charla» con un video hablado; revisar que el diseño manual
   no se pierda.
3. Claro y oscuro, vista previa igual a lo exportado, `node --check` en todo lo tocado.
