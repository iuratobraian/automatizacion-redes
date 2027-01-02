/* Service worker de Karen Studio (app instalable y app Android).
 * Modo sin conexión: con internet todo va a la red como siempre (lo nuevo manda) y se guarda una copia;
 * sin internet (o con la red colgada) se muestra la última copia guardada.
 *   - Pantallas (/, /client, /admin): red primero, copia si no hay red.
 *   - Archivos del panel (/agency-assets, /icons, fuentes): copia al instante y se renueva en segundo plano.
 *   - Datos GET de /api/: red primero; la copia se guarda por usuario (huella del token, nunca el token)
 *     y se borra al cerrar sesión (mensaje ks-clear-user-data desde pwa.js).
 *   - Fotos de Cloudinary: copia si ya se vieron.
 * Lo que cambia algo (POST/PUT/DELETE), subidas, videos por partes y /downloads nunca se guardan. */
const SHELL = 'ks-shell-v2';
const API = 'ks-api-v2';
const MEDIA = 'ks-media-v2';
const CACHES = [SHELL, API, MEDIA];
const PAGES = ['/', '/client', '/admin'];
const API_MAX = 400;
const MEDIA_MAX = 250;
const API_MAX_BYTES = 8 * 1024 * 1024;
const NET_TIMEOUT_MS = 6000;
// Panel en la PC (localhost o la red de la casa): no hay "señal débil". Si el puente tarda porque la PC está cargada,
// se espera la respuesta en vez de mostrar una copia vieja con «Sin conexión · datos guardados de hace 43 h» (2-ene).
// La copia se usa solo si el puente de verdad no responde.
const LOCAL_HOST = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[\w-]+\.local)$/i.test(self.location.hostname);
const LOCAL_TIMEOUT_MS = 60000;
const netTimeout = () => (LOCAL_HOST ? LOCAL_TIMEOUT_MS : NET_TIMEOUT_MS);
// Los datos que el panel pide cada pocos segundos no se reescriben en cada pedido.
const MIN_SAVE_GAP_MS = 20000;
const guardadoHace = new Map();

const OFFLINE_HTML = `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sin conexión · Karen Studio</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#070b18;color:#eef0f8;font-family:system-ui,sans-serif;text-align:center">
<div><img src="/icons/ks-192.png" width="96" height="96" alt="KS" style="border-radius:22px"><h1 style="font-size:20px">Sin conexión</h1>
<p style="color:#9aa3bd">Esta pantalla todavía no se guardó en el teléfono.<br>Abrila una vez con internet y después va a andar sin datos.</p><button onclick="location.reload()" style="padding:10px 18px;border-radius:12px;border:0;background:#e11d89;color:#fff;font-weight:700">Reintentar</button></div></body></html>`;

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(caches.open(SHELL).then(c => Promise.all(PAGES.map(p => c.add(new Request(p, { cache: 'reload' })).catch(() => {})))));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(n => n.startsWith('ks-') && !CACHES.includes(n)).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

// Videos y audios no: pesan mucho y se piden por partes.
const isHeavy = url => /\.(mp4|webm|mov|m4v|mp3|wav|ogg|m4a|zip|apk|aab)$/i.test(url.pathname);
const isAsset = url => !isHeavy(url) && (/^\/(agency-assets|icons|fabrica-de-reels)\//.test(url.pathname)
  || /\.(webmanifest)$/.test(url.pathname) || url.pathname === '/favicon.ico');
const isFont = url => url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
const isCloudImage = (url, req) => url.hostname === 'res.cloudinary.com' && req.destination === 'image';

function pageKey(url) {
  let p = url.pathname.replace(/\.html$/, '').replace(/\/index$/, '/') || '/';
  if (p.length > 1) p = p.replace(/\/+$/, '');
  return new Request(url.origin + p);
}

async function userHash(req) {
  const auth = req.headers.get('authorization') || '';
  if (!auth) return '';
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(auth));
  return [...new Uint8Array(buf)].slice(0, 10).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function apiKey(req) {
  const h = await userHash(req);
  const u = new URL(req.url);
  u.searchParams.set('__ksu', h || 'anon');
  return new Request(u.href);
}

