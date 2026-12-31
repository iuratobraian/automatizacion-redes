// cloud-local-copy.mjs — Copia en este disco de una foto que está en Cloudinary.
// Si Cloudinary deja de entregar (cuenta bloqueada: 401), el panel y el publicador usan la copia local.
// El link de Cloudinary no trae el nombre del archivo: se busca por su id (el último tramo, sin extensión).
import fs from 'fs';
import path from 'path';
import { readAgencyDB, CLIENT_UPLOADS_DIR } from './agency-manager.mjs';
import { localFileFor } from './cloud-media-mirror.mjs';

const INDEX_TTL_MS = 120_000;
let index = { at: 0, map: new Map() };

export function cloudIdOf(url) {
  return String(url || '').match(/^https:\/\/res\.cloudinary\.com\/[^?#]*\/([^/?#]+?)(?:\.[a-z0-9]+)?(?:[?#].*)?$/i)?.[1] || '';
}

export function buildLocalCopyIndex(db, { uploadsDir = CLIENT_UPLOADS_DIR, fileForKey = localFileFor, exists = fs.existsSync } = {}) {
  const map = new Map();
  const uploadsRoot = path.resolve(uploadsDir);
  for (const c of db?.clients || []) {
    for (const u of c.uploads || []) {
      if (!u?.filename) continue;
      const file = path.resolve(uploadsRoot, String(c.id), path.basename(String(u.filename)));
      if (!file.startsWith(uploadsRoot + path.sep)) continue;
      const isVideo = u.type === 'video';
      // De un video solo sirve su link de video (la miniatura .jpg no es este archivo)
      if (!exists(file)) continue; // un duplicado sin archivo en esta PC no pisa a otro que sí lo tiene
      for (const ref of isVideo ? [u.url] : [u.url, u.thumbnailUrl]) {
        const id = cloudIdOf(ref);
        if (id) map.set(id, file);
      }
    }
  }
  for (const [key, v] of Object.entries(db?.mediaMirror || {})) {
    const id = cloudIdOf(v?.url);
    if (!id) continue;
    const file = fileForKey(key);
    if (file) map.set(id, file);
  }
  return map;
}

/** Archivo local que corresponde a un link de Cloudinary, o null. `kind`: 'image' | 'video' | '' (cualquiera). */
export function localCopyForCloudUrl(url, { kind = '' } = {}) {
  if (!/res\.cloudinary\.com/i.test(String(url || ''))) return null;
  if (Date.now() - index.at > INDEX_TTL_MS) index = { at: Date.now(), map: buildLocalCopyIndex(readAgencyDB()) };
  const file = index.map.get(cloudIdOf(url));
  if (!file || !fs.existsSync(file)) return null;
  const isVideoFile = /\.(mp4|mov|m4v|webm)$/i.test(file);
  if (kind === 'image' && isVideoFile) return null;
  if (kind === 'video' && !isVideoFile) return null;
  return file;
}

/**
 * Archivo para entregar en lugar de un link de Cloudinary que ya no carga (la cuenta devuelve 401 «ACL deny»).
 * Si el link pide una imagen (miniatura .jpg de un video, /image/upload/, f_jpg) y la copia local es un video,
 * saca un cuadro con ffmpeg (queda en caché). Devuelve { file, contentType } o null.
 */
export async function cloudCopyForRequest(url, { cacheDir = path.join(path.dirname(CLIENT_UPLOADS_DIR), 'tmp-media', 'cloud-frames'), ffmpeg = 'ffmpeg' } = {}) {
  const file = localCopyForCloudUrl(url);
  if (!file) return null;
  let pathname = '';
  try { pathname = new URL(url).pathname; } catch { return null; }
  const wantImage = /\.(jpe?g|png|webp|avif|gif)$/i.test(pathname) || /\/image\/upload\//i.test(pathname) || /[,/]f_(jpg|png|webp|auto)[,/]/i.test(pathname);
  const isVideoFile = /\.(mp4|mov|m4v|webm)$/i.test(file);
  if (!(wantImage && isVideoFile)) {
    const ext = path.extname(file).toLowerCase();
    const type = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' }[ext] || 'image/jpeg';
    return { file, contentType: type };
  }
  const { createHash } = await import('crypto');
  const st = fs.statSync(file);
  const out = path.join(cacheDir, `${createHash('sha1').update(`${file}:${st.mtimeMs}`).digest('hex')}.jpg`);
  if (!fs.existsSync(out)) {
    fs.mkdirSync(cacheDir, { recursive: true });
    const { execFile } = await import('child_process');
    const tmp = `${out}.${process.pid}.tmp.jpg`;
    const ok = await new Promise(resolve => execFile(ffmpeg, ['-y', '-loglevel', 'error', '-ss', '0.5', '-i', file, '-frames:v', '1', '-vf', 'scale=480:-2', tmp],
      { timeout: 20_000 }, err => resolve(!err)));
    if (!ok || !fs.existsSync(tmp)) { try { fs.rmSync(tmp, { force: true }); } catch {} return null; }
    fs.renameSync(tmp, out);
  }
  return { file: out, contentType: 'image/jpeg' };
}
