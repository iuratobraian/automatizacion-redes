# Fábrica de Reels · Estudio Editorial Pro

Estudio de edición automática de reels en formato vertical `9:16` que corre íntegramente en el navegador. El banco de ideas, el diseño, la edición y la grabación WebM son locales y sin paquetes npm. Abre `index.html` para usarlo offline o ejecuta `node server.mjs` para activar el generador Gemini protegido por el proxy local. Chrome o Edge de escritorio son los recomendados para grabar.

## Flujo

## Guías para crear contenido

Consulta la carpeta [`../GUIAS`](../GUIAS/README.md) para una estrategia de atracción y captación de clientes y una guía específica para cuentas personales y familiares. La viralidad no está garantizada: prueba ganchos, mide retención y prioriza consultas relevantes.

1. **Sube tus videos directamente desde la barra superior**:
   - El botón `+ Subir videos` está siempre visible arriba del todo. Al arrastrar o subir videos sin guiones cargados, se crea automáticamente 1 reel por video con **arquitecturas visuales distintas** (o usando **exclusivamente tus plantillas ★ favoritas** si activas `★ Usar solo mis favoritas`).
2. **Guiones y lista de reels (colapsable)**:
   - Puedes contraer o desplegar la tarjeta `01 · Guiones y lista de reels` en cualquier momento. Incluye generador offline de 1.200 ideas, Gemini 2.5 Flash, importación/exportación CSV y edición inline.
3. **Plantillas premium, fuentes elegantes y marca de agua ajustable**:
   - Más de 60 plantillas con variantes para ganchos, tutoriales, prueba social, oferta, lifestyle y CTA.
   - **Parejas tipográficas elegantes** (Google Fonts editoriales y display como *Playfair Display*, *Cormorant Garamond*, *Cinzel*, *Bodoni Moda*, *Bebas Neue*, *Syne*, *Plus Jakarta Sans*, *Space Grotesk*, con respaldo automático a fuentes del sistema sin conexión).
   - **Sistema de Favoritas (`★`)**: marca tus plantillas preferidas, filtra la galería y activa `★ Usar solo mis favoritas` para que todo lote automático use únicamente tu selección.
   - **Marca de agua con tamaño regulable**: ajusta el `@usuario` y su tamaño (`8 px` a `36 px`) en tiempo real debajo de la vista previa.
4. **Simulación IG/TikTok y exportación WebM**:
   - Activa `📱 Ver botones IG/TikTok` para previsualizar dónde Instagram y TikTok superponen sus iconos (Me gusta, comentarios y descripción) sin que esa guía salga nunca en el video grabado.
5. **Montaje**: en `Clips y audio` ordena, duplica, divide y recorta clips; ajusta el inicio y salida de música, volumen y fundido, y programa un sticker emoji por tiempo. Las capas de gancho y revelación permiten modificar inicio y duración.

## Activar Gemini 2.5 Flash y Motor HyperFrames MP4

```sh
npm start
# o directamente:
node server.mjs
```

Abre `http://127.0.0.1:4173`.
- **Motor HyperFrames MP4 (sin imágenes ni videos)**: en el paso **03 · Exportar lote**, elige un estilo de motion graphics (*Aurora Editorial Lujo*, *Tipografía Cinética Impacto*, *Trading & Fintech HUD*, *Suizo Minimal*, *Cyber Motion 3D* o *Tarjeta Viral Flotante*), pulsa **👁 Previsualizar HTML** para verlo en vivo o **🎬 Renderizar MP4** para exportar videos `MP4 H.264` frame a frame (usa `hyperframes` + `ffmpeg-static` locales).
- **Gemini 2.5 Flash**: el servidor busca una clave en `GEMINI_API_KEY`, `GOOGLE_API_KEY` o `GOOGLE_AI_API_KEY` del entorno o en `.env.local` / `.env.aurora`.
