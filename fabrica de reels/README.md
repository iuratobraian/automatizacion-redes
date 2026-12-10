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

## Audio, subtítulos y plantillas libres (editor)

- **Música**: subila en *Clips y audio*, elegí desde qué segundo de la canción empieza, y cortala o movela en la línea de tiempo (`✂ Audio`).
- **Voz en off**: tiene su propia subida y pista, así suena junto con la música. Es de cada reel; si dura más que un reel sin clips, el reel se alarga.
- **Subtítulos SRT**: se cargan por reel, siguen los cortes de la voz y se pueden mover y agrandar en la vista previa.
- **Mezclador**: volumen de videos, música, voz y efectos; cada clip de video tiene además su propio volumen.
- **Cambiar contenido** (`⇄` en cada clip): reemplaza el video o la foto sin perder duración ni transición.
- **Mensajes dinámicos, textos y emojis**: se mueven y agrandan en la vista previa, se corren en la línea de tiempo y se quitan con `🗑` o la tecla Supr.
- **Plantillas libres** (*Diseño → Mis plantillas libres*): guardan todo el diseño de un reel y se aplican a uno o a todo el lote.

La música y la voz salen en la exportación WebM/MP4 del navegador, no en el render HyperFrames.

## Activar Gemini 2.5 Flash y Motor HyperFrames MP4

```sh
npm start
# o directamente:
node server.mjs
```

Abre `http://127.0.0.1:4173`.
- **Motor HyperFrames MP4 (sin imágenes ni videos)**: en el paso **03 · Exportar lote**, elige un estilo de motion graphics (*Aurora Editorial Lujo*, *Tipografía Cinética Impacto*, *Trading & Fintech HUD*, *Suizo Minimal*, *Cyber Motion 3D* o *Tarjeta Viral Flotante*), pulsa **👁 Previsualizar HTML** para verlo en vivo o **🎬 Renderizar MP4** para exportar videos `MP4 H.264` frame a frame (usa `hyperframes` + `ffmpeg-static` locales).
- **Gemini 2.5 Flash**: el servidor busca una clave en `GEMINI_API_KEY`, `GOOGLE_API_KEY` o `GOOGLE_AI_API_KEY` del entorno o en `.env.local` / `.env.aurora`.

## Novedades: legibilidad, mensajes dinámicos y música

- **Texto siempre legible**: antes de dibujar, el motor mide el brillo real del fondo detrás del texto (video, foto o tarjeta) y ajusta color, halo y franja suave para que nunca se pierda. Si fijas un color a mano, se respeta.
- **Mensajes dinámicos** (`reel-dynamics.js`): frases extra que entran y salen (apertura, teasers y llamado a la acción). **Vienen apagados**: se activan con `✨ Mensajes dinámicos`. Ya no tiran "lluvia" de emojis.
- **Transiciones variadas**: los reels armados automáticamente reparten cortes distintos (zoom, whip pan, flash, iris, glitch, etc.) y duraciones de foto irregulares.
- **Música libre de derechos** (`music-library.js`): 10 pistas originales sintetizadas en el navegador (lo-fi, pop, cinemático, trap, house, acústico, chill, corporativo, tech, épico). Se elige por tema automáticamente o a mano. No usan canciones ni muestras de terceros.
- **Tema al subir medios**: al subir videos o fotos se pregunta el tema, con el botón `🎲 Automático` para que la Fábrica elija según el cliente o la hora.

## 🏭 Modo fábrica (barra de Medios)

Con **🏭 Modo fábrica** activado (viene activado):

- Cada **video** que subís se convierte en **su propio reel** (guion del tema + plantilla), aunque ya haya otros reels en la lista. Antes solo se guardaba en la biblioteca.
- Cada tanda de **5 fotos o más** arma su propio reel de fotos.
- **No pregunta el tema**: usa el del cliente (si viene desde Karen Studio) o el elegido en el panel de Ideas. Todo el lote sale con un solo tema.
- Con **Exportar solos**, los reels nuevos se graban y descargan solos, en fila. Si subís más contenido mientras exporta, se suma a la cola sin interrumpir la grabación en curso.

Las plantillas son las de producción. La rotación automática usa cada plantilla **tal como fue diseñada** (sin mezclar fuentes, colores ni transiciones al azar). Para limitarla a tus preferidas, marcá ★ y activá `★ Usar solo mis favoritas`.

## Motion Studio · Historias (📱 botón en la barra superior)

Crea con una sola acción, a partir de un tema (o de un problema y una solución escritos por vos):

- **Reel animado con HyperFrames** (`hyperframes-scenes.mjs`): título que entra por líneas, contadores que suben, tarjetas con filas que aparecen una a una, sello, pasos, antes/después y llamado a comentar una palabra clave, con subtítulos palabra por palabra. Se previsualiza en vivo y se exporta a MP4 con "Renderizar MP4".
- **Carrusel / publicación de feed** (1080×1350): portada, problema, dato, 3 pasos, antes/después y CTA.
- **Historias en cadena** (1080×1920): pregunta, problemas, dato, solución y CTA.
- **Descripción para Instagram** con la palabra clave y hashtags del tema.

Estilos: Crema & Coral, Noche & Turquesa, Sol & Negro, Rosa & Fucsia y Océano & Cielo, más color de acento propio. Las láminas se descargan en PNG o todas juntas en un ZIP.

Cada guion ahora trae **dos ganchos** (uno inicial y otro unos segundos después, para sostener la atención), una **revelación más larga** pensada para que el texto se alcance a leer, y un texto de **voz en off** propio.

### 🎙️ Voz en off con VoxStudio

Si la app `voxstudio` (carpeta hermana, un nivel arriba) está abierta, el botón **🎙️ Generar voz en off** dentro de cada reel de Motion Studio llama a su servidor local (puerto 3000 por defecto, o el que indique `VOXSTUDIO_PORT`) y narra el guion completo. Con **🔊 Pegar la voz al MP4 ya renderizado** se mezcla el audio con ffmpeg sobre el video ya exportado.

Con **📝 Extraer subtítulos** se arma un `.srt` a partir del guion narrado, con los tiempos ajustados a las pausas de la voz (revisalo antes de publicar). Se descarga junto con el audio.

### ✅ Aprobar y programar publicación

Al final de cada generación hay un panel para escribir el **ID del cliente** (en Karen Studio) y la **fecha/hora** de publicación:

- **Programar el reel**: sube el MP4 (con voz si la agregaste) y lo deja agendado y aprobado para publicarse solo.
- **Programar el carrusel**: sube todas las láminas y las publica como **un solo post** con todas las imágenes.
- **Programar las historias**: sube cada lámina y la programa como una historia aparte, separadas por los segundos que elijas (90 por defecto), para que salgan **una detrás de la otra**.

Esto requiere tener una sesión de administrador abierta en este mismo navegador (panel `/admin` del puente, puerto 5680) y que el puente esté corriendo; si no hay sesión, el panel avisa en vez de fallar en silencio.

### ✨ Motor de escenas dinámicas en el editor normal

En la tarjeta de HyperFrames del editor principal (no solo en Motion Studio) hay un casillero **"Usar motor de escenas dinámicas"**, activado por defecto: los reels comunes (con gancho, segundo gancho, revelación y CTA) ahora también se renderizan con el motor de escenas de Motion Studio en vez del estilo clásico de un solo golpe. Se puede desactivar para volver al estilo anterior.
