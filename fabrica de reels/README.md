# Fábrica de Reels

Estudio de edición de reels que corre en el navegador. El banco, la edición y la grabación son locales. No requiere paquetes npm. Abre `index.html` para usarlo sin IA o ejecuta `node server.mjs` para activar el generador Gemini protegido por el proxy local. Chrome o Edge de escritorio son los recomendados para grabar.

## Flujo

1. Crea frases con Gemini 2.5 Flash, elige ideas del banco local o importa un CSV con `gancho`, `revelacion`, `descripcion` y `hashtags`.
2. Ajusta la plantilla general o modifica un reel seleccionado. Los cambios por reel se pueden restablecer o aplicar al lote completo.
3. Opcionalmente carga videos de fondo. Se conservan en memoria mientras la pestaña está abierta.
4. Graba un rango de reels. Se descarga un archivo `.webm` por reel y `reels-manifest.json` con los metadatos.

El banco local trae 1.200 ideas: 120 para cada uno de 10 temas (marketing, trading, dinero, IA, emprendimiento, productividad, creadores, educación financiera, hábitos y tendencias 2026). Puedes cargar un lote o descargar toda la biblioteca como CSV. Las ideas de tendencias se inspiran en señales editoriales de TikTok Next 2026; no son un rastreador de viralidad en vivo.

## Tipografía y movimiento

El editor ofrece 25 tipografías de sistema con alternativas de respaldo, 25 plantillas visuales y 25 transiciones de entrada. Las fuentes no se descargan desde servicios externos. La transición se aplica al texto según la animación elegida (por palabra o como bloque); la posición automática ajusta el tamaño cuando el guion es largo para mantenerlo dentro del encuadre vertical. Cada ajuste puede guardarse por reel o aplicarse a todo el lote.

## Activar Gemini 2.5 Flash

Desde esta carpeta, ejecuta:

```sh
node server.mjs
```

Abre `http://127.0.0.1:4173`. El servidor busca una clave ya existente en `GEMINI_API_KEY`, `GOOGLE_API_KEY` o `GOOGLE_AI_API_KEY` del entorno y, si no está exportada, en `.env.local` del proyecto o `.env.aurora` del directorio Aurora. Solo la lee; no escribe ni cambia archivos de TradeShare. Si no hay clave, el banco offline continúa funcionando.

El proxy escucha únicamente en `127.0.0.1` y no devuelve la clave al navegador. La solicitud a Gemini contiene el tema y las instrucciones opcionales; los CSV y videos no se envían. El nivel gratuito tiene cuotas, la facturación depende del proyecto Google asociado y Google indica que las entradas gratuitas pueden usarse para mejorar productos. El banco local siempre funciona sin costo ni cuota de API.

## Integración JavaScript

Al incrustar este HTML en otra página o cargarlo como módulo dentro de una automatización de navegador, queda disponible `window.ReelsFactory`:

```js
window.ReelsFactory.loadRows([
  {
    id: "post-42",
    hook: "Una frase que atrape",
    reveal: "La idea que desarrolla el reel",
    description: "Texto para acompañar la publicación",
    hashtags: "#ideas #reels",
    config: { style: "neon", font: "open-sans", transition: "glitch", duration: 9 }
  }
]);

const project = window.ReelsFactory.getProject();
window.ReelsFactory.onChange(project => {
  // Adaptar estos datos al flujo de publicación que los consuma.
});
```

También se emiten los eventos `reels:project-change` y `reels:exported` en `window`. El segundo contiene el manifiesto y los blobs grabados. Para automatizaciones robustas se recomienda ejecutar el exportador en una pestaña visible y gestionar los permisos de descarga en el navegador.

## Formato de proyecto

`Guardar proyecto` genera JSON versionado (`schema: "fabrica-de-reels/v1"`). Las frases usan `id`, `hook`, `reveal`, `description`, `hashtags` y `config`. El archivo se puede volver a abrir desde la interfaz. Los videos locales no se incluyen en el proyecto y deben seleccionarse de nuevo en cada sesión.
