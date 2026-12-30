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