async function trim(cacheName, max) {
  const c = await caches.open(cacheName);
  const keys = await c.keys();
  for (let i = 0; i < keys.length - max; i++) await c.delete(keys[i]);
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

async function avisar(clientId, savedAt) {
  try {
    const c = clientId && await self.clients.get(clientId);
    const targets = c ? [c] : await self.clients.matchAll({ type: 'window' });
    targets.forEach(t => t.postMessage({ type: 'ks-offline-data', savedAt: Number(savedAt) || 0 }));
  } catch (_) {}
}

// Pantallas: red primero; si no hay red, la última copia (o el aviso de sin conexión).
async function navegar(event) {
  const url = new URL(event.request.url);
  const key = pageKey(url);
  const cache = await caches.open(SHELL);
  const net = fetch(event.request).then(res => {
    if (res.ok && res.type === 'basic' && (res.headers.get('content-type') || '').includes('text/html')) {
      cache.put(key, res.clone()).catch(() => {});
    }
    return res;
  });
  const cached = await cache.match(key);
  try {
    return await (cached ? withTimeout(net, netTimeout()) : net);
  } catch (_) {
    net.catch(() => {});
    if (cached) return cached;
    return new Response(OFFLINE_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
}

// Archivos del panel: copia al instante y se renueva por detrás. Al guardar una versión nueva
// (?v=...) se borran las viejas del mismo archivo para no acumular.
async function archivo(event) {
  const req = event.request;
  const cache = await caches.open(SHELL);
  const cached = await cache.match(req);
  const net = fetch(req).then(async res => {
    if (res.ok && (res.type === 'basic' || res.type === 'cors')) {
      const url = new URL(req.url);
      if (url.search) {
        const old = await cache.keys();
        await Promise.all(old.filter(k => { const o = new URL(k.url); return o.origin === url.origin && o.pathname === url.pathname && o.search !== url.search; }).map(k => cache.delete(k)));
      }
      await cache.put(req, res.clone());
    }
    return res;
  });
  if (cached) { event.waitUntil(net.catch(() => {})); return cached; }
  return net;
}

async function foto(event) {
  const cache = await caches.open(MEDIA);
  const cached = await cache.match(event.request);
  if (cached) return cached;
  const res = await fetch(event.request);
  if (res.ok || res.type === 'opaque') {
    event.waitUntil(cache.put(event.request, res.clone()).then(() => trim(MEDIA, MEDIA_MAX)).catch(() => {}));
  }
  return res;
}

// Datos: red primero y se guarda copia; sin red, la copia de ESTE usuario.
async function datos(event) {
  const req = event.request;
  const key = await apiKey(req);
  const cache = await caches.open(API);
  const net = fetch(req).then(async res => {
    const type = res.headers.get('content-type') || '';
    const ahora = Date.now();
    if (res.ok && res.type === 'basic' && type.includes('application/json') && ahora - (guardadoHace.get(key.url) || 0) > MIN_SAVE_GAP_MS) {
      guardadoHace.set(key.url, ahora);
      if (guardadoHace.size > API_MAX * 2) guardadoHace.clear();
      const body = await res.clone().blob();
      if (body.size <= API_MAX_BYTES) {
        const headers = new Headers(res.headers);
        headers.set('x-ks-saved-at', String(Date.now()));
        await cache.put(key, new Response(body, { status: res.status, statusText: res.statusText, headers }));
        trim(API, API_MAX).catch(() => {});
      }
    }
    return res;
  });
  const cached = await cache.match(key);
  try {
    return await (cached ? withTimeout(net, netTimeout()) : net);
  } catch (_) {
    net.catch(() => {});
    if (cached) {
      avisar(event.clientId || event.resultingClientId, cached.headers.get('x-ks-saved-at'));
      return cached;
    }
    avisar(event.clientId, 0);
    return new Response(JSON.stringify({ success: false, offline: true, error: 'Sin conexión: este dato todavía no está guardado en el teléfono.' }), {
      status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8', 'x-ks-offline': '1' }
    });
  }
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (req.mode === 'navigate') return event.respondWith(navegar(event));
    if (url.pathname.startsWith('/downloads/') || url.pathname === '/sw.js') return;
    if (url.pathname.startsWith('/api/')) {
      if ((req.headers.get('accept') || '').includes('text/event-stream')) return;
      return event.respondWith(datos(event));
    }
    if (isAsset(url)) return event.respondWith(archivo(event));
    return;
  }
  if (isFont(url)) return event.respondWith(archivo(event));
  if (isCloudImage(url, req)) return event.respondWith(foto(event));
});

self.addEventListener('message', event => {
  const msg = event.data || {};
  if (msg.type === 'ks-clear-user-data') {
    event.waitUntil(Promise.all([caches.delete(API), caches.delete(MEDIA)]));
  } else if (msg.type === 'ks-cache-urls' && Array.isArray(msg.urls)) {
    // Archivos que la página ya cargó antes de que el service worker la controlara.
    event.waitUntil((async () => {
      const cache = await caches.open(SHELL);
      for (const raw of msg.urls.slice(0, 200)) {
        try {
          const url = new URL(raw, self.location.origin);
          if (!((url.origin === self.location.origin && isAsset(url)) || isFont(url))) continue;
          if (await cache.match(url.href)) continue;
          const res = await fetch(url.href, url.origin === self.location.origin ? {} : { mode: 'cors' });
          if (res.ok) await cache.put(url.href, res);
        } catch (_) {}
      }
    })());
  }
});
