# Fábrica de Reels · Estudio Editorial Pro

Estudio de edición automática de reels en formato vertical `9:16` que corre íntegramente en el navegador. El banco de ideas, el diseño, la edición y la grabación WebM son locales y sin paquetes npm. Abre `index.html` para usarlo offline o ejecuta `node server.mjs` para activar el generador Gemini protegido por el proxy local. Chrome o Edge de escritorio son los recomendados para grabar.

## Flujo

1. **Sube tus videos directamente desde la barra superior**:
   - El botón `+ Subir videos` está siempre visible arriba del todo. Al arrastrar o subir videos sin guiones cargados, se crea automáticamente 1 reel por video con **arquitecturas visuales distintas** (o usando **exclusivamente tus plantillas ★ favoritas** si activas `★ Usar solo mis favoritas`).
2. **Guiones y lista de reels (colapsable)**:
   - Puedes contraer o desplegar la tarjeta `01 · Guiones y lista de reels` en cualquier momento. Incluye generador offline de 1.200 ideas, Gemini 2.5 Flash, importación/exportación CSV y edición inline.
3. **Plantillas premium, fuentes elegantes y marca de agua ajustable**:
   - **28 plantillas agrupadas en 13 arquitecturas estructurales distintas** (*Vogue Editorial*, *Bento Glass Pro*, *Creator Viral Pro*, *Split Editorial*, *A24 Cinema 35mm*, *Póster Suizo*, *Post Verificado*, *Cita de Autor*, *Portada Forbes*, *Kinfolk Minimal*, *Cyber HUD Pro*, *Atelier Journal*, *Galería Polaroid*, etc.).
   - **Parejas tipográficas elegantes** (Google Fonts editoriales y display como *Playfair Display*, *Cormorant Garamond*, *Cinzel*, *Bodoni Moda*, *Bebas Neue*, *Syne*, *Plus Jakarta Sans*, *Space Grotesk*, con respaldo automático a fuentes del sistema sin conexión).
   - **Sistema de Favoritas (`★`)**: marca tus plantillas preferidas, filtra la galería y activa `★ Usar solo mis favoritas` para que todo lote automático use únicamente tu selección.
   - **Marca de agua con tamaño regulable**: ajusta el `@usuario` y su tamaño (`8 px` a `36 px`) en tiempo real debajo de la vista previa.
4. **Simulación IG/TikTok y exportación WebM**:
   - Activa `📱 Ver botones IG/TikTok` para previsualizar dónde Instagram y TikTok superponen sus iconos (Me gusta, comentarios y descripción) sin que esa guía salga nunca en el video grabado.

## Activar Gemini 2.5 Flash

```sh
node server.mjs
```

Abre `http://127.0.0.1:4173`. El servidor busca una clave en `GEMINI_API_KEY`, `GOOGLE_API_KEY` o `GOOGLE_AI_API_KEY` del entorno o en `.env.local` / `.env.aurora`.
