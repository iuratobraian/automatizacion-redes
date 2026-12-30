/**
 * cloud-media-mirror.mjs — Copia en la nube de los archivos que solo están en el disco de una PC.
 *
 * La base viaja por la nube, pero los videos y fotos que produce cada PC quedaban en su disco
 * (/agency-uploads/…, /media/profiles/…, /media/…): la otra PC veía la publicación con "Imagen no disponible".
 * Cada puente sube a Cloudinary una COPIA LIVIANA de lo que creó (foto de 720 px, video 480p comprimido: solo para
 * VER desde cualquier PC) y anota en la base compartida `mediaMirror[rutaLocal] = { url, at, preview: true }`.
 * El original completo no se sube: para publicar, la segunda PC ya sube el archivo entero de lo que va a salir
 * (pushLocalMediaToCloud en routes/pc-fleet-routes.mjs) y la principal publica desde su disco. Las rutas guardadas en las publicaciones NO cambian (la Fábrica y los bots
 * siguen usando el archivo local); la PC que no tiene el archivo lo manda a buscar a la nube (peer-media.mjs).
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import { readAgencyDB, updateAgencyDB, CLIENT_UPLOADS_DIR, PROFILE_MEDIA_ROOT } from './agency-manager.mjs';
import { uploadToCloudinaryWithFailover, getCloudinaryAccounts, deleteCloudinaryAssetIfConfigured, markCloudinaryAccountExhausted, isCloudinaryDisabled } from './karen-agency-vercel/api/_shared/cloudinary.mjs';

const PROJECT_DIR = path.dirname(fileURLToPath(import.meta.url));
const VIDEO_RE = /\.(mp4|mov|m4v|webm)$/i;
const MAX_SOURCE_BYTES = 400 * 1024 * 1024; // más grande que esto no se procesa
const FILES_PER_ROUND = 30;
const run = promisify(execFile);
const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';

/** Copia liviana para ver: foto JPG de hasta 720 px; video H.264 480p, 90 s como mucho, audio 48 kbps. */
export function previewArgs(input, output, video) {
  return video
    ? ['-y', '-i', input, '-t', '90', '-vf', "scale=-2:'min(480,ih)'", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '32',
      '-c:a', 'aac', '-b:a', '48k', '-movflags', '+faststart', output]
    : ['-y', '-i', input, '-frames:v', '1', '-vf', "scale='min(720,iw)':-2", '-q:v', '5', output];
}
async function makePreview(file, video) {
  const out = path.join(os.tmpdir(), `ks-espejo-${process.pid}-${Date.now()}${video ? '.mp4' : '.jpg'}`);
  await run(FFMPEG, previewArgs(file, out, video), { timeout: video ? 180_000 : 30_000 });
  return out;
}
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
      const better = !out[k] || (v.preview && !out[k].preview) || (Boolean(v.preview) === Boolean(out[k].preview) && String(v.at || '') > String(out[k].at || ''));
      if (better) out[k] = { url: v.url, at: String(v.at || ''), ...(v.preview ? { preview: true } : {}) };
    }
  }
  if (referenced) for (const k of Object.keys(out)) if (!referenced.has(k)) delete out[k];
  return Object.keys(out).length ? out : undefined;
}

const PUBLISHED_RE = /^(published|posted|done|failed|error)$/i;
/** Rutas de publicaciones que todavía no salieron (programadas, borradores, por aprobar): se miran desde el panel. */
export function upcomingPostPaths(db) {
  const out = new Set();
  for (const c of db?.clients || []) {
    for (const p of Array.isArray(c.posts) ? c.posts : []) {
      if (!p || ['discarded', 'archived'].includes(p.status) || PUBLISHED_RE.test(String(p.status || ''))) continue;
      for (const u of itemRefs(p)) { const k = mirrorKey(u); if (k) out.add(k); }
    }
  }
  return out;
}

