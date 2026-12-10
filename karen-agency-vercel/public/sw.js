/* Service worker de Karen Studio (app instalable).
 * No guarda datos ni pantallas viejas: todo va a la red como siempre. Solo, si no hay conexión al
 * abrir una pantalla, muestra un aviso en lugar de la página de error del navegador. */
const OFFLINE_HTML = `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sin conexión · Karen Studio</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#070b18;color:#eef0f8;font-family:system-ui,sans-serif;text-align:center">
<div><img src="/icons/ks-192.png" width="96" height="96" alt="KS" style="border-radius:22px"><h1 style="font-size:20px">Sin conexión</h1>
<p style="color:#9aa3bd">Revisá tu internet y volvé a intentar.</p><button onclick="location.reload()" style="padding:10px 18px;border-radius:12px;border:0;background:#e11d89;color:#fff;font-weight:700">Reintentar</button></div></body></html>`;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.mode !== 'navigate') return; // archivos y API: el navegador los pide como siempre
  event.respondWith(fetch(req).catch(() => new Response(OFFLINE_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});
