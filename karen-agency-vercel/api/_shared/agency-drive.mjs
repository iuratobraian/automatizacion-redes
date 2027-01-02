// agency-drive.mjs — Organización central del Google Drive de la agencia (5 TB Pro)
// Estructura:
//   Karen Studio Agencia/
//     Biblioteca reutilizable (Agencia)/   ← PROTEGIDA (nunca se borra)
//     Clientes/
//       <Cliente (@usuario)>/
//         Material nuevo/
//         Publicados/                      ← limpieza automática tras retentionDays (def. 30 días)
//         Identidad y Avatar/              ← PROTEGIDA (nunca se borra)
//         Biblioteca reutilizable/         ← PROTEGIDA (nunca se borra)

export const AGENCY_DRIVE_ROOT_NAME = 'Karen Studio Agencia';
export const AGENCY_DRIVE_CLIENTS_NAME = 'Clientes';
export const AGENCY_DRIVE_SHARED_REUSABLE_NAME = 'Biblioteca reutilizable (Agencia)';
export const DEFAULT_RETENTION_DAYS = 30;
export const EXPECTED_PRO_EMAIL = 'karen84074070@gmail.com';

export const CLIENT_DRIVE_SUBFOLDERS = Object.freeze({
  material: 'Material nuevo',
  publicados: 'Publicados',
  identidad: 'Identidad y Avatar',
  reutilizable: 'Biblioteca reutilizable'
});

export const PROTECTED_SUBFOLDER_KEYS = new Set(['identidad', 'reutilizable']);

const DAY_MS = 24 * 60 * 60 * 1000;
const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';

export function clampRetentionDays(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return DEFAULT_RETENTION_DAYS;
  return Math.max(7, Math.min(365, Math.round(n)));
}

export function sanitizeClientFolderLabel(client) {
  const name = String(client?.businessName || client?.name || '').trim();
  const handle = String(client?.igHandle || client?.instagramHandle || '').replace(/^@+/, '').trim();
  const raw = handle && name ? `${name} (@${handle})` : (name || (handle ? `@${handle}` : `Cliente ${String(client?.id || '').slice(-6)}`));
  return raw.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'Cliente';
}

export function isProtectedUpload(u) {
  if (!u || typeof u !== 'object') return false;
  if (u.reusable === true || u.driveProtected === true) return true;
  if (u.agencyDriveFolderKey && PROTECTED_SUBFOLDER_KEYS.has(String(u.agencyDriveFolderKey))) return true;
  const cat = String(u.category || '').toLowerCase();
  if (['avatar', 'mi_clon', 'logo', 'identity', 'identidad', 'reutilizable', 'reusable'].includes(cat)) return true;
  const fmt = String(u.targetFormat || '').toLowerCase();
  if (['photo_bank', 'logo_business'].includes(fmt)) return true;
  const grp = String(u.groupId || '').toLowerCase();
  if (grp === 'folder_avatar' || grp === 'folder_mi_clon') return true;
  if (u.isAvatarHook || u.isCloneVideo) return true;
  return false;
}

export function resolveTargetFolderKey(hintOrUpload) {
  if (typeof hintOrUpload === 'string') {
    const k = hintOrUpload.trim().toLowerCase();
    if (k === 'reutilizable' || k === 'reusable' || k === 'library') return 'reutilizable';
    if (k === 'identidad' || k === 'identity' || k === 'avatar' || k === 'logo') return 'identidad';
    if (k === 'publicados' || k === 'published') return 'publicados';
    return 'material';
  }
  const u = hintOrUpload;
  if (!u || typeof u !== 'object') return 'material';
  if (u.reusable === true || u.driveProtected === true) return 'reutilizable';
  const cat = String(u.category || '').toLowerCase();
  const fmt = String(u.targetFormat || '').toLowerCase();
  if (['avatar', 'mi_clon', 'logo', 'identity', 'identidad'].includes(cat) || fmt === 'logo_business' || u.isAvatarHook || u.isCloneVideo) {
    return 'identidad';
  }
  if (fmt === 'photo_bank' || cat === 'reutilizable' || cat === 'reusable') return 'reutilizable';
  return 'material';
}

