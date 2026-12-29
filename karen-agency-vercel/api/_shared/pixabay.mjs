/**
 * Pixabay (API oficial, gratuita): fotos, ilustraciones, vectores y videos libres de derechos.
 * Lógica compartida entre el puente local y Vercel. Necesita PIXABAY_API_KEY
 * (se saca gratis en https://pixabay.com/api/docs/ con una cuenta de Pixabay).
 *
 * La API oficial NO incluye música: para música se abre la búsqueda en pixabay.com/es/music
 * y se pega el enlace del MP3 (lo descarga el proxy de archivos de abajo).
 * Si además hay PEXELS_API_KEY, searchStock suma los resultados de Pexels (fotos y videos).
 */
const IMAGE_TYPES = new Set(['photo', 'illustration', 'vector', 'all']);
// Pexels (segundo banco gratuito) y Openverse (respaldo comercial sin clave) entregan fotos desde estos dominios
const ALLOWED_FILE_HOSTS = /(^|\.)(pixabay\.com|pexels\.com|staticflickr\.com|wikimedia\.org|unsplash\.com|rawpixel\.com|stocksnap\.io)$/i;
const OPENVERSE_ALLOWED_HOSTS = /(^|\.)(staticflickr\.com|wikimedia\.org|unsplash\.com|rawpixel\.com|stocksnap\.io|pexels\.com|pixabay\.com)$/i;
const PROVIDERS = new Set(['all', 'pixabay', 'pexels', 'openverse']);

export function pixabayKey(env = process.env) {
  return String(env.PIXABAY_API_KEY || env.PIXABAY_KEY || '').trim();
}

export function pexelsKey(env = process.env) {
  return String(env.PEXELS_API_KEY || env.PEXELS_KEY || '').trim();
}

const safeFileUrl = raw => (isAllowedPixabayFile(raw) ? String(raw) : '');
// Pexels no tiene etiquetas: se arman con el texto alternativo y el slug de la página
// (ej. /video/mujer-cocinando-pizza-123/ → "mujer cocinando pizza") para que el Director pueda filtrar por tema.
function pexelsTags(item = {}) {
  const slug = String(item.url || '').split('/').filter(Boolean).pop() || '';
  const fromSlug = slug.replace(/-?\d+$/, '').split('-').filter(Boolean).join(' ');
  return [item.alt, fromSlug].filter(Boolean).join(', ').slice(0, 300);
}

/**
 * Busca en Pexels (API oficial gratuita, clave en https://www.pexels.com/api/) con la misma forma de resultado que Pixabay.
 * Pexels solo tiene fotos y videos: ilustraciones y vectores siguen saliendo solo de Pixabay.
 */
