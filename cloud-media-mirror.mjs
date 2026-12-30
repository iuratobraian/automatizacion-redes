/**
 * cloud-media-mirror.mjs — Copia en la nube de los archivos que solo están en el disco de una PC.
 *
 * La base viaja por la nube, pero los videos y fotos que produce cada PC quedaban en su disco
 * (/agency-uploads/…, /media/profiles/…, /media/…): la otra PC veía la publicación con "Imagen no disponible".
 * Cada puente sube a Cloudinary lo que creó (fotos primero, después videos) y anota en la base compartida
 * `mediaMirror[rutaLocal] = { url, at }`. Las rutas guardadas en las publicaciones NO cambian (la Fábrica y los bots
 * siguen usando el archivo local); la PC que no tiene el archivo lo manda a buscar a la nube (peer-media.mjs).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { readAgencyDB, updateAgencyDB, CLIENT_UPLOADS_DIR, PROFILE_MEDIA_ROOT } from './agency-manager.mjs';
import { uploadToCloudinaryWithFailover } from './karen-agency-vercel/api/_shared/cloudinary.mjs';

const PROJECT_DIR = path.dirname(fileURLToPath(import.meta.url));
const VIDEO_RE = /\.(mp4|mov|m4v|webm)$/i;
const MAX_FILE_BYTES = 95 * 1024 * 1024; // tope de Cloudinary gratis: 100 MB por video
const CLOUD_URL_RE = /^https:\/\/res\.cloudinary\.com\//i;

/** Clave estable de una ruta local: sin "?token=…" y sin codificar. */
export function mirrorKey(url) {
  const raw = String(url || '').trim().split('?')[0].split('#')[0];
  if (!raw.startsWith('/agency-uploads/') && !raw.startsWith('/media/')) return '';
  try { return decodeURIComponent(raw); } catch { return raw; }
}

const inside = (root, rel) => {
  const base = path.resolve(root);
  const full = path.resolve(base, rel);
  return full.startsWith(base + path.sep) ? full : null; // sin "../" para salir de la carpeta
};

/** Archivo en este disco para una ruta local del panel (o null si no es local o no está). */
export function localFileFor(url) {
  const key = mirrorKey(url);
  if (!key) return null;
  let full = null;
  if (key.startsWith('/agency-uploads/')) full = inside(CLIENT_UPLOADS_DIR, key.slice('/agency-uploads/'.length));
  else if (key.startsWith('/media/profiles/')) full = inside(PROFILE_MEDIA_ROOT, key.slice('/media/profiles/'.length));
  else full = inside(path.join(PROJECT_DIR, 'media'), key.slice('/media/'.length));
  return full && fs.existsSync(full) ? full : null;
}

function itemRefs(item) {
  const refs = [item.mediaUrl, item.thumbnailUrl, item.url, item.videoUrl];
  for (const m of Array.isArray(item.mediaUrls) ? item.mediaUrls : []) refs.push(typeof m === 'string' ? m : m?.url);
  return refs.filter(u => typeof u === 'string' && u);
}

/** Rutas locales que el panel muestra (sin lo descartado ni la papelera), lo más nuevo primero. */
export function referencedLocalPaths(db) {
  const out = new Map(); // clave → fecha para ordenar
  for (const c of db?.clients || []) {
    const lists = [
      [c.posts, p => !['discarded', 'archived'].includes(p?.status)],
      [c.uploads, u => u?.status !== 'trashed'],
      [c.producedReels, () => true]
    ];
    for (const [list, keep] of lists) {
      for (const item of Array.isArray(list) ? list : []) {
        if (!item || !keep(item)) continue;
        const at = String(item.createdAt || item.uploadedAt || item.scheduledAt || '');
        for (const u of itemRefs(item)) {
          const k = mirrorKey(u);
          if (k && (!out.has(k) || out.get(k) < at)) out.set(k, at);
        }
      }
    }
  }
  return out;
}

/** Une dos copias del espejo: por ruta, la anotación más nueva. Saca lo que ya no usa nadie. */
export function mergeMediaMirror(a, b, referenced = null) {
  const out = {};
  for (const src of [a, b]) {
    for (const [k, v] of Object.entries(src && typeof src === 'object' ? src : {})) {
      if (!v || !CLOUD_URL_RE.test(String(v.url || ''))) continue;
      if (!out[k] || String(v.at || '') > String(out[k].at || '')) out[k] = { url: v.url, at: String(v.at || '') };
    }
  }
  if (referenced) for (const k of Object.keys(out)) if (!referenced.has(k)) delete out[k];
  return Object.keys(out).length ? out : undefined;
}

/** Lo que falta subir de este disco: fotos primero, después videos; lo más nuevo primero. */
export function pendingUploads(db, fileFor = localFileFor) {
  const mirror = db?.mediaMirror || {};
  const todo = [];
  for (const [key, at] of referencedLocalPaths(db)) {
    if (mirror[key]) continue;
    const file = fileFor(key);
    if (!file) continue;
    todo.push({ key, file, at, video: VIDEO_RE.test(file) });
  }
  return todo.sort((x, y) => (x.video - y.video) || y.at.localeCompare(x.at));
}

let busy = false;
/** Sube hasta `maxBytes` por vuelta (una a la vez) y anota cada link apenas sube. */
export async function mirrorLocalMediaRound({ maxBytes = 250 * 1024 * 1024, logger = console } = {}) {
  if (busy) return { skipped: true };
  busy = true;
  let sent = 0;
  let bytes = 0;
  try {
    const todo = pendingUploads(readAgencyDB());
    for (const item of todo) {
      let size = 0;
      try { size = fs.statSync(item.file).size; } catch { continue; }
      if (size > MAX_FILE_BYTES) continue;
      if (bytes + size > maxBytes && sent > 0) break;
      const up = await uploadToCloudinaryWithFailover({
        file: new Blob([fs.readFileSync(item.file)]),
        filename: path.basename(item.file),
        resourceType: item.video ? 'video' : 'image',
        folder: 'karen-studio/espejo',
        logger
      }).catch(e => ({ url: null, error: e.message }));
      if (!up?.url) { logger.warn?.(`[ESPEJO-NUBE] no se pudo subir ${path.basename(item.file)}: ${up?.error || 'sin link'}`); continue; }
      updateAgencyDB(db => {
        db.mediaMirror = { ...(db.mediaMirror || {}), [item.key]: { url: up.url, at: new Date().toISOString() } };
      });
      sent++;
      bytes += size;
    }
    if (sent) logger.log?.(`☁️  [ESPEJO-NUBE] ${sent} archivo(s) subidos (${(bytes / 1e6).toFixed(1)} MB). Faltan ${Math.max(0, todo.length - sent)}.`);
    return { sent, bytes, pending: Math.max(0, todo.length - sent) };
  } finally {
    busy = false;
  }
}

export function startMediaMirror({ everyMs = 2 * 60_000 } = {}) {
  setTimeout(() => mirrorLocalMediaRound().catch(() => {}), 45_000).unref();
  setInterval(() => mirrorLocalMediaRound().catch(() => {}), everyMs).unref();
}
