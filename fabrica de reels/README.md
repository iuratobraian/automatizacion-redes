# Fábrica de Reels · Estudio Pro

Estudio de edición automática de reels en formato vertical `9:16` que corre íntegramente en el navegador. El banco de ideas, el diseño, la edición y la grabación WebM son locales y sin paquetes npm. Abre `index.html` para usarlo offline o ejecuta `node server.mjs` para activar el generador Gemini protegido por el proxy local. Chrome o Edge de escritorio son los recomendados para grabar.

## Flujo

1. **Sube tus videos o crea frases**:
   - Al arrastrar o subir videos sin guiones cargados, la fábrica crea automáticamente 1 reel por video con **plantillas, formas de texto, transiciones, colores, encuadres y efectos distintos** listos para editar.
   - También puedes cargar ideas del banco local (1.200 ideas en 10 temas), generar con Gemini 2.5 Flash, crear reels manuales (`+ Nuevo reel`) o importar un CSV (`gancho`, `revelacion`, `descripcion`, `hashtags`, `etiqueta`).
2. **Edita de forma prolija**:
   - Ordena, busca, duplica o edita inline gancho, revelación, etiqueta superior, descripción y hashtags.
   - Ajusta la plantilla visual (28 plantillas), paleta de color (12 paletas), forma de mostrar letras (8 modos), acabado tipográfico (6 estilos), tipografía local (28 fuentes), transición (25 animaciones), encuadre de video (6 modos), filtro de color (7 modos) y efecto ambiental (7 efectos).
   - Opcionalmente agrega una pista de música local (MP3/WAV) para mezclarla en la vista previa y en la exportación WebM.
3. **Previsualiza y exporta en lote**:
   - Usa la línea de tiempo interactiva, activa la guía de **Zona segura IG/TikTok** y graba un rango de reels en `1080×1920` (30/60 fps) o `720×1280`. Se descarga un archivo `.webm` por reel y `reels-manifest.json`.

## Arquitectura

- `index.html` y `styles.css`: interfaz de estudio en 3 pasos con pestañas organizadas, selector visual de plantillas y editor inline.
- `render-presets.js`: 28 plantillas arquitectónicas, 28 tipografías de sistema, 8 modos de texto, 6 acabados, 6 encuadres, 7 filtros de color, 7 efectos ambientales, 12 paletas y secuenciador curado de variedad automática.
- `reel-renderer.js`: motor Canvas 2D con fondos procedurales animados, encuadres con blur/split/polaroid/Ken Burns, efectos de texto y overlay de zona segura.
- `app.js`: controlador del estudio, mezcla de audio vía Web Audio API, persistencia local, exportación CSV/JSON y API `window.ReelsFactory`.
- `ideas-library.js` y `server.mjs`: biblioteca offline de 1.200 ideas y proxy local seguro para Gemini 2.5 Flash.

## Activar Gemini 2.5 Flash

Desde esta carpeta, ejecuta:

```sh
node server.mjs
```

Abre `http://127.0.0.1:4173`. El servidor busca una clave ya existente en `GEMINI_API_KEY`, `GOOGLE_API_KEY` o `GOOGLE_AI_API_KEY` del entorno o en `.env.local` / `.env.aurora`.

## Integración JavaScript

Queda disponible `window.ReelsFactory`:

```js
window.ReelsFactory.loadRows([
  {
    id: "post-42",
    badge: "TIP #42",
    hook: "Una frase que atrape",
    reveal: "La idea que desarrolla el reel",
    description: "Texto para acompañar la publicación",
    hashtags: "#ideas #reels",
    config: { style: "neon", textMode: "karaoke-pill", font: "urw-gothic", transition: "glitch", duration: 9 }
  }
]);

const project = window.ReelsFactory.getProject();
window.ReelsFactory.onChange(project => {
  // Adaptar estos datos al flujo de publicación que los consuma.
});
```

También se emiten `reels:project-change` y `reels:exported` en `window`.
