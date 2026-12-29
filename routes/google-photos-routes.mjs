// Importación y sincronización de álbumes de Google Fotos y limpieza de duplicados
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import { saveAgencyDB, readAgencyDB, sanitizeClientForPublic } from '../agency-manager.mjs';
import { isUploadSourceKeyDeleted, recordUploadTombstones } from '../karen-agency-vercel/api/_shared/upload-tombstones.mjs';
import {
  parseGooglePhotosAlbum, parseGooglePhotosAlbumTitle, googlePhotosAlbumFolderId, mediaDedupeKey,
  collectUsedMediaRefs, googlePhotosMediaUrl, repairGooglePhotosItems, findSafeDuplicateUploadIds
} from '../karen-agency-vercel/api/_shared/google-photos-media.mjs';

export function mountGooglePhotosRoutes(app, deps) {
  const {
    getClientTokenFromReq
  } = deps;

  // ── 2C-bis. AUTO-SYNC DE ÁLBUMES DE GOOGLE PHOTOS ──────────────────────
  async function importGooglePhotosAlbum(db, client, photosUrl, { targetFormat = 'photo_bank', notes = '', processingMode = 'edit', albumName = '' } = {}) {
    const cleanUrl = String(photosUrl || '').trim();
    if (!cleanUrl || !/(photos\.app\.goo\.gl|photos\.google\.com)/i.test(cleanUrl)) {
      throw new Error('Link inválido. Pegá un enlace compartido de Google Photos (photos.app.goo.gl/... o photos.google.com/share/...).');
    }
    const resp = await fetch(cleanUrl, {
      redirect: 'follow',
      signal: AbortSignal.timeout(20_000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8'
      }
    });
    if (!resp.ok) throw new Error(`No se pudo abrir el álbum de Google Photos (HTTP ${resp.status}). Verificá que sea público.`);
    const html = await resp.text();
    // Cada elemento con su tipo (foto o video); si Google cambia el formato, fallback estricto solo /pw/ (evita íconos de perfil).
    const albumItems = parseGooglePhotosAlbum(html);
    const typeByBase = new Map(albumItems.map(it => [it.base, it.type]));
    let baseUrls = [...new Set(albumItems.map(it => it.base))];
    if (baseUrls.length === 0) {
      const googlePhotoMatches = html
        .replaceAll('\\/', '/')
        .match(/https:\/\/lh[3-6]\.googleusercontent\.com\/pw\/[A-Za-z0-9_-]+/g) || [];
      baseUrls = [...new Set(googlePhotoMatches.map(url => url.replace(/=.*$/, '')))];
    }
    if (baseUrls.length === 0) throw new Error('No se encontraron fotos en ese enlace. Asegurate de que el álbum compartido sea público y tenga fotos.');

    const nowIso = new Date().toISOString();
    const validFormat = ['feed', 'story', 'reel', 'logo_business', 'photo_bank'].includes(targetFormat) ? targetFormat : 'photo_bank';
    const mode = processingMode === 'as_is' ? 'as_is' : 'edit';
    client.uploads = Array.isArray(client.uploads)
      ? client.uploads.filter(u => !(
        u && u.provider === 'google-photos' &&
        (!Array.isArray(u.usedInPostIds) || u.usedInPostIds.length === 0) &&
        /^https:\/\/lh[3-6]\.googleusercontent\.com\//i.test(String(u.url || '')) &&
        !/\/pw\//i.test(String(u.url || ''))
      ))
      : [];
    client.googlePhotosSyncAlbums = Array.isArray(client.googlePhotosSyncAlbums) ? client.googlePhotosSyncAlbums : [];

    const existingAlbum = client.googlePhotosSyncAlbums.find(a => a.url === cleanUrl);
    const existingForAlbum = client.uploads.find(u => u.googlePhotosAlbumUrl === cleanUrl && u.bankFolderId);
    const parsedTitle = parseGooglePhotosAlbumTitle(html);
    const explicitAlbumName = String(albumName || '').trim().slice(0, 80);
    const rawNotes = String(notes || '').trim();
    const cleanNotes = /^importado desde\s+(álbum de\s+|album de\s+)?google photos\b/i.test(rawNotes) ? '' : rawNotes;
    const resolvedFolderId = existingAlbum?.folderId || existingForAlbum?.bankFolderId || googlePhotosAlbumFolderId(cleanUrl);
    const resolvedAlbumName = (
      explicitAlbumName ||
      parsedTitle ||
      existingAlbum?.albumName ||
      existingForAlbum?.bankFolderName ||
      cleanNotes ||
      'Álbum Google Photos'
    ).slice(0, 80);

    const existingByKey = new Map();
    for (const u of client.uploads) {
      if (!u || u.status === 'trashed') continue;
      const k = mediaDedupeKey(u);
      if (!k) continue;
      if (!existingByKey.has(k)) existingByKey.set(k, []);
      existingByKey.get(k).push(u);
    }
    const { usedIds, usedKeys } = collectUsedMediaRefs(client);
    if (validFormat === 'photo_bank') {
      const hasRealName = Boolean(resolvedAlbumName && resolvedAlbumName !== 'Álbum Google Photos');
      for (const u of client.uploads) {
        if (u.googlePhotosAlbumUrl !== cleanUrl || (u.targetFormat || 'feed') !== 'photo_bank') continue;
        if (!u.bankFolderId) u.bankFolderId = resolvedFolderId;
        if (!u.bankFolderName || explicitAlbumName || (hasRealName && u.bankFolderName === 'Álbum Google Photos')) {
          u.bankFolderName = resolvedAlbumName;
        }
      }
    }

    const imported = [];
    let duplicatesCount = 0;
    let alreadyUsedCount = 0;
    const duplicateAlbumNamesSet = new Set();
    const seenInThisRun = new Set();
    for (const baseUrl of baseUrls) {
      const dedupeKey = mediaDedupeKey(baseUrl);
      if (!dedupeKey || seenInThisRun.has(dedupeKey)) {
        if (dedupeKey) duplicatesCount++;
        continue;
      }
      seenInThisRun.add(dedupeKey);
      const existingMatches = existingByKey.get(dedupeKey) || [];
      if (existingMatches.length > 0) {
        const otherAlbumMatch = existingMatches.find(u => u.googlePhotosAlbumUrl !== cleanUrl);
        if (otherAlbumMatch || existingMatches.length > 1) {
          duplicatesCount++;
          for (const m of existingMatches) {
            if (m.googlePhotosAlbumUrl !== cleanUrl) {
              duplicateAlbumNamesSet.add(m.bankFolderName || (m.googlePhotosAlbumUrl ? 'Otro álbum' : 'Galería'));
            }
          }
        }
        if (usedKeys.has(dedupeKey) || existingMatches.some(m => usedIds.has(String(m.id || '')))) {
          alreadyUsedCount++;
        }
        continue;
      }
      if (usedKeys.has(dedupeKey)) alreadyUsedCount++;
      const photoId = baseUrl.split('/').pop() || `gp_${Date.now().toString(36)}`;
      if (isUploadSourceKeyDeleted(client, `gp:${photoId}`)) continue;
      const mediaType = typeByBase.get(baseUrl) === 'video' ? 'video' : 'image';
      const item = {
        id: `up_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        googlePhotosId: photoId,
        googlePhotosAlbumUrl: cleanUrl,
        ...(validFormat === 'photo_bank' ? { bankFolderId: resolvedFolderId, bankFolderName: resolvedAlbumName } : {}),
        filename: `gphotos_${photoId.slice(0, 10)}.${mediaType === 'video' ? 'mp4' : 'jpg'}`,
        url: googlePhotosMediaUrl(baseUrl, mediaType),
        provider: 'google-photos',
        source: 'google_photos',
        type: mediaType,
        targetFormat: validFormat,
        processingMode: mode,
        notes: String(notes || 'Importado desde álbum de Google Photos').slice(0, 500),
        status: 'pending',
        usageCount: 0,
        reusable: validFormat !== 'photo_bank',
        usedInPostIds: [],
        uploadedAt: nowIso
      };
      client.uploads.unshift(item);
      existingByKey.set(dedupeKey, [item]);
      imported.push(item);
    }
    const duplicateAlbumNames = [...duplicateAlbumNamesSet].slice(0, 8);
    // Lo ya importado como foto chica (o como captura de un video) pasa a su versión buena
    if (albumItems.length) repairGooglePhotosItems(client, albumItems);

    if (Array.isArray(client.googlePhotosSyncDisabledUrls)) {
      client.googlePhotosSyncDisabledUrls = client.googlePhotosSyncDisabledUrls.filter(u => u !== cleanUrl);
    }
    if (existingAlbum) {
      existingAlbum.lastSyncedAt = nowIso;
      existingAlbum.lastCount = imported.length;
      existingAlbum.totalFound = baseUrls.length;
      existingAlbum.folderId = resolvedFolderId;
      existingAlbum.albumName = resolvedAlbumName;
      delete existingAlbum.lastError;
      if (targetFormat && ['feed', 'story', 'reel', 'logo_business', 'photo_bank'].includes(targetFormat)) existingAlbum.targetFormat = validFormat;
      if (notes) existingAlbum.notes = String(notes).slice(0, 500);
      existingAlbum.processingMode = mode;
    } else {
      client.googlePhotosSyncAlbums.unshift({
        url: cleanUrl,
        folderId: resolvedFolderId,
        albumName: resolvedAlbumName,
        targetFormat: validFormat,
        notes: String(notes || '').slice(0, 500),
        processingMode: mode,
        addedAt: nowIso,
        lastSyncedAt: nowIso,
        lastCount: imported.length,
        totalFound: baseUrls.length
      });
      if (client.googlePhotosSyncAlbums.length > 10) client.googlePhotosSyncAlbums = client.googlePhotosSyncAlbums.slice(0, 10);
    }

    if (imported.length > 0) {
      db.notifications = Array.isArray(db.notifications) ? db.notifications : [];
      db.notifications.unshift({
        id: `notif_${Date.now().toString(36)}`,
        clientId: client.id,
        clientName: client.businessName,
        type: 'new_upload',
        message: `${client.businessName} importó ${imported.length} foto(s) nueva(s) desde "${resolvedAlbumName}" (Google Photos).`,
        read: false,
        createdAt: nowIso
      });
    }
    saveAgencyDB(db);
    return { imported, totalFound: baseUrls.length, albumName: resolvedAlbumName, folderId: resolvedFolderId, duplicatesCount, alreadyUsedCount, duplicateAlbumNames };
  }

  async function runGooglePhotosSyncForClient(db, client) {
    client.googlePhotosSyncAlbums = Array.isArray(client.googlePhotosSyncAlbums) ? client.googlePhotosSyncAlbums : [];
    const disabled = new Set(Array.isArray(client.googlePhotosSyncDisabledUrls) ? client.googlePhotosSyncDisabledUrls : []);
    const known = new Set(client.googlePhotosSyncAlbums.map(a => a.url));
    for (const u of client.uploads || []) {
      if (u.googlePhotosAlbumUrl && !known.has(u.googlePhotosAlbumUrl) && !disabled.has(u.googlePhotosAlbumUrl)) {
        known.add(u.googlePhotosAlbumUrl);
        client.googlePhotosSyncAlbums.push({
          url: u.googlePhotosAlbumUrl,
          folderId: u.bankFolderId || googlePhotosAlbumFolderId(u.googlePhotosAlbumUrl),
          albumName: u.bankFolderName || '',
          targetFormat: u.targetFormat || 'photo_bank',
          notes: u.notes || '',
          processingMode: u.processingMode || 'edit',
          addedAt: u.uploadedAt || new Date().toISOString(),
          lastSyncedAt: null
        });
      }
    }
    let importedCount = 0;
    for (const album of client.googlePhotosSyncAlbums.slice(0, 10)) {
      try {
        const { imported } = await importGooglePhotosAlbum(db, client, album.url, {
          targetFormat: album.targetFormat || 'photo_bank',
          notes: album.notes || '',
          processingMode: album.processingMode || 'edit',
          albumName: album.albumName && album.albumName !== 'Álbum Google Photos' ? album.albumName : ''
        });
        importedCount += imported.length;
      } catch (err) {
        album.lastError = err.message;
        album.lastSyncedAt = new Date().toISOString();
      }
    }
    saveAgencyDB(db);
    return { importedCount, albums: client.googlePhotosSyncAlbums };
  }

  app.post('/api/agency/client/google-photos-sync/run', async (req, res) => {
    try {
      const token = getClientTokenFromReq(req);
      const db = readAgencyDB();
      const client = db.clients.find(c => c.token === token);
      if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
      const { importedCount, albums } = await runGooglePhotosSyncForClient(db, client);
      res.json({ success: true, importedCount, googlePhotosSyncAlbums: albums, client: sanitizeClientForPublic(client) });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.delete('/api/agency/client/google-photos-sync', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const targetUrl = String(req.body?.url || req.query?.url || '').trim();
    client.googlePhotosSyncAlbums = (client.googlePhotosSyncAlbums || []).filter(a => a.url !== targetUrl);
    if (targetUrl) {
      client.googlePhotosSyncDisabledUrls = [...new Set([...(client.googlePhotosSyncDisabledUrls || []), targetUrl])];
    }
    saveAgencyDB(db);
    res.json({ success: true, googlePhotosSyncAlbums: client.googlePhotosSyncAlbums, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/admin/clients/:id/google-photos-sync', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const { importedCount, albums } = await runGooglePhotosSyncForClient(db, client);
      res.json({ success: true, importedCount, googlePhotosSyncAlbums: albums, client: sanitizeClientForPublic(client) });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.delete('/api/agency/admin/clients/:id/google-photos-sync', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const targetUrl = String(req.body?.url || req.query?.url || '').trim();
    client.googlePhotosSyncAlbums = (client.googlePhotosSyncAlbums || []).filter(a => a.url !== targetUrl);
    if (targetUrl) {
      client.googlePhotosSyncDisabledUrls = [...new Set([...(client.googlePhotosSyncDisabledUrls || []), targetUrl])];
    }
    saveAgencyDB(db);
    res.json({ success: true, googlePhotosSyncAlbums: client.googlePhotosSyncAlbums, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/client/import-google-photos', async (req, res) => {
    try {
      const token = getClientTokenFromReq(req);
      const db = readAgencyDB();
      const client = db.clients.find(c => c.token === token);
      if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
      const { imported, totalFound, albumName, folderId, duplicatesCount, alreadyUsedCount, duplicateAlbumNames } = await importGooglePhotosAlbum(db, client, req.body?.photosUrl || req.body?.url, {
        targetFormat: req.body?.targetFormat,
        notes: req.body?.notes,
        processingMode: req.body?.processingMode,
        albumName: req.body?.albumName
      });
      res.json({ success: true, count: imported.length, totalFound, albumName, folderId, duplicatesCount, alreadyUsedCount, duplicateAlbumNames });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/clients/:id/import-google-photos', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const { imported, totalFound, albumName, folderId, duplicatesCount, alreadyUsedCount, duplicateAlbumNames } = await importGooglePhotosAlbum(db, client, req.body?.photosUrl || req.body?.url, {
        targetFormat: req.body?.targetFormat,
        notes: req.body?.notes,
        processingMode: req.body?.processingMode,
        albumName: req.body?.albumName
      });
      res.json({ success: true, count: imported.length, totalFound, albumName, folderId, duplicatesCount, alreadyUsedCount, duplicateAlbumNames });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/clients/:id/uploads/remove-duplicates', (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const idsToDelete = findSafeDuplicateUploadIds(client, {
        albumUrl: String(req.body?.albumUrl || '').trim(),
        folderId: String(req.body?.folderId || '').trim()
      });
      if (!idsToDelete.length) {
        return res.json({ success: true, removedCount: 0, message: 'No hay copias duplicadas sin usar para eliminar en este álbum.' });
      }
      const delSet = new Set(idsToDelete);
      const removed = (client.uploads || []).filter(u => delSet.has(String(u?.id || '')));
      client.uploads = (client.uploads || []).filter(u => !delSet.has(String(u?.id || '')));
      recordUploadTombstones(client, removed, { recordSourceKeys: false });
      saveAgencyDB(db);
      res.json({ success: true, removedCount: idsToDelete.length });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/client/uploads/remove-duplicates', (req, res) => {
    try {
      const token = getClientTokenFromReq(req);
      const db = readAgencyDB();
      const client = db.clients.find(c => c.token === token);
      if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
      const idsToDelete = findSafeDuplicateUploadIds(client, {
        albumUrl: String(req.body?.albumUrl || '').trim(),
        folderId: String(req.body?.folderId || '').trim()
      });
      if (!idsToDelete.length) {
        return res.json({ success: true, removedCount: 0, message: 'No hay copias duplicadas sin usar para eliminar en este álbum.' });
      }
      const delSet = new Set(idsToDelete);
      const removed = (client.uploads || []).filter(u => delSet.has(String(u?.id || '')));
      client.uploads = (client.uploads || []).filter(u => !delSet.has(String(u?.id || '')));
      recordUploadTombstones(client, removed, { recordSourceKeys: false });
      saveAgencyDB(db);
      res.json({ success: true, removedCount: idsToDelete.length });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });
  return { importGooglePhotosAlbum, runGooglePhotosSyncForClient };
}