export function sanitizeAgencyDriveSettings(cfg, clients = []) {
  const c = cfg && typeof cfg === 'object' ? cfg : {};
  const list = Array.isArray(clients) ? clients : [];
  const organizedCount = list.filter(cl => Boolean(cl?.agencyDriveFolders?.rootId)).length;
  return {
    connected: Boolean(c.refreshToken),
    email: String(c.email || '').trim(),
    displayName: String(c.displayName || '').trim(),
    expectedEmail: EXPECTED_PRO_EMAIL,
    rootFolderId: String(c.rootFolderId || ''),
    rootFolderName: String(c.rootFolderName || AGENCY_DRIVE_ROOT_NAME),
    clientsFolderId: String(c.clientsFolderId || ''),
    sharedReusableFolderId: String(c.sharedReusableFolderId || ''),
    retentionDays: clampRetentionDays(c.retentionDays ?? DEFAULT_RETENTION_DAYS),
    autoCleanupEnabled: c.autoCleanupEnabled !== false,
    connectedAt: c.connectedAt || null,
    lastOrganizedAt: c.lastOrganizedAt || null,
    lastCleanupAt: c.lastCleanupAt || null,
    lastCleanupSummary: c.lastCleanupSummary || null,
    clientsTotal: list.length,
    clientsOrganized: organizedCount,
    protectedFolders: [
      AGENCY_DRIVE_SHARED_REUSABLE_NAME,
      CLIENT_DRIVE_SUBFOLDERS.identidad,
      CLIENT_DRIVE_SUBFOLDERS.reutilizable
    ]
  };
}

