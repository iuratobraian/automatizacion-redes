// Admin: re-corte y pre-unión de clips, próximos turnos, estrategia, audios, subidas y recomendaciones
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import { splitCloneVideoToClips, normalizeCloneJoinMode, joinCloneClipFiles } from '../clone-video.mjs';
import { takeKeyOf } from '../avatar-looks.mjs';
import {
  readAgencyDB, DATA_DIR, CLIENT_UPLOADS_DIR, uploadBase64ToCloudinary, saveRawClientUploadFile,
  saveAgencyDbChanges, saveAgencyDB, saveClientUploadFile
} from '../agency-manager.mjs';
import { buildClientStrategySnapshot } from '../karen-agency-vercel/api/_shared/client-strategy.mjs';
import { nextSlots as regimeNextSlots } from '../publishing-regimes.mjs';

export function mountAdminMediaToolsRoutes(app, deps) {
  const {
    MEDIA_PROXY_HOSTS, registerAdminClientUpload, geminiKey, learnedHoursFor
  } = deps;

  // Recortar en servidor una toma entera sin separar (reusa splitCloneVideoToClips: silencedetect + fallback RMS)
  app.post('/api/agency/admin/clients/:id/media/:uploadId/resplit', async (req, res) => {
    const db0 = readAgencyDB();
    const client0 = (db0.clients || []).find(c => c.id === req.params.id);
    if (!client0) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const orig = (client0.uploads || []).find(u => u && u.id === req.params.uploadId);
    if (!orig) return res.status(404).json({ success: false, error: 'Archivo no encontrado' });
    if (orig.status === 'trashed') return res.status(400).json({ success: false, error: 'El archivo está en la papelera.' });
    if (orig.cloneType === 'complete') return res.status(400).json({ success: false, error: 'Una charla completa no se puede volver a recortar en clips.' });
    const origUrl = String(orig.url || '').trim();
    const isVideoOrig = orig.type === 'video' || /\/video\/upload\/|\.(mp4|mov|webm|m4v|mkv|avi)(\?|$)/i.test(origUrl);
    if (!isVideoOrig) return res.status(400).json({ success: false, error: 'Solo se pueden recortar videos.' });
    const existingPieces = (client0.uploads || []).filter(u => u && u.status !== 'trashed' && u.avatarSourceId === orig.id);
    if (existingPieces.length >= 2) {
      return res.status(409).json({ success: false, error: 'Esta toma ya fue recortada en clips individuales.' });
    }
    const rawPhrases = Array.isArray(req.body?.phrases) && req.body.phrases.length
      ? req.body.phrases
      : String(orig.avatarPhrase || orig.clonePhrase || orig.avatarHook || '').split(/\s*\|\s*/);
    const phrases = rawPhrases.map(p => String(p || '').trim()).filter(Boolean);
    if (phrases.length < 2) {
      return res.status(400).json({ success: false, error: 'Este video no tiene al menos 2 frases separadas por " | " para recortar.' });
    }
    const tmpDir = path.join(DATA_DIR, 'resplit-tmp', `${client0.id}-${crypto.randomUUID()}`);
    fs.mkdirSync(tmpDir, { recursive: true });
    try {
      let localFile = '';
      if (origUrl.startsWith('/uploads/')) {
        const root = path.resolve(CLIENT_UPLOADS_DIR);
        const resolved = path.resolve(CLIENT_UPLOADS_DIR, origUrl.slice('/uploads/'.length));
        if (resolved.startsWith(root + path.sep) && fs.existsSync(resolved)) localFile = resolved;
      }
      if (!localFile) {
        if (!/^https?:\/\//i.test(origUrl)) {
          return res.status(400).json({ success: false, error: 'No se encontró el archivo local ni una URL descargable para recortar.' });
        }
        let parsedUrl;
        try { parsedUrl = new URL(origUrl); } catch { return res.status(400).json({ success: false, error: 'URL de video inválida.' }); }
        if (!MEDIA_PROXY_HOSTS.test(parsedUrl.hostname)) {
          return res.status(400).json({ success: false, error: `Host no permitido para descarga (${parsedUrl.hostname}).` });
        }
        const dl = await fetch(parsedUrl.toString(), { signal: AbortSignal.timeout(45_000) });
        if (!dl.ok) return res.status(400).json({ success: false, error: `No se pudo descargar el video (${dl.status}).` });
        const ctype = String(dl.headers.get('content-type') || '').toLowerCase();
        if (ctype && !ctype.startsWith('video/') && !ctype.startsWith('application/octet-stream')) {
          return res.status(400).json({ success: false, error: `El archivo remoto no es un video válido (${ctype}).` });
        }
        const MAX_RESPLIT_BYTES = 80 * 1024 * 1024;
        const cl = Number(dl.headers.get('content-length') || 0);
        if (cl > MAX_RESPLIT_BYTES) {
          return res.status(400).json({ success: false, error: 'El video excede el límite máximo de 80 MB.' });
        }
        const buf = Buffer.from(await dl.arrayBuffer());
        if (buf.length > MAX_RESPLIT_BYTES) {
          return res.status(400).json({ success: false, error: 'El video excede el límite máximo de 80 MB.' });
        }
        localFile = path.join(tmpDir, 'source.mp4');
        fs.writeFileSync(localFile, buf);
      }
      const minSeg = orig.cloneUnit === 'palabra' ? 0.3 : 0.8;
      const parts = await splitCloneVideoToClips({ file: localFile, phrases, outDir: tmpDir, minSeg });
      if (parts.length < 2) {
        return res.status(400).json({ success: false, error: 'No se detectaron pausas suficientes para separar las frases.' });
      }
      // 1) Preparar todos los archivos (Cloudinary + copia local) antes de tocar la DB
      const staged = [];
      for (const piece of parts) {
        const buffer = fs.readFileSync(piece.file);
        const baseName = path.basename(piece.file);
        let cloudUrl = '';
        let provider = orig.provider || 'resplit';
        try {
          const cld = await uploadBase64ToCloudinary(buffer.toString('base64'), baseName, 'video');
          if (cld?.url) { cloudUrl = cld.url; provider = 'cloudinary'; }
        } catch {}
        const savedFile = saveRawClientUploadFile(client0.id, baseName, buffer);
        const phraseLabel = String(piece.phrase || phrases[piece.index] || '').trim().slice(0, 200);
        staged.push({
          piece,
          phraseLabel,
          finalUrl: cloudUrl || savedFile.url,
          filename: savedFile.filename,
          sizeBytes: savedFile.sizeBytes,
          provider
        });
      }
      // 2) Commit atómico único en DB
      const fresh = readAgencyDB();
      const baseFresh = structuredClone(fresh);
      const fc = (fresh.clients || []).find(c => c.id === client0.id);
      if (!fc) return res.status(404).json({ success: false, error: 'Cliente no encontrado al guardar los recortes.' });
      const origIsClone = orig.category === 'mi_clon' || orig.groupId === 'folder_mi_clon' || (orig.isCloneVideo && !orig.avatarTalkClip);
      const targetCategory = origIsClone ? 'mi_clon' : 'avatar';
      const targetGroupId = origIsClone ? 'folder_mi_clon' : 'folder_avatar';
      const targetGroupName = origIsClone ? 'MI clon' : 'Avatar';
      const created = [];
      for (const s of staged) {
        const reg = registerAdminClientUpload({
          db: fresh,
          client: fc,
          finalUrl: s.finalUrl,
          filename: s.filename,
          isVideo: true,
          notes: `Recorte ${s.piece.index + 1}/${parts.length}: ${s.phraseLabel}`.slice(0, 480),
          processingMode: 'edit',
          targetFormat: 'reel',
          groupId: targetGroupId,
          groupName: targetGroupName,
          sizeBytes: s.sizeBytes,
          provider: s.provider,
          autoCreateReel: false
        });
        const up = (fc.uploads || []).find(u => u.id === reg.upload.id);
        if (up) {
          up.category = targetCategory;
          up.isAvatarHook = Boolean(orig.isAvatarHook);
          up.isCloneVideo = Boolean(orig.isCloneVideo);
          up.avatarTalkClip = Boolean(orig.avatarTalkClip);
          up.avatarUniversal = Boolean(orig.avatarUniversal);
          if (orig.avatarRole) up.avatarRole = orig.avatarRole;
          if (orig.avatarCloser) up.avatarCloser = true;
          up.avatarSourceId = orig.id;
          up.cloneSourceId = orig.id;
          up.cloneType = 'clip';
          up.cloneUnit = orig.cloneUnit || '';
          if (orig.cloneLegacy) up.cloneLegacy = true;
          up.durationSec = s.piece.durationSec;
          up.aiGenerated = Boolean(orig.aiGenerated);
          if (orig.isAvatarHook || targetCategory === 'avatar') {
            up.avatarPhrase = s.phraseLabel;
            up.avatarPhraseIndex = s.piece.index;
            up.avatarPhraseCount = parts.length;
          }
          if (orig.isCloneVideo || orig.clonePhrase || targetCategory === 'mi_clon') {
            up.clonePhrase = s.phraseLabel;
            up.clonePhraseIndex = s.piece.index;
            up.clonePhraseCount = parts.length;
          }
          created.push({ id: up.id, url: up.url, phrase: s.phraseLabel, durationSec: s.piece.durationSec, index: s.piece.index });
        }
      }
      saveAgencyDbChanges(baseFresh, fresh);
      res.json({ success: true, clips: created });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    } finally {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    }
  });

  // Unir en servidor 2 o más videos del cliente en un MP4 previo (ej. tomas para editar o usar en la Fábrica)
  app.post('/api/agency/admin/clients/:id/media/prejoin', async (req, res) => {
    const db0 = readAgencyDB();
    const client0 = (db0.clients || []).find(c => c.id === req.params.id);
    if (!client0) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const uploadIds = (Array.isArray(req.body?.uploadIds) ? req.body.uploadIds : [])
      .map(id => String(id || '').trim())
      .filter(Boolean)
      .slice(0, 50);
    if (new Set(uploadIds).size < 2) {
      return res.status(400).json({ success: false, error: 'Elegí al menos 2 videos distintos para unir.' });
    }
    const isVideoUpload = (u) => {
      const url = String(u?.url || '').trim();
      return u?.type === 'video' || /\/video\/upload\/|\.(mp4|mov|webm|m4v|mkv|avi)(\?|$)/i.test(url);
    };
    const selected = uploadIds
      .map(id => (client0.uploads || []).find(u => u && u.id === id && u.status !== 'trashed' && isVideoUpload(u)))
      .filter(Boolean);
    if (new Set(selected.map(u => u.id)).size < 2) {
      return res.status(400).json({ success: false, error: 'No se encontraron al menos 2 videos válidos del cliente para unir.' });
    }
    const joinMode = normalizeCloneJoinMode(req.body?.joinMode || 'directo');
    const title = String(req.body?.title || '').trim().slice(0, 120);

    const tmpDir = path.join(DATA_DIR, 'prejoin-tmp', `${client0.id}-${crypto.randomUUID()}`);
    fs.mkdirSync(tmpDir, { recursive: true });
    try {
      const MAX_PREJOIN_BYTES = 80 * 1024 * 1024;
      const uploadsRoot = path.resolve(CLIENT_UPLOADS_DIR);
      const clientDir = path.resolve(CLIENT_UPLOADS_DIR, client0.id);
      const clipFiles = [];
      for (let i = 0; i < selected.length; i++) {
        const u = selected[i];
        const origUrl = String(u.url || '').trim();
        let localFile = '';
        if (origUrl.startsWith('/uploads/')) {
          const resolved = path.resolve(CLIENT_UPLOADS_DIR, origUrl.slice('/uploads/'.length));
          if (resolved.startsWith(uploadsRoot + path.sep) && fs.existsSync(resolved)) localFile = resolved;
        }
        if (!localFile && u.filename) {
          const candidate = path.resolve(clientDir, path.basename(String(u.filename)));
          if (candidate.startsWith(clientDir + path.sep) && fs.existsSync(candidate)) localFile = candidate;
        }
        if (!localFile) {
          if (!/^https?:\/\//i.test(origUrl)) {
            return res.status(400).json({ success: false, error: `No se encontró el archivo local ni una URL descargable (${u.id}).` });
          }
          let parsedUrl;
          try { parsedUrl = new URL(origUrl); } catch { return res.status(400).json({ success: false, error: 'URL de video inválida.' }); }
          if (!MEDIA_PROXY_HOSTS.test(parsedUrl.hostname)) {
            return res.status(400).json({ success: false, error: `Host no permitido para descarga (${parsedUrl.hostname}).` });
          }
          const dl = await fetch(parsedUrl.toString(), { signal: AbortSignal.timeout(45_000) });
          if (!dl.ok) return res.status(400).json({ success: false, error: `No se pudo descargar el video (${dl.status}).` });
          const ctype = String(dl.headers.get('content-type') || '').toLowerCase();
          if (ctype && !ctype.startsWith('video/') && !ctype.startsWith('application/octet-stream')) {
            return res.status(400).json({ success: false, error: `El archivo remoto no es un video válido (${ctype}).` });
          }
          const cl = Number(dl.headers.get('content-length') || 0);
          if (cl > MAX_PREJOIN_BYTES) {
            return res.status(400).json({ success: false, error: 'Uno de los videos excede el límite máximo de 80 MB.' });
          }
          const buf = Buffer.from(await dl.arrayBuffer());
          if (buf.length > MAX_PREJOIN_BYTES) {
            return res.status(400).json({ success: false, error: 'Uno de los videos excede el límite máximo de 80 MB.' });
          }
          localFile = path.join(tmpDir, `source-${i}.mp4`);
          fs.writeFileSync(localFile, buf);
        }
        clipFiles.push(localFile);
      }

      const outFile = path.join(tmpDir, `prejoin-${Date.now().toString(36)}.mp4`);
      const joined = await joinCloneClipFiles({
        clipFiles,
        outFile,
        joinMode,
        workDir: path.join(tmpDir, 'work'),
        apiKey: geminiKey(),
        takeKeys: selected.map(u => takeKeyOf(u)),
        cachedFramings: selected.map(u => u.framing || null)
      });

      const buffer = fs.readFileSync(joined.outFile);
      const baseName = path.basename(joined.outFile);
      let cloudUrl = '';
      let provider = 'prejoin';
      try {
        const cld = await uploadBase64ToCloudinary(buffer.toString('base64'), baseName, 'video');
        if (cld?.url) { cloudUrl = cld.url; provider = 'cloudinary'; }
      } catch {}

      const fresh = readAgencyDB();
      const baseFresh = structuredClone(fresh);
      const fc = (fresh.clients || []).find(c => c.id === client0.id);
      if (!fc) return res.status(404).json({ success: false, error: 'Cliente no encontrado al guardar el video unido.' });
      const savedFile = saveRawClientUploadFile(fc.id, baseName, buffer);
      const finalUrl = cloudUrl || savedFile.url;
      const reg = registerAdminClientUpload({
        db: fresh,
        client: fc,
        finalUrl,
        filename: savedFile.filename,
        isVideo: true,
        notes: `Pre-unión${title ? ` «${title}»` : ''} (${joined.clipCount} clips · ${joinMode})`.slice(0, 480),
        processingMode: 'edit',
        targetFormat: 'reel',
        groupId: 'folder_edit',
        groupName: 'Editados',
        sizeBytes: savedFile.sizeBytes,
        provider,
        autoCreateReel: false
      });
      const up = (fc.uploads || []).find(u => u.id === reg.upload.id);
      if (up) {
        up.durationSec = joined.durationSec;
        up.prejoinCount = joined.clipCount;
        up.prejoinSourceIds = selected.map(u => u.id);
      }
      // Guarda el encuadre medido una sola vez por toma para todos sus clips hermanos.
      const freshPrejoinFraming = joined.framing?.measurementsByTake || {};
      if (Object.keys(freshPrejoinFraming).length) {
        for (const u of fc.uploads || []) {
          const tk = takeKeyOf(u);
          if (tk && freshPrejoinFraming[tk] && !u.framing) u.framing = freshPrejoinFraming[tk];
        }
      }
      saveAgencyDbChanges(baseFresh, fresh);
      res.json({
        success: true,
        upload: { id: reg.upload.id, url: finalUrl, durationSec: joined.durationSec },
        clipCount: joined.clipCount
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    } finally {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    }
  });

  /** Próximos horarios libres según el plan del cliente (lo usa «Listos para publicar» para programar solo). */
  app.get('/api/agency/admin/clients/:id/next-slots', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const kind = ['feed', 'reel', 'story'].includes(String(req.query.kind)) ? String(req.query.kind) : 'feed';
    const count = Math.min(Math.max(parseInt(req.query.count, 10) || 1, 1), 60);
    const opts = kind === 'reel' ? { hoursOverride: learnedHoursFor(client) } : {};
    res.json({ success: true, kind, slots: regimeNextSlots(client, kind, count, opts) });
  });

  /** Estrategia del cliente (dossier + balance A–G) para el panel de la Fábrica de Reels. */
  app.get('/api/agency/admin/clients/:id/strategy', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    res.json({ success: true, strategy: buildClientStrategySnapshot(client) });
  });

  /** Guarda un audio (voz de VoxStudio o música) ya subido a Cloudinary en la biblioteca del cliente. */
  app.post('/api/agency/admin/clients/:id/audio', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const b = req.body || {};
    const url = String(b.url || '').trim();
    if (!/^https:\/\//.test(url)) return res.status(400).json({ success: false, error: 'Falta la dirección del audio.' });
    const item = {
      id: `aud_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
      url,
      filename: String(b.filename || 'audio.wav').slice(0, 120),
      role: b.role === 'music' ? 'music' : 'voice',
      text: String(b.text || '').slice(0, 1200),
      voice: String(b.voice || '').slice(0, 40),
      durationSec: Number(b.durationSec) || null,
      bytes: Number(b.bytes) || null,
      createdAt: new Date().toISOString(),
      uploadedAt: new Date().toISOString()
    };
    client.audioLibrary = [item, ...(client.audioLibrary || [])].slice(0, 300);
    saveAgencyDB(db);
    res.json({ success: true, audio: item });
  });

  app.delete('/api/agency/admin/clients/:id/audio/:audioId', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    client.audioLibrary = (client.audioLibrary || []).filter(a => a.id !== req.params.audioId);
    client.deletedAudioIds = [...new Set([...(client.deletedAudioIds || []), req.params.audioId])].slice(-500);
    saveAgencyDB(db);
    res.json({ success: true });
  });

  app.post('/api/agency/admin/clients/:id/upload', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

      const { filename, base64Data, url, mediaUrl, type, notes, processingMode, targetFormat, groupId, groupName, photoEnhancement, autoCreateReel, provider, driveFileId, purpose } = req.body || {};
      let finalUrl = String(mediaUrl || url || '').trim();
      const isVideo = type === 'video' || /\.(mp4|mov|webm|mkv|m4v|avi)(\?.*)?$/i.test(filename || finalUrl || '');
      if (!finalUrl && base64Data) {
        const cloud = await uploadBase64ToCloudinary(base64Data, filename || (isVideo ? 'video.mp4' : 'asset.jpg')).catch(() => null);
        if (cloud?.url) {
          finalUrl = cloud.url;
        } else {
          const saved = saveClientUploadFile(client.id, filename || (isVideo ? 'video.mp4' : 'asset.jpg'), base64Data);
          finalUrl = saved.url;
        }
      }
      if (!finalUrl) return res.status(400).json({ success: false, error: 'Archivo requerido.' });

      const isDriveUrl = /drive\.google\.com/i.test(finalUrl);
      const extractedDriveId = driveFileId || (isDriveUrl ? (finalUrl.match(/\/d\/([a-zA-Z0-9_-]+)/)?.[1] || finalUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/)?.[1] || '') : '');
      const resolvedProvider = provider || (isDriveUrl ? 'google-drive' : null);

      const result = registerAdminClientUpload({
        db,
        client,
        finalUrl,
        filename,
        isVideo,
        notes,
        processingMode,
        targetFormat,
        purpose: purpose === 'ads' ? 'ads' : '',
        groupId,
        groupName,
        provider: resolvedProvider,
        driveFileId: extractedDriveId || null,
        photoEnhancement,
        autoCreateReel: autoCreateReel !== false
      });
      res.json({ success: true, ...result });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/clients/:id/recommendations', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const { title, message, severity = 'warning', category = 'mejora' } = req.body || {};
    const cleanMsg = String(message || '').trim();
    if (cleanMsg.length < 4) return res.status(400).json({ success: false, error: 'Escribí el mensaje de recomendación para el cliente.' });
    client.recommendations = Array.isArray(client.recommendations) ? client.recommendations : [];
    const rec = {
      id: `rec_${Date.now().toString(36)}`,
      title: String(title || 'Recomendación del equipo').trim().slice(0, 120),
      message: cleanMsg.slice(0, 1200),
      severity: ['critical', 'warning', 'info'].includes(severity) ? severity : 'warning',
      category: String(category || 'mejora').trim().slice(0, 40),
      authorName: 'Dirección · Karen Studio',
      createdAt: new Date().toISOString(),
      readAt: null
    };
    client.recommendations.unshift(rec);
    saveAgencyDB(db);
    res.json({ success: true, recommendation: rec, recommendations: client.recommendations });
  });

  app.delete('/api/agency/admin/clients/:id/recommendations/:recId', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    client.recommendations = (client.recommendations || []).filter(r => r.id !== req.params.recId);
    saveAgencyDB(db);
    res.json({ success: true, recommendations: client.recommendations });
  });
}