export async function searchPexels({ q = '', kind = 'photo', page = 1, orientation = 'vertical', lang = 'es', key }) {
  if (!key) return { ok: false, status: 503, error: 'Falta PEXELS_API_KEY.' };
  const isVideo = kind === 'video';
  if (!isVideo && kind !== 'photo' && kind !== 'all') return { ok: true, total: 0, items: [] };
  const params = new URLSearchParams({
    query: String(q || '').slice(0, 100) || 'nature',
    per_page: '30',
    page: String(Math.max(1, Math.min(20, Number(page) || 1))),
    locale: lang === 'en' ? 'en-US' : 'es-ES'
  });
  const pxOrient = { vertical: 'portrait', horizontal: 'landscape' }[orientation];
  if (pxOrient) params.set('orientation', pxOrient);
  const url = `https://api.pexels.com/${isVideo ? 'videos/search' : 'v1/search'}?${params}`;
  const r = await fetch(url, { headers: { authorization: key }, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) {
    return { ok: false, status: r.status === 429 ? 429 : 502, error: r.status === 401 || r.status === 403 ? 'La clave de Pexels no es válida.' : `Pexels respondió ${r.status}` };
  }
  const data = await r.json();
  const items = [];
  if (isVideo) {
    for (const v of data.videos || []) {
      const files = (v.video_files || []).filter(f => f?.link && /mp4/i.test(String(f.file_type || 'mp4')) && safeFileUrl(f.link));
      if (!files.length) continue;
      const side = f => Math.max(Number(f.width) || 0, Number(f.height) || 0);
      const bySize = files.slice().sort((a, b) => side(a) - side(b));
      // Igual que Pixabay: la mejor calidad que no sea enorme y una liviana (≈720p) para el Director
      const best = bySize.filter(f => side(f) <= 1920).pop() || bySize[0];
      const light = bySize.find(f => side(f) >= 960 && side(f) <= 1280) || best;
      const thumb = safeFileUrl(v.image) || safeFileUrl(v.video_pictures?.[0]?.picture) || '';
      items.push({
        id: `pexels-${v.id}`, kind: 'video', source: 'pexels', tags: pexelsTags(v), user: v.user?.name || '', pageUrl: v.url,
        duration: v.duration, thumb, preview: light.link, url: best.link, urlLight: light.link,
        width: best.width || v.width, height: best.height || v.height, sizeBytes: 0
      });
    }
  } else {
    for (const p of data.photos || []) {
      const src = p.src || {};
      const full = safeFileUrl(src.large2x) || safeFileUrl(src.original);
      if (!full) continue;
      items.push({
        id: `pexels-${p.id}`, kind: 'photo', source: 'pexels', tags: pexelsTags(p), user: p.photographer || '', pageUrl: p.url,
        thumb: safeFileUrl(src.medium) || full, preview: safeFileUrl(src.large) || full, url: full,
        width: p.width, height: p.height, sizeBytes: 0
      });
    }
  }
  return { ok: true, total: Number(data.total_results) || items.length, items };
}

/**
 * Busca en Openverse (banco público gratuito con licencia comercial, NO requiere clave API).
 * Sirve como respaldo automático cuando Pixabay/Pexels frenan por límite 429 o faltan claves.
 */
export async function searchOpenverse({ q = '', kind = 'photo', page = 1, orientation = 'vertical' } = {}) {
  const isVideo = kind === 'video';
  if (isVideo) return { ok: true, total: 0, items: [] };
  const params = new URLSearchParams({
    q: String(q || '').slice(0, 100) || 'minimal workspace',
    license_type: 'commercial',
    page_size: '20',
    page: String(Math.max(1, Math.min(10, Number(page) || 1)))
  });
  if (orientation === 'vertical') params.set('aspect_ratio', 'tall,square');
  else if (orientation === 'horizontal') params.set('aspect_ratio', 'wide,square');
  const url = `https://api.openverse.org/v1/images/?${params}`;
  const r = await fetch(url, { headers: { 'user-agent': 'KarenStudioAgency/1.0' }, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) {
    return { ok: false, status: r.status === 429 ? 429 : 502, error: `Openverse respondió ${r.status}` };
  }
  const data = await r.json();
  const items = [];
  for (const it of data.results || []) {
    const rawUrl = String(it?.url || '');
    const w = Number(it?.width) || 0;
    const h = Number(it?.height) || 0;
    if (!rawUrl || (w && w < 600) || (h && h < 600)) continue;
    try {
      const u = new URL(rawUrl);
      if (u.protocol !== 'https:' || !OPENVERSE_ALLOWED_HOSTS.test(u.hostname)) continue;
    } catch { continue; }
    const tags = [it.title, ...(Array.isArray(it.tags) ? it.tags.map(t => t?.name).filter(Boolean) : [])].filter(Boolean).join(', ').slice(0, 260);
    items.push({
      id: `openverse-${it.id}`,
      kind: 'photo',
      source: 'openverse',
      tags,
      user: it.creator || '',
      pageUrl: it.foreign_landing_url || rawUrl,
      thumb: String(it.thumbnail || rawUrl),
      preview: String(it.thumbnail || rawUrl),
      url: rawUrl,
      width: w || 1080,
      height: h || 1080,
      sizeBytes: 0
    });
  }
  return { ok: true, total: Number(data.result_count) || items.length, items };
}

/**
 * Busca en los bancos configurados y mezcla los resultados intercalados (más variedad por escena).
 * provider: 'all' (por defecto) | 'pixabay' | 'pexels' | 'openverse'.
 * Si Pixabay/Pexels fallan (ej. límite 429) o no traen fotos, cae automáticamente a Openverse (sin clave).
 */
export async function searchStock({ provider = 'all', pexels = '', ...opts } = {}) {
  const want = PROVIDERS.has(provider) ? provider : 'all';
  if (want === 'openverse') return searchOpenverse(opts);
  const jobs = [];
  if (want !== 'pexels' && opts.key) jobs.push(searchPixabay(opts));
  if (want !== 'pixabay' && pexels) jobs.push(searchPexels({ ...opts, key: pexels }));
  const allowOpenverseFallback = want === 'all' && opts.kind !== 'video';
  if (!jobs.length) {
    if (allowOpenverseFallback) return searchOpenverse(opts);
    return { ok: false, status: 503, error: want === 'pexels'
      ? 'Falta PEXELS_API_KEY. Creá una clave gratis en pexels.com/api y agregala en .env.local (PC) y en Vercel.'
      : 'Falta PIXABAY_API_KEY (o PEXELS_API_KEY). Creá una clave gratis en pixabay.com/api/docs o pexels.com/api y agregala en .env.local (PC) y en Vercel.' };
  }
  const results = await Promise.all(jobs.map(j => j.catch(err => ({ ok: false, status: 502, error: err.message }))));
  const good = results.filter(r => r.ok && Array.isArray(r.items) && r.items.length > 0);
  if (!good.length) {
    if (allowOpenverseFallback) {
      const ov = await searchOpenverse(opts).catch(() => null);
      if (ov?.ok && ov.items?.length) return { ...ov, fallback: 'openverse', providers: 1 };
    }
    const okEmpty = results.find(r => r.ok);
    return okEmpty || results[0];
  }
  const items = [];
  const longest = Math.max(...good.map(r => r.items.length));
  for (let i = 0; i < longest; i++) good.forEach(r => { if (r.items[i]) items.push(r.items[i]); });
  return { ok: true, total: good.reduce((n, r) => n + (Number(r.total) || 0), 0), items, providers: good.length };
}

/**
 * Busca en Pixabay y devuelve resultados normalizados.
 * kind: 'photo' | 'illustration' | 'vector' | 'video'
 */
export async function searchPixabay({ q = '', kind = 'photo', page = 1, orientation = 'vertical', lang = 'es', key }) {
  if (!key) {
    return { ok: false, status: 503, error: 'Falta PIXABAY_API_KEY. Creá una clave gratis en pixabay.com/api/docs y agregala en .env.local (PC) y en Vercel.' };
  }
  const params = new URLSearchParams({
    key,
    q: String(q || '').slice(0, 100),
    // El Director busca con palabras en inglés (más resultados); el panel manual sigue en español
    lang: /^[a-z]{2}$/.test(String(lang || '')) ? String(lang) : 'es',
    safesearch: 'true',
    per_page: '30',
    page: String(Math.max(1, Math.min(20, Number(page) || 1)))
  });
  const isVideo = kind === 'video';
  if (!isVideo) {
    params.set('image_type', IMAGE_TYPES.has(kind) ? kind : 'photo');
    if (['vertical', 'horizontal'].includes(orientation)) params.set('orientation', orientation);
  }
  const url = `https://pixabay.com/api/${isVideo ? 'videos/' : ''}?${params}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!r.ok) {
    const text = await r.text().catch(() => '');
    return { ok: false, status: r.status === 429 ? 429 : 502, error: r.status === 400 && /key/i.test(text) ? 'La clave de Pixabay no es válida.' : `Pixabay respondió ${r.status}` };
  }
  const data = await r.json();
  const items = (data.hits || []).map(h => {
    if (isVideo) {
      const v = h.videos || {};
      // Se ofrece la mejor calidad que no sea enorme (medium ≈ 720-1080p)
      const best = v.medium?.url ? v.medium : (v.small?.url ? v.small : v.large || v.tiny || {});
      return {
        id: h.id, kind: 'video', source: 'pixabay', tags: h.tags, user: h.user, pageUrl: h.pageURL, duration: h.duration,
        thumb: best.thumbnail || v.tiny?.thumbnail || '', preview: v.tiny?.url || best.url,
        url: best.url, width: best.width, height: best.height, sizeBytes: best.size || 0,
        // Versión liviana (≈720p) para el Director: decodificar 1440p/4K mientras se graba en el navegador
        // dejaba escenas en negro y bajaba los fps
        urlLight: (v.small?.url && Math.max(Number(v.small.width) || 0, Number(v.small.height) || 0) >= 960) ? v.small.url : best.url
      };
    }
    return {
      id: h.id, kind: h.type || kind, source: 'pixabay', tags: h.tags, user: h.user, pageUrl: h.pageURL,
      thumb: h.webformatURL || h.previewURL, preview: h.webformatURL, url: h.largeImageURL || h.webformatURL,
      width: h.imageWidth, height: h.imageHeight, sizeBytes: h.imageSize || 0
    };
  });
  return { ok: true, total: data.totalHits || 0, items };
}

/** Valida que el enlace sea de Pixabay o Pexels (para el proxy de descarga). */
export function isAllowedPixabayFile(raw) {
  try {
    const u = new URL(String(raw || ''));
    return u.protocol === 'https:' && ALLOWED_FILE_HOSTS.test(u.hostname);
  } catch { return false; }
}