function escapeDriveQueryValue(v) {
  return String(v || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export async function ensureDriveFolder(accessToken, { name, parentId = '', existingId = '' }, fetchFn = fetch) {
  const headers = { Authorization: `Bearer ${accessToken}` };
  if (existingId) {
    const check = await fetchFn(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(existingId)}?fields=id,name,trashed,mimeType`, { headers });
    if (check.ok) {
      const meta = await check.json().catch(() => ({}));
      if (meta?.id && !meta.trashed && meta.mimeType === DRIVE_FOLDER_MIME) {
        return { id: meta.id, name: meta.name || name, created: false };
      }
    }
  }
  const qParts = [
    `mimeType = '${DRIVE_FOLDER_MIME}'`,
    `name = '${escapeDriveQueryValue(name)}'`,
    'trashed = false'
  ];
  if (parentId) qParts.push(`'${escapeDriveQueryValue(parentId)}' in parents`);
  const listResp = await fetchFn(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(qParts.join(' and '))}&fields=files(id,name)&pageSize=1`, { headers });
  if (listResp.ok) {
    const listData = await listResp.json().catch(() => ({}));
    if (listData?.files?.[0]?.id) {
      return { id: listData.files[0].id, name: listData.files[0].name || name, created: false };
    }
  }
  const body = { name, mimeType: DRIVE_FOLDER_MIME, ...(parentId ? { parents: [parentId] } : {}) };
  const createResp = await fetchFn('https://www.googleapis.com/drive/v3/files?fields=id,name', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const created = await createResp.json().catch(() => ({}));
  if (!createResp.ok || !created?.id) {
    throw new Error(created?.error?.message || `No se pudo crear la carpeta "${name}" en Google Drive.`);
  }
  return { id: created.id, name: created.name || name, created: true };
}

export async function fetchGoogleAccountInfo(accessToken, fetchFn = fetch) {
  try {
    const resp = await fetchFn('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)', {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    if (!resp.ok) return { email: '', displayName: '' };
    const data = await resp.json().catch(() => ({}));
    return {
      email: String(data?.user?.emailAddress || '').trim(),
      displayName: String(data?.user?.displayName || '').trim()
    };
  } catch {
    return { email: '', displayName: '' };
  }
}

export async function ensureAgencyDriveClientFolders(accessToken, db, client, { fetchFn = fetch } = {}) {
  db.settings = db.settings || {};
  db.settings.agencyDrive = db.settings.agencyDrive || {};
  const cfg = db.settings.agencyDrive;

  const root = await ensureDriveFolder(accessToken, { name: AGENCY_DRIVE_ROOT_NAME, existingId: cfg.rootFolderId }, fetchFn);
  cfg.rootFolderId = root.id;
  cfg.rootFolderName = root.name;

  const clientsRoot = await ensureDriveFolder(accessToken, {
    name: AGENCY_DRIVE_CLIENTS_NAME,
    parentId: root.id,
    existingId: cfg.clientsFolderId
  }, fetchFn);
  cfg.clientsFolderId = clientsRoot.id;

  const prev = client.agencyDriveFolders && typeof client.agencyDriveFolders === 'object' ? client.agencyDriveFolders : {};
  const label = sanitizeClientFolderLabel(client);
  const clientFolder = await ensureDriveFolder(accessToken, {
    name: label,
    parentId: clientsRoot.id,
    existingId: prev.rootId
  }, fetchFn);

  const next = {
    rootId: clientFolder.id,
    rootName: clientFolder.name,
    materialId: prev.materialId || '',
    publicadosId: prev.publicadosId || '',
    identidadId: prev.identidadId || '',
    reutilizableId: prev.reutilizableId || ''
  };
  for (const [key, folderName] of Object.entries(CLIENT_DRIVE_SUBFOLDERS)) {
    const idProp = `${key}Id`;
    const sub = await ensureDriveFolder(accessToken, {
      name: folderName,
      parentId: clientFolder.id,
      existingId: next[idProp]
    }, fetchFn);
    next[idProp] = sub.id;
  }
  client.agencyDriveFolders = next;
  return next;
}

export async function ensureAgencyDriveStructure(accessToken, db, { fetchFn = fetch } = {}) {
  db.settings = db.settings || {};
  db.settings.agencyDrive = db.settings.agencyDrive || {};
  const cfg = db.settings.agencyDrive;

  const root = await ensureDriveFolder(accessToken, { name: AGENCY_DRIVE_ROOT_NAME, existingId: cfg.rootFolderId }, fetchFn);
  cfg.rootFolderId = root.id;
  cfg.rootFolderName = root.name;

  const shared = await ensureDriveFolder(accessToken, {
    name: AGENCY_DRIVE_SHARED_REUSABLE_NAME,
    parentId: root.id,
    existingId: cfg.sharedReusableFolderId
  }, fetchFn);
  cfg.sharedReusableFolderId = shared.id;

  const clientsRoot = await ensureDriveFolder(accessToken, {
    name: AGENCY_DRIVE_CLIENTS_NAME,
    parentId: root.id,
    existingId: cfg.clientsFolderId
  }, fetchFn);
  cfg.clientsFolderId = clientsRoot.id;

  let organized = 0;
  for (const client of (db.clients || [])) {
    if (!client || client.archived) continue;
    await ensureAgencyDriveClientFolders(accessToken, db, client, { fetchFn });
    organized += 1;
  }
  cfg.lastOrganizedAt = new Date().toISOString();
  return {
    rootFolderId: cfg.rootFolderId,
    sharedReusableFolderId: cfg.sharedReusableFolderId,
    clientsFolderId: cfg.clientsFolderId,
    clientsOrganized: organized
  };
}

export async function createResumableDriveUploadSession(accessToken, { folderId, name, mimeType, fileSize, fetchFn = fetch }) {
  const size = Number(fileSize || 0);
  if (!size || size > 500 * 1024 * 1024) {
    throw new Error('El archivo debe pesar entre 1 byte y 500 MB.');
  }
  const response = await fetchFn('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,size,webViewLink', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': String(mimeType || 'application/octet-stream'),
      'X-Upload-Content-Length': String(size)
    },
    body: JSON.stringify({
      name: String(name || 'archivo').slice(0, 180),
      ...(folderId ? { parents: [folderId] } : {})
    })
  });
  const data = await response.json().catch(() => ({}));
  const sessionUrl = response.headers?.get?.('location');
  if (!response.ok || !sessionUrl) {
    throw new Error(data?.error?.message || 'Google Drive no pudo preparar la subida.');
  }
  return { sessionUrl, folderId };
}

/** Link para ver/bajar un archivo de una carpeta compartida con «cualquiera con el link». */
export function drivePublicFileUrl(fileId, name = 'archivo', isVideo = false) {
  const safe = String(name || 'archivo').replace(/[^\w.-]+/g, '_') || 'archivo';
  return isVideo
    ? `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t&name=${encodeURIComponent(safe)}`
    : `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=w2048`;
}

/** Sube bytes a una carpeta de Drive (sesión reanudable del lado del servidor). Devuelve { id }. */
export async function uploadBufferToDriveFolder(accessToken, { folderId, name, mimeType, buffer, fetchFn = fetch }) {
  const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
  if (!bytes.length) throw new Error('Archivo vacío.');
  const { sessionUrl } = await createResumableDriveUploadSession(accessToken, { folderId, name, mimeType, fileSize: bytes.length, fetchFn });
  const put = await fetchFn(sessionUrl, { method: 'PUT', headers: { 'Content-Type': String(mimeType || 'application/octet-stream') }, body: bytes });
  const meta = await put.json().catch(() => ({}));
  if (!put.ok || !meta?.id) throw new Error(meta?.error?.message || `Google Drive no recibió "${name}" (HTTP ${put.status}).`);
  return { id: meta.id };
}

// ── Carpeta pública para publicar ─────────────────────────────────────────
// Instagram baja cada foto/video desde un link público. Esta carpeta tiene "cualquiera con el link puede ver"
// (los archivos de adentro lo heredan); lo que se sube acá se borra solo a los pocos días.
export const AGENCY_DRIVE_PUBLIC_NAME = 'Para publicar (link público, se borra solo)';
export const PUBLIC_DRIVE_RETENTION_DAYS = 3;

export async function ensurePublicPublishFolder(accessToken, db, { fetchFn = fetch } = {}) {
  db.settings = db.settings || {};
  db.settings.agencyDrive = db.settings.agencyDrive || {};
  const cfg = db.settings.agencyDrive;
  const root = await ensureDriveFolder(accessToken, { name: AGENCY_DRIVE_ROOT_NAME, existingId: cfg.rootFolderId }, fetchFn);
  cfg.rootFolderId = root.id;
  const folder = await ensureDriveFolder(accessToken, { name: AGENCY_DRIVE_PUBLIC_NAME, parentId: root.id, existingId: cfg.publicFolderId }, fetchFn);
  if (folder.id !== cfg.publicFolderId || !cfg.publicFolderShared) {
    const resp = await fetchFn(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folder.id)}/permissions?fields=id`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'reader', type: 'anyone' })
    });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data?.error?.message || 'Google Drive no dejó compartir la carpeta para publicar.');
    }
    cfg.publicFolderShared = true;
  }
  cfg.publicFolderId = folder.id;
  return folder.id;
}

// Espejo del panel: copias livianas (vistas previas) de lo que solo está en el disco de una PC, para que la nube y la
// otra PC lo vean. Reemplaza al espejo de Cloudinary cuando Cloudinary está apagado. Link público de solo lectura;
// no se limpia sola (la PC vuelve a subir lo que falte).
export const AGENCY_DRIVE_MIRROR_NAME = 'Espejo del panel (vistas livianas)';

export async function ensureMirrorFolder(accessToken, db, { fetchFn = fetch } = {}) {
  db.settings = db.settings || {};
  db.settings.agencyDrive = db.settings.agencyDrive || {};
  const cfg = db.settings.agencyDrive;
  const root = await ensureDriveFolder(accessToken, { name: AGENCY_DRIVE_ROOT_NAME, existingId: cfg.rootFolderId }, fetchFn);
  cfg.rootFolderId = root.id;
  const folder = await ensureDriveFolder(accessToken, { name: AGENCY_DRIVE_MIRROR_NAME, parentId: root.id, existingId: cfg.mirrorFolderId }, fetchFn);
  if (folder.id !== cfg.mirrorFolderId || !cfg.mirrorFolderShared) {
    const resp = await fetchFn(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folder.id)}/permissions?fields=id`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'reader', type: 'anyone' })
    });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data?.error?.message || 'Google Drive no dejó compartir la carpeta del espejo.');
    }
    cfg.mirrorFolderShared = true;
  }
  cfg.mirrorFolderId = folder.id;
  return folder.id;
}

