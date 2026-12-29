// Importación y sincronización desde Google Drive
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import {
  saveRawClientUploadFile, saveAgencyDbChanges, addAdminNotification, readAgencyDB, sanitizeClientForPublic,
  saveAgencyDB
} from '../agency-manager.mjs';
import { isUploadSourceKeyDeleted } from '../karen-agency-vercel/api/_shared/upload-tombstones.mjs';

export function mountDriveImportRoutes(app, deps) {
  const {
    getClientTokenFromReq, importGooglePhotosAlbum
  } = deps;

  // ── 2C. IMPORTACIÓN AUTOMÁTICA DESDE GOOGLE DRIVE ───────────────────────
  async function downloadGoogleDriveFile(fileId, clientId, fallbackName = '') {
    let downloadUrl = `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`;
    // Tiempo máximo: corre dentro de la cola de publicación (concurrencia 1) y una descarga colgada la trababa entera.
    let resp = await fetch(downloadUrl, { redirect: 'follow', signal: AbortSignal.timeout(5 * 60_000) });
    let contentType = resp.headers.get('content-type') || '';

    // Si Drive devuelve página de confirmación de virus para archivos grandes
    if (contentType.includes('text/html')) {
      const html = await resp.text();
      const confirmMatch = html.match(/confirm=([0-9A-Za-z_-]+)/) || html.match(/name="confirm"\s+value="([^"]+)"/);
      const uuidMatch = html.match(/name="uuid"\s+value="([^"]+)"/);
      if (confirmMatch) {
        const confirmUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=${encodeURIComponent(confirmMatch[1])}${uuidMatch ? `&uuid=${encodeURIComponent(uuidMatch[1])}` : ''}`;
        resp = await fetch(confirmUrl, { redirect: 'follow', signal: AbortSignal.timeout(5 * 60_000) });
        contentType = resp.headers.get('content-type') || '';
      }
    }

    if (!resp.ok || contentType.includes('text/html')) {
      throw new Error('El archivo de Google Drive no es público o requiere permisos ("Cualquier persona con el enlace").');
    }

    const disposition = resp.headers.get('content-disposition') || '';
    const nameMatch = disposition.match(/filename\*?=(?:UTF-8'')?"?([^";\n]+)"?/i);
    const extFromMime = contentType.includes('video/mp4') ? '.mp4'
      : contentType.includes('video/quicktime') ? '.mov'
      : contentType.includes('video/') ? '.mp4'
      : contentType.includes('image/png') ? '.png'
      : contentType.includes('image/webp') ? '.webp' : '.jpg';
    const filename = nameMatch ? decodeURIComponent(nameMatch[1]) : (fallbackName || `drive_${fileId}${extFromMime}`);
    const arrayBuf = await resp.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    const saved = saveRawClientUploadFile(clientId, filename, buffer);
    const isVideo = contentType.startsWith('video/') || /\.(mp4|mov|webm|m4v)$/i.test(filename);
    return { saved, isVideo, filename };
  }

  async function handleDriveImportForClient(db, client, driveUrl, notes = '', processingMode = 'edit', options = {}) {
    const cleanUrl = String(driveUrl || '').trim();
    if (!cleanUrl) throw new Error('Pegá un link válido de Google Drive.');
    // Copia al empezar: las descargas tardan minutos y al guardar se aplican solo los cambios de esta importación
    // (antes se guardaba la copia vieja entera y una publicación que salió mientras tanto volvía a "programada").
    const baseDb = structuredClone(db);
    const saveChanges = () => saveAgencyDbChanges(baseDb, db);

    const folderMatch = cleanUrl.match(/\/folders\/([a-zA-Z0-9_-]+)/);
    const fileMatch = cleanUrl.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) || cleanUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/);

    const fileIds = [];
    if (folderMatch) {
      const folderPage = await fetch(`https://drive.google.com/drive/folders/${folderMatch[1]}`, { signal: AbortSignal.timeout(30_000) }).then(r => r.text());
      const idMatches = [...folderPage.matchAll(/\["([a-zA-Z0-9_-]{25,45})"/g)].map(m => m[1]);
      for (const id of new Set(idMatches)) {
        if (id !== folderMatch[1] && fileIds.length < 25) fileIds.push(id);
      }
      if (!fileIds.length && !options.silentIfEmpty) {
        throw new Error('No se encontraron archivos públicos en esa carpeta de Drive. Verificá que la carpeta esté compartida como "Cualquier persona con el enlace".');
      }
    } else if (fileMatch) {
      fileIds.push(fileMatch[1]);
    } else {
      throw new Error('Formato de link de Google Drive no reconocido.');
    }

    const mode = processingMode === 'as_is' ? 'as_is' : 'edit';
    client.uploads = Array.isArray(client.uploads) ? client.uploads : [];
    const existingDriveIds = new Set(client.uploads.map(u => u.driveFileId).filter(Boolean));
    const newFileIds = fileIds.filter(fid => !existingDriveIds.has(fid) && !isUploadSourceKeyDeleted(client, `drive:${fid}`)).slice(0, 15);

    if (folderMatch) {
      client.driveSyncFolders = Array.isArray(client.driveSyncFolders) ? client.driveSyncFolders : [];
      const existingFolder = client.driveSyncFolders.find(f => f.folderId === folderMatch[1]);
      const nowIso = new Date().toISOString();
      if (existingFolder) {
        existingFolder.url = cleanUrl;
        existingFolder.processingMode = mode;
        if (notes) existingFolder.notes = notes;
        existingFolder.lastSyncedAt = nowIso;
      } else {
        client.driveSyncFolders.unshift({
          folderId: folderMatch[1],
          url: cleanUrl,
          processingMode: mode,
          notes: String(notes || '').slice(0, 200),
          addedAt: nowIso,
          lastSyncedAt: nowIso
        });
        client.driveSyncFolders = client.driveSyncFolders.slice(0, 10);
      }
    }

    const imported = [];
    for (const fid of newFileIds) {
      try {
        const { saved, isVideo, filename } = await downloadGoogleDriveFile(fid, client.id);
        const item = {
          id: `up_${Date.now().toString(36)}_${fid.slice(0, 4)}`,
          driveFileId: fid,
          driveFolderId: folderMatch ? folderMatch[1] : null,
          filename: saved.filename,
          url: saved.url,
          provider: 'google-drive',
          source: 'google_drive',
          type: isVideo ? 'video' : 'image',
          ...(!isVideo ? { targetFormat: 'photo_bank' } : {}),
          processingMode: mode,
          notes: notes || `Sincronizado desde Google Drive (${filename})`,
          sizeBytes: saved.sizeBytes,
          status: 'pending',
          usageCount: 0,
          reusable: true,
          usedInPostIds: [],
          uploadedAt: new Date().toISOString()
        };
        client.uploads.unshift(item);
        imported.push(item);
      } catch (e) {
        console.warn('[DRIVE-IMPORT] Saltando archivo', fid, e.message);
      }
    }

    if (!imported.length && !options.silentIfEmpty) {
      if (existingDriveIds.size > 0 && fileIds.length > 0) {
        saveChanges();
        return [];
      }
      throw new Error('No se pudo descargar ningún archivo nuevo. Asegurate que el enlace de Google Drive sea público.');
    }

    if (imported.length > 0) {
      addAdminNotification(db, {
        clientId: client.id,
        clientName: client.businessName,
        type: 'new_upload',
        message: `${client.businessName} sincronizó ${imported.length} archivo(s) nuevos desde Google Drive a la galería.`
      });
    }
    saveChanges();
    return imported;
  }

  async function runDriveSyncForClient(db, client) {
    const folders = Array.isArray(client?.driveSyncFolders) ? client.driveSyncFolders : [];
    let totalImported = 0;
    for (const f of folders) {
      if (!f?.url) continue;
      try {
        const added = await handleDriveImportForClient(db, client, f.url, f.notes || '', f.processingMode || 'edit', { silentIfEmpty: true });
        totalImported += added.length;
      } catch (err) {
        console.warn('[DRIVE-SYNC-AGENT] Error en carpeta', f.folderId, err.message);
      }
    }
    return totalImported;
  }

  app.post('/api/agency/client/import-drive', async (req, res) => {
    try {
      const token = getClientTokenFromReq(req);
      const db = readAgencyDB();
      const client = db.clients.find(c => c.token === token);
      if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
      const { driveUrl, notes, processingMode, targetFormat, albumName } = req.body || {};
      const rawUrl = String(driveUrl || '').trim();
      if (/(photos\.app\.goo\.gl|photos\.google\.com)/i.test(rawUrl)) {
        const { imported, totalFound, albumName: resolvedName, folderId, duplicatesCount, alreadyUsedCount, duplicateAlbumNames } = await importGooglePhotosAlbum(db, client, rawUrl, {
          targetFormat,
          notes,
          processingMode,
          albumName
        });
        return res.json({ success: true, count: imported.length, totalFound, albumName: resolvedName, folderId, duplicatesCount, alreadyUsedCount, duplicateAlbumNames, provider: 'google-photos', driveSyncFolders: client.driveSyncFolders || [] });
      }
      const imported = await handleDriveImportForClient(db, client, rawUrl, notes, processingMode);
      res.json({ success: true, imported, count: imported.length, driveSyncFolders: client.driveSyncFolders || [] });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/client/drive-sync/run', async (req, res) => {
    try {
      const token = getClientTokenFromReq(req);
      const db = readAgencyDB();
      const client = db.clients.find(c => c.token === token);
      if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
      const importedCount = await runDriveSyncForClient(db, client);
      res.json({ success: true, importedCount, driveSyncFolders: client.driveSyncFolders || [], client: sanitizeClientForPublic(client) });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.delete('/api/agency/client/drive-sync/:folderId', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    client.driveSyncFolders = (client.driveSyncFolders || []).filter(f => f.folderId !== req.params.folderId);
    saveAgencyDB(db);
    res.json({ success: true, driveSyncFolders: client.driveSyncFolders, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/admin/clients/:id/import-drive', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const { driveUrl, notes, processingMode, targetFormat, albumName } = req.body || {};
      const rawUrl = String(driveUrl || '').trim();
      if (/(photos\.app\.goo\.gl|photos\.google\.com)/i.test(rawUrl)) {
        const { imported, totalFound, albumName: resolvedName, folderId, duplicatesCount, alreadyUsedCount, duplicateAlbumNames } = await importGooglePhotosAlbum(db, client, rawUrl, {
          targetFormat,
          notes,
          processingMode,
          albumName
        });
        return res.json({ success: true, count: imported.length, totalFound, albumName: resolvedName, folderId, duplicatesCount, alreadyUsedCount, duplicateAlbumNames, provider: 'google-photos', driveSyncFolders: client.driveSyncFolders || [] });
      }
      const imported = await handleDriveImportForClient(db, client, rawUrl, notes, processingMode);
      res.json({ success: true, imported, count: imported.length, driveSyncFolders: client.driveSyncFolders || [] });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/clients/:id/drive-sync', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const importedCount = await runDriveSyncForClient(db, client);
      res.json({ success: true, importedCount, driveSyncFolders: client.driveSyncFolders || [], client: sanitizeClientForPublic(client) });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });
  return { runDriveSyncForClient };
}
