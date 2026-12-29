// google-photos-media.mjs — Enlaces de Google Fotos (álbumes compartidos) listos para publicar.
//
// Un álbum compartido entrega cada elemento como https://lh3.googleusercontent.com/pw/<id>. Al final se le
// agrega lo que se pide: "=w1600" es una MINIATURA de 1600 px (y si el elemento es un video, una captura
// fija), "=dv" es el video original y "=s2560-no" la foto grande sin nada encima.
// Antes todo se guardaba como foto "=w1600": los videos se publicaban como una captura y las fotos chicas.
//
// Cómo se sabe qué es video: en los datos del álbum cada video trae el bloque "76647426" (datos del video).
// Las Live Photos del iPhone traen otro ("146008172") y son FOTOS: no se pueden detectar pidiendo "=dv",
// porque Google también devuelve su clip de 2-3 segundos.

const GOOGLE_PHOTOS_RE = /^https:\/\/lh[3-6]\.googleusercontent\.com\/pw\//i;
const ITEM_SPLIT_RE = /(?=\["AF1Q[\w-]+",\["https:\/\/lh[3-6]\.googleusercontent\.com\/pw\/)/;
const ITEM_URL_RE = /^\["AF1Q[\w-]+",\["(https:\/\/lh[3-6]\.googleusercontent\.com\/pw\/[A-Za-z0-9_-]+)/;
const VIDEO_MARK = '"76647426":';
const GENERIC_ALBUM_TITLE_RE = /^(google\s*(fotos|photos)|[aá]lbum compartido|shared album|new photo by .+|[aá]lbum)$/i;

export const GOOGLE_PHOTO_SIZE = '=s2560-no';
export const GOOGLE_VIDEO_SUFFIX = '=dv';

const HTML_NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—',
  aacute: 'á', Aacute: 'Á', eacute: 'é', Eacute: 'É', iacute: 'í', Iacute: 'Í',
  oacute: 'ó', Oacute: 'Ó', uacute: 'ú', Uacute: 'Ú', ntilde: 'ñ', Ntilde: 'Ñ',
  uuml: 'ü', Uuml: 'Ü'
};

function decodeHtmlEntities(str) {
  return String(str || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, ent) => {
    if (ent[0] === '#') {
      const code = ent[1] === 'x' || ent[1] === 'X' ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    }
    if (Object.prototype.hasOwnProperty.call(HTML_NAMED_ENTITIES, ent)) return HTML_NAMED_ENTITIES[ent];
    const lower = ent.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(HTML_NAMED_ENTITIES, lower)) return HTML_NAMED_ENTITIES[lower];
    return match;
  });
}

function cleanAlbumTitle(raw) {
  const txt = decodeHtmlEntities(raw)
    .replace(/\s*[-·—|]\s*Google\s+(Fotos|Photos)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!txt || GENERIC_ALBUM_TITLE_RE.test(txt)) return '';
  return txt.slice(0, 80);
}

/**
 * Extrae el nombre del álbum compartido desde el HTML de Google Fotos (og:title o <title>).
 * Devuelve '' si no encuentra un nombre real.
 */
export function parseGooglePhotosAlbumTitle(html) {
  const text = String(html || '');
  const metaMatches = text.match(/<meta\b[^>]*property=(?:"og:title"|'og:title')[^>]*>/gi) || [];
  for (const tag of metaMatches) {
    const contentMatch = tag.match(/\bcontent="([^"]+)"/i) || tag.match(/\bcontent='([^']+)'/i);
    if (contentMatch?.[1]) {
      const t = cleanAlbumTitle(contentMatch[1]);
      if (t) return t;
    }
  }
  const titleTag = text.match(/<title\b[^>]*>([^<]+)<\/title>/i);
  if (titleTag?.[1]) {
    const t = cleanAlbumTitle(titleTag[1]);
    if (t) return t;
  }
  return '';
}

/**
 * ID estable de carpeta para un álbum de Google Fotos, basado en su enlace.
 * Así al volver a sincronizar el mismo álbum, las fotos nuevas caen en la misma carpeta.
 */
export function googlePhotosAlbumFolderId(albumUrl) {
  let norm = String(albumUrl || '').trim();
  try {
    const u = new URL(norm);
    norm = `${u.protocol}//${u.hostname.toLowerCase()}${u.pathname.replace(/\/+$/, '')}${u.search}`;
  } catch {
    norm = norm.replace(/\/+$/, '');
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < norm.length; i++) {
    const c = norm.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return `album_gp_${h1.toString(36)}${h2.toString(36)}`;
}

export function isGooglePhotosUrl(url) {
  return GOOGLE_PHOTOS_RE.test(String(url || '').trim());
}

export function googlePhotosBase(url) {
  return String(url || '').trim().replace(/=.*$/, '');
}

/** Clave normalizada para detectar fotos/videos duplicados entre álbumes o dentro del mismo álbum. */
export function mediaDedupeKey(itemOrUrl) {
  const obj = itemOrUrl && typeof itemOrUrl === 'object' ? itemOrUrl : { url: itemOrUrl };
  const gpId = String(obj.googlePhotosId || '').trim();
  if (gpId && gpId.length >= 20) return `gp:${gpId}`;
  const rawUrl = String(obj.url || '').trim();
  if (!rawUrl) return '';
  if (isGooglePhotosUrl(rawUrl)) {
    const id = googlePhotosBase(rawUrl).split('/').pop();
    if (id && id.length >= 20) return `gp:${id}`;
    return `gp:${googlePhotosBase(rawUrl)}`;
  }
  return `url:${rawUrl.split('#')[0].split('?')[0].toLowerCase()}`;
}

/** Conjunto de claves (mediaDedupeKey) y IDs de uploads ya usados en publicaciones del cliente. */
export function collectUsedMediaRefs(client) {
  const usedIds = new Set();
  const usedKeys = new Set();
  for (const p of client?.posts || []) {
    if (!p || p.status === 'deleted' || p.status === 'archived') continue;
    if (p.sourceUploadId) usedIds.add(String(p.sourceUploadId));
    if (Array.isArray(p.sourceUploadIds)) p.sourceUploadIds.forEach(id => id && usedIds.add(String(id)));
    if (p.mediaUrl) { const k = mediaDedupeKey(p.mediaUrl); if (k) usedKeys.add(k); }
    if (Array.isArray(p.mediaUrls)) {
      for (const u of p.mediaUrls) { const k = mediaDedupeKey(u); if (k) usedKeys.add(k); }
    }
  }
  for (const u of client?.uploads || []) {
    if (!u || u.status === 'trashed') continue;
    const isUsed = (Number(u.usageCount) || 0) > 0 || u.status === 'used' || u.status === 'published' || (Array.isArray(u.usedInPostIds) && u.usedInPostIds.length > 0);
    if (isUsed) {
      if (u.id) usedIds.add(String(u.id));
      const k = mediaDedupeKey(u);
      if (k) usedKeys.add(k);
    }
  }
  return { usedIds, usedKeys };
}

/**
 * Busca copias duplicadas para eliminar de forma segura dentro de un álbum (o en todo el cliente).
 * Siempre conserva al menos 1 copia (prioriza conservar la que ya fue usada o la más antigua)
 * y NUNCA marca para borrar un ítem ya usado en una publicación.
 */
export function findSafeDuplicateUploadIds(client, { albumUrl = '', folderId = '' } = {}) {
  const uploads = (client?.uploads || []).filter(u => u && u.status !== 'trashed');
  const { usedIds, usedKeys } = collectUsedMediaRefs(client);
  const isItemUsed = u => usedIds.has(String(u.id || '')) || usedKeys.has(mediaDedupeKey(u)) || (Number(u.usageCount) || 0) > 0 || (Array.isArray(u.usedInPostIds) && u.usedInPostIds.length > 0);
  const inScope = u => {
    if (!albumUrl && !folderId) return true;
    if (folderId && u.bankFolderId === folderId) return true;
    if (albumUrl && u.googlePhotosAlbumUrl === albumUrl) return true;
    return false;
  };
  const groups = new Map();
  for (const u of uploads) {
    const k = mediaDedupeKey(u);
    if (!k) continue;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(u);
  }
  const toDelete = [];
  for (const [, list] of groups) {
    if (list.length < 2) continue;
    // Preferimos conservar copias usadas, luego las de OTRO álbum (si se limpia este), luego la más antigua.
    const ranked = [...list].sort((a, b) => {
      const au = isItemUsed(a) ? 0 : 1;
      const bu = isItemUsed(b) ? 0 : 1;
      if (au !== bu) return au - bu;
      const as = inScope(a) ? 1 : 0;
      const bs = inScope(b) ? 1 : 0;
      if (as !== bs) return as - bs;
      return String(a.uploadedAt || '').localeCompare(String(b.uploadedAt || ''));
    });
    // Nunca borramos el elemento #0 (la copia conservada)
    for (const candidate of ranked.slice(1)) {
      if (!inScope(candidate)) continue;
      const directPostUsed = (Number(candidate.usageCount) || 0) > 0 || (Array.isArray(candidate.usedInPostIds) && candidate.usedInPostIds.length > 0);
      if (directPostUsed) continue;
      if (candidate.id) toDelete.push(String(candidate.id));
    }
  }
  return toDelete;
}

export function isGooglePhotosVideoUrl(url) {
  return isGooglePhotosUrl(url) && /=dv$/i.test(String(url).trim());
}

/** Enlace bueno para cada tipo: video original o foto grande sin superposiciones. */
export function googlePhotosMediaUrl(base, type) {
  return `${googlePhotosBase(base)}${type === 'video' ? GOOGLE_VIDEO_SUFFIX : GOOGLE_PHOTO_SIZE}`;
}

/**
 * Lee el HTML de un álbum compartido y devuelve [{ base, type: 'image'|'video' }] sin repetidos.
 * Si el formato de Google cambia y no se reconoce ningún elemento, devuelve [] (el llamador usa su
 * búsqueda de enlaces de siempre y trata todo como foto).
 */
export function parseGooglePhotosAlbum(html) {
  const text = String(html || '').replaceAll('\\/', '/');
  const out = new Map();
  for (const chunk of text.split(ITEM_SPLIT_RE).slice(1)) {
    const m = chunk.match(ITEM_URL_RE);
    if (!m) continue;
    // Solo el tramo de este elemento (hasta el siguiente)
    const isVideo = chunk.includes(VIDEO_MARK);
    const base = m[1];
    if (!out.has(base) || isVideo) out.set(base, isVideo ? 'video' : 'image');
  }
  return [...out].map(([base, type]) => ({ base, type }));
}

const ALBUM_HOST_RE = /^(photos\.app\.goo\.gl|photos\.google\.com|goo\.gl)$/i;

/** Enlace compartido de un álbum (photos.app.goo.gl/... o photos.google.com/share/...), solo https. */
export function isGooglePhotosAlbumLink(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    return u.protocol === 'https:' && ALBUM_HOST_RE.test(u.hostname) && !u.username && !u.password && !u.port;
  } catch { return false; }
}

/**
 * Lee un álbum compartido SIN guardar nada (para trabajar sus fotos en la Fábrica de Reels).
 * Devuelve { items: [{ id, type, thumb, url }] }: thumb es una miniatura vertical y url el archivo bueno.
 * Sigue las redirecciones a mano para no salir nunca de los dominios de Google Fotos.
 */
export async function readGooglePhotosAlbum(rawUrl, { fetchImpl = globalThis.fetch, max = 300 } = {}) {
  if (!isGooglePhotosAlbumLink(rawUrl)) {
    throw new Error('Link inválido. Pegá un enlace compartido de Google Fotos (photos.app.goo.gl/... o photos.google.com/share/...).');
  }
  let url = String(rawUrl).trim();
  let resp = null;
  for (let hop = 0; hop < 5; hop++) {
    resp = await fetchImpl(url, {
      redirect: 'manual',
      headers: {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8'
      },
      signal: AbortSignal.timeout(20_000)
    });
    const loc = resp.status >= 300 && resp.status < 400 ? resp.headers.get('location') : null;
    if (!loc) break;
    const next = new URL(loc, url).toString();
    if (!isGooglePhotosAlbumLink(next)) throw new Error('El enlace no lleva a un álbum de Google Fotos.');
    url = next;
  }
  if (!resp?.ok) throw new Error(`No se pudo abrir el álbum de Google Fotos (HTTP ${resp?.status || 'sin respuesta'}). Verificá que esté compartido con enlace.`);
  const html = await resp.text();
  let found = parseGooglePhotosAlbum(html);
  if (!found.length) {
    const loose = html.replaceAll('\\/', '/').match(/https:\/\/lh[3-6]\.googleusercontent\.com\/pw\/[A-Za-z0-9_-]+/g) || [];
    found = [...new Set(loose)].map(base => ({ base, type: 'image' }));
  }
  if (!found.length) throw new Error('No se encontraron fotos en ese enlace. Asegurate de que el álbum esté compartido con enlace y tenga fotos.');
  const items = found.slice(0, max).map(({ base, type }) => ({
    id: base.split('/').pop().slice(-24),
    type,
    thumb: `${base}=w300-h480-c`,
    url: googlePhotosMediaUrl(base, type)
  }));
  return { items, total: found.length, albumTitle: parseGooglePhotosAlbumTitle(html) };
}

/**
 * Para publicar por la API. Video de Google Fotos ("=dv"): Meta no sigue bien la redirección de Google,
 * así que se copia a Cloudinary (Cloudinary lo baja directo de Google) y queda en /video/upload/.
 * Foto de Google Fotos: su versión grande. Lo que no es de Google Fotos vuelve igual.
 */
export async function publishableGooglePhotosUrl(url, {
  fetchImpl = globalThis.fetch,
  cloudName = 'dpm4bnral',
  uploadPreset = 'tradeshare_uploads',
  folder = 'karen-studio/publicar',
  uploadFn = null
} = {}) {
  if (!isGooglePhotosUrl(url)) return url;
  if (!isGooglePhotosVideoUrl(url)) return googlePhotosMediaUrl(url, 'image');
  const videoUrl = googlePhotosMediaUrl(url, 'video');
  if (typeof uploadFn === 'function') {
    const up = await uploadFn({ file: videoUrl, resourceType: 'video', folder });
    if (up?.url) return up.url;
    throw new Error(`No se pudo pasar el video de Google Fotos a Cloudinary: ${up?.error || 'sin respuesta'}`);
  }
  const fd = new FormData();
  fd.append('file', videoUrl);
  fd.append('upload_preset', uploadPreset);
  if (folder) fd.append('folder', folder);
  const r = await fetchImpl(`https://api.cloudinary.com/v1_1/${cloudName}/video/upload`, { method: 'POST', body: fd });
  const d = await r.json().catch(() => ({}));
  if (!d?.secure_url) throw new Error(`No se pudo pasar el video de Google Fotos a Cloudinary: ${d?.error?.message || r.status}`);
  return d.secure_url;
}

/**
 * Arregla lo que ya se importó como foto pero es video (o quedó en 1600 px): cambia el enlace en los
 * materiales del cliente y en sus publicaciones que todavía no salieron. Devuelve cuántos cambió.
 */
export function repairGooglePhotosItems(client, items, { isPublished = p => /^published$/i.test(String(p?.status || '')) } = {}) {
  const want = new Map((items || []).map(it => [it.base, googlePhotosMediaUrl(it.base, it.type)]));
  const typeOf = new Map((items || []).map(it => [it.base, it.type]));
  let changed = 0;
  const fix = url => {
    if (!isGooglePhotosUrl(url)) return url;
    const next = want.get(googlePhotosBase(url));
    return next && next !== url ? next : url;
  };
  for (const u of client?.uploads || []) {
    const next = fix(u.url);
    if (next === u.url) continue;
    const type = typeOf.get(googlePhotosBase(u.url));
    u.url = next;
    u.type = type;
    if (u.filename) u.filename = String(u.filename).replace(/\.(jpe?g|mp4)$/i, type === 'video' ? '.mp4' : '.jpg');
    changed++;
  }
  for (const p of client?.posts || []) {
    if (isPublished(p)) continue;
    let touched = false;
    let hasVideo = false;
    if (Array.isArray(p.mediaUrls)) {
      const next = p.mediaUrls.map(fix);
      if (next.some((u, i) => u !== p.mediaUrls[i])) { p.mediaUrls = next; touched = true; changed++; }
      hasVideo = p.mediaUrls.some(isGooglePhotosVideoUrl);
    }
    const one = fix(p.mediaUrl);
    if (one !== p.mediaUrl) { p.mediaUrl = one; touched = true; changed++; }
    if (isGooglePhotosVideoUrl(p.mediaUrl)) hasVideo = true;
    const isSingle = !Array.isArray(p.mediaUrls) || p.mediaUrls.length <= 1;
    if (hasVideo && isSingle && /^(feed|image|photo)$/i.test(String(p.type || ''))) {
      p.type = 'reel';
      if (!touched) changed++;
    }
  }
  return changed;
}
