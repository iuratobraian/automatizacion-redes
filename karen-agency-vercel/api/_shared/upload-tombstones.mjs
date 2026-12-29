/**
 * upload-tombstones.mjs — Material eliminado que no debe volver.
 * Cada cliente guarda en `deletedUploadIds` los IDs borrados y en `deletedUploadKeys`
 * las claves de origen (`drive:<id>`, `gp:<id>`) de archivos borrados a propósito.
 * Así:
 * 1) Al sincronizar la PC con la nube, el material borrado en cualquiera de los dos
 *    lados no reaparece nunca.
 * 2) Al volver a sincronizar Google Drive o Google Fotos, los archivos borrados a
 *    propósito no se vuelven a importar solos.
 */
export const UPLOAD_TOMBSTONE_LIMIT = 1500;
export const UPLOAD_KEY_TOMBSTONE_LIMIT = 1500;

const norm = x => String(x || '').trim();

function mergeLimited(limit, ...lists) {
  const all = lists.flatMap(l => (Array.isArray(l) ? l : [])).map(norm).filter(Boolean);
  return [...new Set(all.reverse())].reverse().slice(-limit);
}

/** Clave de origen estable (Drive o Google Photos) para evitar que el auto-import resucite un archivo borrado. */
export function uploadSourceKey(upload) {
  if (!upload || typeof upload !== 'object') return '';
  const driveId = norm(upload.driveFileId);
  if (driveId) return `drive:${driveId}`;
  const gpId = norm(upload.googlePhotosId);
  if (gpId) return `gp:${gpId}`;
  return '';
}

export function mergeDeletedUploadIds(...lists) {
  return mergeLimited(UPLOAD_TOMBSTONE_LIMIT, ...lists);
}

export function mergeDeletedUploadKeys(...lists) {
  return mergeLimited(UPLOAD_KEY_TOMBSTONE_LIMIT, ...lists);
}

export function isUploadTombstoned(upload, deletedIds) {
  const set = deletedIds instanceof Set ? deletedIds : new Set(mergeDeletedUploadIds(deletedIds));
  if (!upload) return true;
  return set.has(norm(upload.id));
}

export function isUploadSourceKeyDeleted(client, key) {
  const k = norm(key);
  if (!k || !Array.isArray(client?.deletedUploadKeys)) return false;
  return client.deletedUploadKeys.includes(k);
}

/**
 * Registra uno o varios uploads como eliminados.
 * Llamar DESPUÉS de sacarlos de `client.uploads` (o pasar las copias removidas):
 * si se pasa `recordSourceKeys: true` (borrado explícito), también bloquea re-importar
 * desde Drive/Google Fotos si no queda ninguna otra copia con la misma clave de origen.
 */
export function recordUploadTombstones(client, removedUploadsOrIds, { recordSourceKeys = true } = {}) {
  if (!client) return client;
  const list = Array.isArray(removedUploadsOrIds) ? removedUploadsOrIds : [removedUploadsOrIds];
  const ids = [];
  const candidateKeys = [];
  for (const item of list) {
    if (!item) continue;
    if (typeof item === 'object') {
      if (item.id) ids.push(item.id);
      if (recordSourceKeys) {
        const key = uploadSourceKey(item);
        if (key) candidateKeys.push(key);
      }
    } else {
      ids.push(item);
    }
  }
  if (ids.length) {
    client.deletedUploadIds = mergeDeletedUploadIds(client.deletedUploadIds, ids);
  }
  if (candidateKeys.length) {
    const remainingKeys = new Set(
      (Array.isArray(client.uploads) ? client.uploads : []).map(uploadSourceKey).filter(Boolean)
    );
    const keysToBlock = candidateKeys.filter(k => !remainingKeys.has(k));
    if (keysToBlock.length) {
      client.deletedUploadKeys = mergeDeletedUploadKeys(client.deletedUploadKeys, keysToBlock);
    }
  }
  return client;
}

/**
 * Une las tumbas de material del cliente con las de otras copias (por ejemplo la guardada antes)
 * y saca de `uploads` todo ID que esté marcado como eliminado en cualquiera de ellas.
 */
export function applyUploadTombstones(client, ...otherCopies) {
  if (!client) return client;
  client.deletedUploadIds = mergeDeletedUploadIds(...otherCopies.map(c => c?.deletedUploadIds), client.deletedUploadIds);
  client.deletedUploadKeys = mergeDeletedUploadKeys(...otherCopies.map(c => c?.deletedUploadKeys), client.deletedUploadKeys);
  const idSet = new Set(client.deletedUploadIds);
  if (Array.isArray(client.uploads)) {
    client.uploads = client.uploads.filter(u => !isUploadTombstoned(u, idSet));
  }
  return client;
}