/** Borra de la carpeta pública lo subido hace más de `maxAgeDays` (Instagram ya lo bajó). */
export async function cleanupPublicPublishFolder(accessToken, folderId, {
  maxAgeDays = PUBLIC_DRIVE_RETENTION_DAYS, nowMs = Date.now(), maxFiles = 50, fetchFn = fetch
} = {}) {
  if (!folderId) return { deleted: 0 };
  const headers = { Authorization: `Bearer ${accessToken}` };
  const cutoff = new Date(nowMs - maxAgeDays * DAY_MS).toISOString();
  const q = `'${escapeDriveQueryValue(folderId)}' in parents and trashed = false and createdTime < '${cutoff}'`;
  const list = await fetchFn(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id)&pageSize=${maxFiles}`, { headers });
  if (!list.ok) return { deleted: 0 };
  const files = (await list.json().catch(() => ({})))?.files || [];
  let deleted = 0;
  for (const f of files) {
    if (!f?.id) continue;
    const r = await fetchFn(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(f.id)}`, { method: 'DELETE', headers });
    if (r.ok || r.status === 404) deleted += 1;
  }
  return { deleted };
}

function publishedAtMsForUpload(client, u) {
  const posts = Array.isArray(client?.posts) ? client.posts : [];
  const matches = posts.filter(p => p && p.status === 'published' && (
    p.sourceUploadId === u.id ||
    (Array.isArray(p.sourceUploadIds) && p.sourceUploadIds.includes(u.id)) ||
    (u.url && (p.mediaUrl === u.url || (Array.isArray(p.mediaUrls) && p.mediaUrls.includes(u.url))))
  ));
  if (matches.length) {
    let newest = 0;
    for (const p of matches) {
      const ms = Date.parse(p.publishedAt || '');
      if (Number.isFinite(ms) && ms > newest) newest = ms;
    }
    if (newest > 0) return newest;
  }
  if (u.status === 'used' && u.usedAt) {
    const ms = Date.parse(u.usedAt);
    if (Number.isFinite(ms)) return ms;
  }
  return 0;
}