/** Nombre de la cuenta de Cloudinary de un link (res.cloudinary.com/<cuenta>/...). */
export function cloudNameOf(url) {
  return String(url || '').match(/^https:\/\/res\.cloudinary\.com\/([^/]+)\//i)?.[1] || '';
}

// Cuentas que dejaron de entregar archivos (401 "ACL deny": cuenta bloqueada o sin cupo). Se revisa cada 30 min.
const DENIED_CHECK_MS = 30 * 60_000;
const deniedCache = new Map(); // cuenta → { denied, at }

/** Cuentas del espejo que hoy no entregan sus archivos: se prueba el link más nuevo de cada una. */
export async function deniedMirrorClouds(mirror, fetchImpl = globalThis.fetch) {
  const newest = new Map();
  for (const v of Object.values(mirror || {})) {
    const cloud = cloudNameOf(v?.url);
    if (cloud && (!newest.has(cloud) || String(v.at || '') > String(newest.get(cloud).at || ''))) newest.set(cloud, v);
  }
  const denied = new Set();
  for (const [cloud, v] of newest) {
    let hit = deniedCache.get(cloud);
    if (!hit || Date.now() - hit.at > DENIED_CHECK_MS) {
      let status = 0;
      try {
        status = (await fetchImpl(v.url, { method: 'HEAD', signal: AbortSignal.timeout(15_000) })).status;
      } catch {}
      const isDenied = status === 401 || status === 403;
      hit = { denied: isDenied, at: Date.now() };
      // Solo se recuerda una respuesta clara; un 404 o un corte se vuelve a probar en la próxima vuelta
      if (isDenied || (status >= 200 && status < 300)) deniedCache.set(cloud, hit);
      if (isDenied) markCloudinaryAccountExhausted(cloud, 'no entrega los archivos (401 ACL deny)', DENIED_CHECK_MS);
    }
    if (hit.denied) denied.add(cloud);
  }
  return denied;
}

/** Lo que falta subir de este disco: primero lo de publicaciones por salir (así se ven en Programados),
 *  después fotos antes que videos; lo más nuevo primero. Lo que quedó en una cuenta bloqueada se vuelve a subir. */
export function pendingUploads(db, fileFor = localFileFor, deniedClouds = new Set()) {
  const mirror = db?.mediaMirror || {};
  const upcoming = upcomingPostPaths(db);
  const todo = [];
  for (const [key, at] of referencedLocalPaths(db)) {
    // las copias completas viejas se cambian por una liviana; las de una cuenta bloqueada, por una nueva
    if (mirror[key]?.preview && !deniedClouds.has(cloudNameOf(mirror[key].url))) continue;
    const file = fileFor(key);
    if (!file) continue;
    todo.push({ key, file, at, video: VIDEO_RE.test(file), urgent: upcoming.has(key) });
  }
  return todo.sort((x, y) => (y.urgent - x.urgent) || (x.video - y.video) || y.at.localeCompare(x.at));
}

let busy = false;
/** Sube hasta FILES_PER_ROUND copias livianas por vuelta (una a la vez) y las anota todas juntas al final. */
export async function mirrorLocalMediaRound({ logger = console } = {}) {
  if (isCloudinaryDisabled(process.env)) return { skipped: true, disabled: true };
  if (busy) return { skipped: true };
  busy = true;
  const done = {};
  let bytes = 0;
  let todoCount = 0;
  try {
    const db = readAgencyDB();
    const denied = await deniedMirrorClouds(db.mediaMirror).catch(() => new Set());
    const usable = getCloudinaryAccounts(process.env).filter(a => !denied.has(a.cloudName));
    if (!usable.length) {
      logger.warn?.('[ESPEJO-NUBE] ninguna cuenta de Cloudinary entrega archivos; no se sube nada hasta que haya una.');
      return { sent: 0, bytes: 0, pending: 0 };
    }
    const todo = pendingUploads(db, localFileFor, denied);
    todoCount = todo.length;
    for (const item of todo.slice(0, FILES_PER_ROUND)) {
      try { if (fs.statSync(item.file).size > MAX_SOURCE_BYTES) continue; } catch { continue; }
      let preview = '';
      try {
        preview = await makePreview(item.file, item.video);
        const buf = fs.readFileSync(preview);
        const up = await uploadToCloudinaryWithFailover({
          file: new Blob([buf]), filename: path.basename(preview), resourceType: item.video ? 'video' : 'image',
          folder: 'karen-studio/espejo-liviano', logger
        });
        if (up?.url && denied.has(cloudNameOf(up.url))) {
          // Solo quedó la cuenta bloqueada: no sirve subir más hasta que haya otra
          logger.warn?.(`[ESPEJO-NUBE] la única cuenta de Cloudinary disponible (${cloudNameOf(up.url)}) no entrega archivos; se reintenta más tarde.`);
          break;
        }
        if (up?.url) { done[item.key] = { url: up.url, at: new Date().toISOString(), preview: true }; bytes += buf.length; }
        else logger.warn?.(`[ESPEJO-NUBE] no se pudo subir ${path.basename(item.file)}: ${up?.error || 'sin link'}`);
      } catch (e) {
        logger.warn?.(`[ESPEJO-NUBE] no se pudo preparar ${path.basename(item.file)}: ${String(e.message || e).slice(0, 120)}`);
      } finally {
        if (preview) fs.rm(preview, { force: true }, () => {});
      }
    }
    const sent = Object.keys(done).length;
    if (sent) {
      updateAgencyDB(db => { db.mediaMirror = { ...(db.mediaMirror || {}), ...done }; });
      logger.log?.(`☁️  [ESPEJO-NUBE] ${sent} copia(s) livianas subidas (${(bytes / 1e6).toFixed(1)} MB). Faltan ${Math.max(0, todoCount - sent)}.`);
    }
    return { sent, bytes, pending: Math.max(0, todoCount - sent) };
  } finally {
    busy = false;
  }
}

// ── Limpieza: el 29-dic se subieron copias COMPLETAS a karen-studio/espejo/ antes de pasar a las livianas.
// Se borra de esa carpeta todo lo que ya no apunta ninguna entrada de mediaMirror (la liviana ya la reemplazó).
export const FULL_COPY_PREFIX = 'karen-studio/espejo/';

/** Links de la carpeta de copias completas que ya nadie usa. */
export function staleFullCopies(resources, mirror) {
  const inUse = new Set(Object.values(mirror || {}).map(v => String(v?.url || '').replace(/^http:/, 'https:')));
  return resources.map(r => String(r?.secure_url || '')).filter(u => u.includes(`/${FULL_COPY_PREFIX}`) && !inUse.has(u));
}

async function listFolder(account, type) {
  const auth = 'Basic ' + Buffer.from(`${account.apiKey}:${account.apiSecret}`).toString('base64');
  const out = [];
  let cursor = '';
  do {
    const q = new URLSearchParams({ prefix: FULL_COPY_PREFIX, max_results: '500', ...(cursor ? { next_cursor: cursor } : {}) });
    const r = await fetch(`https://api.cloudinary.com/v1_1/${account.cloudName}/resources/${type}/upload?${q}`, { headers: { Authorization: auth }, signal: AbortSignal.timeout(30_000) });
    if (!r.ok) break;
    const body = await r.json().catch(() => ({}));
    out.push(...(body.resources || []));
    cursor = body.next_cursor || '';
  } while (cursor);
  return out;
}

export async function cleanupFullMirrorCopies({ logger = console } = {}) {
  const mirror = readAgencyDB().mediaMirror || {};
  let deleted = 0;
  let found = 0;
  for (const account of getCloudinaryAccounts(process.env).filter(a => a.apiKey && a.apiSecret)) {
    for (const type of ['image', 'video']) {
      const resources = await listFolder(account, type).catch(() => []);
      found += resources.length;
      for (const url of staleFullCopies(resources, mirror)) if (await deleteCloudinaryAssetIfConfigured(url)) deleted++;
    }
  }
  if (deleted) logger.log?.(`🧹 [ESPEJO-NUBE] ${deleted} copia(s) completas viejas borradas de Cloudinary (quedan ${found - deleted} en uso hasta que llegue su liviana).`);
  return { found, deleted };
}

let started = false;
let soonTimer = null;
/** Pide una vuelta del espejo en unos segundos (p. ej. recién subido un video), sin esperar los 2 minutos. */
export function requestMirrorSoon(delayMs = 5_000) {
  if (!started || soonTimer) return;
  soonTimer = setTimeout(() => { soonTimer = null; mirrorLocalMediaRound().catch(() => {}); }, delayMs);
  soonTimer.unref?.();
}

export function startMediaMirror({ everyMs = 2 * 60_000, cleanup = false } = {}) {
  started = true;
  if (cleanup) setInterval(() => cleanupFullMirrorCopies().catch(() => {}), 30 * 60_000).unref();
  setTimeout(() => mirrorLocalMediaRound().catch(() => {}), 45_000).unref();
  setInterval(() => mirrorLocalMediaRound().catch(() => {}), everyMs).unref();
}
