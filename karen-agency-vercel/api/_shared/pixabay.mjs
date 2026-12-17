/**
 * Pixabay (API oficial, gratuita): fotos, ilustraciones, vectores y videos libres de derechos.
 * Lógica compartida entre el puente local y Vercel. Necesita PIXABAY_API_KEY
 * (se saca gratis en https://pixabay.com/api/docs/ con una cuenta de Pixabay).
 *
 * La API oficial NO incluye música: para música se abre la búsqueda en pixabay.com/es/music
 * y se pega el enlace del MP3 (lo descarga el proxy de archivos de abajo).
 */
const IMAGE_TYPES = new Set(['photo', 'illustration', 'vector', 'all']);
const ALLOWED_FILE_HOSTS = /(^|\.)pixabay\.com$/i;

export function pixabayKey(env = process.env) {
  return String(env.PIXABAY_API_KEY || env.PIXABAY_KEY || '').trim();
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
        id: h.id, kind: 'video', tags: h.tags, user: h.user, pageUrl: h.pageURL, duration: h.duration,
        thumb: best.thumbnail || v.tiny?.thumbnail || '', preview: v.tiny?.url || best.url,
        url: best.url, width: best.width, height: best.height, sizeBytes: best.size || 0,
        // Versión liviana (≈720p) para el Director: decodificar 1440p/4K mientras se graba en el navegador
        // dejaba escenas en negro y bajaba los fps
        urlLight: (v.small?.url && Math.max(Number(v.small.width) || 0, Number(v.small.height) || 0) >= 960) ? v.small.url : best.url
      };
    }
    return {
      id: h.id, kind: h.type || kind, tags: h.tags, user: h.user, pageUrl: h.pageURL,
      thumb: h.webformatURL || h.previewURL, preview: h.webformatURL, url: h.largeImageURL || h.webformatURL,
      width: h.imageWidth, height: h.imageHeight, sizeBytes: h.imageSize || 0
    };
  });
  return { ok: true, total: data.totalHits || 0, items };
}

/** Valida que el enlace sea de Pixabay (para el proxy de descarga). */
export function isAllowedPixabayFile(raw) {
  try {
    const u = new URL(String(raw || ''));
    return u.protocol === 'https:' && ALLOWED_FILE_HOSTS.test(u.hostname);
  } catch { return false; }
}