export function findExpiredPublishedDriveItems(db, { retentionDays = DEFAULT_RETENTION_DAYS, nowMs = Date.now() } = {}) {
  const days = clampRetentionDays(retentionDays);
  const cutoffMs = nowMs - days * DAY_MS;
  const expired = [];
  let protectedSkipped = 0;

  for (const client of (db?.clients || [])) {
    for (const u of (client?.uploads || [])) {
      if (!u || !u.driveFileId || u.driveTrashedAt) continue;
      if (isProtectedUpload(u)) {
        protectedSkipped += 1;
        continue;
      }
      const pubMs = publishedAtMsForUpload(client, u);
      if (!pubMs || pubMs > cutoffMs) continue;
      const ageDays = Math.floor((nowMs - pubMs) / DAY_MS);
      expired.push({
        clientId: client.id,
        clientName: client.businessName || client.name || client.id,
        uploadId: u.id,
        filename: u.filename || u.id,
        driveFileId: String(u.driveFileId),
        publishedAt: new Date(pubMs).toISOString(),
        ageDays
      });
    }
  }

  return { retentionDays: days, expired, protectedSkipped };
}

export async function cleanupExpiredAgencyDriveFiles(accessToken, db, {
  retentionDays = DEFAULT_RETENTION_DAYS,
  dryRun = true,
  maxFiles = 100,
  nowMs = Date.now(),
  fetchFn = fetch
} = {}) {
  const { retentionDays: days, expired, protectedSkipped } = findExpiredPublishedDriveItems(db, { retentionDays, nowMs });
  const targets = expired.slice(0, Math.max(1, Math.min(500, Number(maxFiles) || 100)));

  if (dryRun) {
    return {
      dryRun: true,
      retentionDays: days,
      eligibleCount: expired.length,
      protectedSkipped,
      trashedCount: 0,
      errors: [],
      sample: targets.slice(0, 20)
    };
  }

  let trashedCount = 0;
  const errors = [];
  const nowIso = new Date(nowMs).toISOString();

  for (const item of targets) {
    try {
      const resp = await fetchFn(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(item.driveFileId)}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ trashed: true })
      });
      if (!resp.ok && resp.status !== 404) {
        const d = await resp.json().catch(() => ({}));
        errors.push({ fileId: item.driveFileId, filename: item.filename, error: d?.error?.message || `HTTP ${resp.status}` });
        continue;
      }
      const client = (db.clients || []).find(c => c.id === item.clientId);
      const up = (client?.uploads || []).find(u => u.id === item.uploadId);
      if (up) {
        up.driveTrashedAt = nowIso;
        up.driveCleanupReason = `published_${days}d`;
      }
      trashedCount += 1;
    } catch (err) {
      errors.push({ fileId: item.driveFileId, filename: item.filename, error: err?.message || 'Error al mover a papelera' });
    }
  }

  const summary = {
    retentionDays: days,
    eligibleCount: expired.length,
    protectedSkipped,
    trashedCount,
    errorCount: errors.length,
    ranAt: nowIso
  };
  db.settings = db.settings || {};
  db.settings.agencyDrive = db.settings.agencyDrive || {};
  db.settings.agencyDrive.lastCleanupAt = nowIso;
  db.settings.agencyDrive.lastCleanupSummary = summary;

  return { dryRun: false, ...summary, errors: errors.slice(0, 20) };
}
