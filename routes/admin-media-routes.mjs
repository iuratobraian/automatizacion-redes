// Admin: subida directa, proxy de media, álbum de Google Fotos, estado del personaje e inventario del avatar
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import express from 'express';
import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import { Readable } from 'stream';
import { disabledLookIds } from '../avatar-looks.mjs';
import { requestMirrorSoon, localFileFor } from '../cloud-media-mirror.mjs';
import { findCloserByPhrase } from '../avatar-scenes.mjs';
import { readAgencyDB, saveRawClientUploadFile, CLIENT_UPLOADS_DIR, saveAgencyDbChanges } from '../agency-manager.mjs';
import { isGooglePhotosVideoUrl, readGooglePhotosAlbum } from '../karen-agency-vercel/api/_shared/google-photos-media.mjs';
import { normalizeAvatarNiche, isConnectorAvatarPhrase, isUniversalAvatarHook } from '../avatar-hooks.mjs';
import { avatarPhraseFunction, avatarKitCoverage, planAvatarSlots } from '../avatar-phrase-kit.mjs';
import { computeAvatarInventory } from '../avatar-balance.mjs';

export function mountAdminMediaRoutes(app, deps) {
  const {
    registerAdminClientUpload, __dirname, execFileAsync, activeBrowsers
  } = deps;

  app.post('/api/agency/admin/clients/:id/upload-raw', express.raw({ type: () => true, limit: '500mb' }), async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

      const buffer = Buffer.isBuffer(req.body) ? req.body : (typeof req.body === 'string' ? Buffer.from(req.body) : Buffer.alloc(0));
      if (!buffer.length) {
        return res.status(400).json({ success: false, error: 'Archivo vacío.' });
      }

      const rawName = decodeURIComponent(String(req.headers['x-filename'] || req.query.filename || `video_${Date.now()}.mp4`));
      const notes = decodeURIComponent(String(req.headers['x-notes'] || '')).slice(0, 500);
      const targetFormat = String(req.headers['x-target-format'] || '');
      const processingMode = req.headers['x-processing-mode'] === 'as_is' ? 'as_is' : 'edit';
      const groupId = req.headers['x-group-id'] ? String(req.headers['x-group-id']).slice(0, 64) : null;
      const groupName = req.headers['x-group-name'] ? decodeURIComponent(String(req.headers['x-group-name'])).slice(0, 80) : null;
      const autoCreateReel = req.headers['x-auto-create-reel'] !== '0';
      const isVideo = /\.(mp4|mov|webm|m4v|avi|mkv)$/i.test(rawName) || String(req.headers['x-media-type'] || '').includes('video');

      const saved = saveRawClientUploadFile(client.id, rawName, buffer);
      const result = registerAdminClientUpload({
        db,
        client,
        finalUrl: saved.url,
        filename: saved.filename,
        isVideo,
        notes,
        processingMode,
        targetFormat,
        groupId,
        groupName,
        autoCreateReel,
        sizeBytes: saved.sizeBytes,
        provider: 'local-lossless'
      });
      // Que la copia liviana suba ya: si no, el panel en la nube no puede mostrar el video en Programados
      requestMirrorSoon();
      res.json({ success: true, ...result });
    } catch (err) {
      console.error('[AGENCY] Error en admin upload-raw:', err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ── Material del cliente para la Fábrica (fotos, videos y biblioteca de audio) ──
  function clientMediaPayload(client) {
    const clientNiche = normalizeAvatarNiche(client.avatarConfig?.niche || client.niche || '');
    const disabledLooks = disabledLookIds(client);
    const uploads = (client.uploads || []).filter(u => u && u.url && u.targetFormat !== 'logo_business').map(u => {
      const phraseText = String(u.avatarPhrase || u.clonePhrase || '').trim();
      const avatarFn = phraseText ? avatarPhraseFunction(phraseText, clientNiche) : '';
      const isCloneOnly = (u.category === 'mi_clon' || u.groupId === 'folder_mi_clon' || (u.isCloneVideo && !u.avatarTalkClip));
      const isAvatarSide = (u.category === 'avatar' || u.groupId === 'folder_avatar' || u.isAvatarHook || u.avatarTalkClip);
      const look = isCloneOnly ? 'clon' : (isAvatarSide ? 'avatar' : '');
      const isSilent = u.avatarRole === 'silent';
      const isUnsplit = !isSilent && (u.avatarRole === 'unsplit' || Boolean(u.avatarUnsplit));
      const singlePhrase = (isSilent || isUnsplit) ? false : Boolean(phraseText && !phraseText.includes(' | ') && u.cloneType !== 'complete');
      const isCloser = !isSilent && !isUnsplit && Boolean(u.avatarCloser || u.avatarRole === 'closer' || (!isCloneOnly && phraseText && findCloserByPhrase(phraseText)) || /^cierra_/.test(avatarFn));
      const isConnector = !isSilent && !isUnsplit && !isCloser && Boolean(u.avatarRole === 'connector' || (!isCloneOnly && phraseText && isConnectorAvatarPhrase(phraseText)) || /^giro_/.test(avatarFn));
      const avatarCloser = isCloser;
      const avatarRole = u.avatarRole || (isCloser ? 'closer' : isConnector ? 'connector' : (u.isAvatarHook && !isCloneOnly && !isUnsplit ? 'hook' : ''));
      const spokenRole = isSilent ? 'silencio'
        : isUnsplit ? ''
        : u.cloneType === 'complete' ? 'charla'
        : u.cloneUnit === 'palabra' ? 'palabra'
        : isCloser ? 'cierre'
        : isConnector ? 'giro'
        : (/^abre_/.test(avatarFn) || u.isAvatarHook) ? 'apertura'
        : '';
      return {
        id: u.id, kind: (u.type === 'video' || isGooglePhotosVideoUrl(u.url) || /\/video\/upload\/|\.(mp4|mov|webm|m4v|mkv|avi)(\?|$)/i.test(u.url || '')) ? 'video' : 'image', url: u.url, filename: u.filename || '', uploadedAt: u.uploadedAt || '',
        status: u.status || '', notes: u.notes || '', provider: u.provider || '', aiGenerated: Boolean(u.aiGenerated), photoEnhancement: u.photoEnhancement || null,
        category: u.category || '', groupId: u.groupId || '', groupName: u.groupName || '',
        isAvatarHook: Boolean(u.isAvatarHook), avatarHook: u.avatarHook || '',
        avatarPhrase: u.avatarPhrase || '', avatarPhraseIndex: Number.isInteger(u.avatarPhraseIndex) ? u.avatarPhraseIndex : null,
        avatarPhraseCount: u.avatarPhraseCount || null, avatarSourceId: u.avatarSourceId || '',
        avatarUniversal: Boolean(u.avatarUniversal) || (u.avatarPhrase ? isUniversalAvatarHook(u.avatarPhrase) : false),
        // Función de la frase en el relato (kit del nicho): la Fábrica arma el guion alrededor de las frases grabadas
        avatarFn,
        avatarRole, avatarCloser, avatarUnsplit: isUnsplit,
        isCloneVideo: Boolean(u.isCloneVideo), cloneType: u.cloneType || '', clonePhrase: u.clonePhrase || '',
        clonePhraseIndex: Number.isInteger(u.clonePhraseIndex) ? u.clonePhraseIndex : null, cloneTalkId: u.cloneTalkId || '',
        cloneTalkTitle: u.cloneTalkTitle || '', durationSec: Number(u.durationSec) || null,
        avatarTalkClip: Boolean(u.avatarTalkClip), avatarTalkVideo: Boolean(u.avatarTalkVideo), cloneUnit: u.cloneUnit || '', cloneLegacy: Boolean(u.cloneLegacy),
        avatarLookId: u.avatarLookId || '',
        avatarLocation: u.avatarLocation || '',
        avatarMood: u.avatarMood || '',
        lookDisabled: Boolean(u.avatarLookId && disabledLooks.has(u.avatarLookId)),
        // Contrato unificado de clip hablado para Fábrica (Avatar + MI clon)
        phraseText, look, singlePhrase, spokenRole,
        // Para que el director de la Fábrica no repita material ya usado
        usageCount: Number(u.usageCount) || 0, reusable: Boolean(u.reusable || isSilent), maxUses: Number(u.maxUses) || null,
        sharedWardrobe: Boolean(u.sharedWardrobe || isSilent)
      };
    });
    const audio = (client.audioLibrary || []).map(a => ({ ...a, kind: 'audio' }));
    return [...audio, ...uploads].sort((a, b) => String(b.uploadedAt || b.createdAt || '').localeCompare(String(a.uploadedAt || a.createdAt || '')));
  }

  const MEDIA_PROXY_HOSTS = /(^|\.)(googleusercontent\.com|drive\.google\.com|cloudinary\.com|cdninstagram\.com|fbcdn\.net|unsplash\.com|pixabay\.com)$/i;

  // Si Cloudinary deja de entregar (cuenta bloqueada: 401), el panel muestra la copia que quedó en este disco.
  // El link de Cloudinary no trae el nombre del archivo: se busca por su id (el último tramo, sin extensión).
  let localCopyIndex = { at: 0, map: new Map() };
  const cloudIdOf = (url) => String(url || '').match(/^https:\/\/res\.cloudinary\.com\/[^?#]*\/([^/?#]+?)(?:\.[a-z0-9]+)?(?:[?#].*)?$/i)?.[1] || '';
  function localCopyForCloudUrl(url) {
    if (!/\/image\/upload\//i.test(url)) return null; // miniaturas de video: no hay foto local que sirva
    if (Date.now() - localCopyIndex.at > 120_000) {
      const map = new Map();
      const db = readAgencyDB();
      const uploadsRoot = path.resolve(CLIENT_UPLOADS_DIR);
      for (const c of db.clients || []) {
        for (const u of c.uploads || []) {
          if (u?.type === 'video' || !u?.filename) continue;
          const file = path.resolve(uploadsRoot, String(c.id), path.basename(String(u.filename)));
          if (!file.startsWith(uploadsRoot + path.sep)) continue;
          for (const ref of [u.url, u.thumbnailUrl]) { const id = cloudIdOf(ref); if (id) map.set(id, file); }
        }
      }
      for (const [key, v] of Object.entries(db.mediaMirror || {})) {
        const id = cloudIdOf(v?.url);
        if (!id || !/\.(jpe?g|png|webp|gif)$/i.test(key)) continue;
        const file = localFileFor(key);
        if (file) map.set(id, file);
      }
      localCopyIndex = { at: Date.now(), map };
    }
    const file = localCopyIndex.map.get(cloudIdOf(url));
    return file && fs.existsSync(file) ? file : null;
  }

  // Álbum de Google Fotos para la Fábrica: solo lista las fotos (no las guarda en el material del cliente)
  app.get('/api/agency/admin/google-photos/album', async (req, res) => {
    try {
      const out = await readGooglePhotosAlbum(req.query.url);
      res.json({ success: true, ...out });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.get('/api/agency/admin/media-proxy', async (req, res) => {
    try {
      const rawUrl = String(req.query.url || '').trim();
      if (rawUrl.startsWith('/uploads/') || rawUrl.startsWith('/media/')) {
        const base = rawUrl.startsWith('/uploads/')
          ? path.resolve(CLIENT_UPLOADS_DIR, rawUrl.slice('/uploads/'.length))
          : path.resolve(__dirname, 'media', rawUrl.slice('/media/'.length));
        const root = rawUrl.startsWith('/uploads/') ? path.resolve(CLIENT_UPLOADS_DIR) : path.resolve(__dirname, 'media');
        if (!base.startsWith(root + path.sep) || !fs.existsSync(base)) {
          return res.status(404).json({ success: false, error: 'Archivo local no encontrado' });
        }
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cache-Control', 'private, max-age=300');
        return res.sendFile(base);
      }
      let parsed;
      try { parsed = new URL(rawUrl); } catch { return res.status(400).json({ success: false, error: 'URL inválida' }); }
      if (parsed.protocol !== 'https:' || !MEDIA_PROXY_HOSTS.test(parsed.hostname)) {
        return res.status(403).json({ success: false, error: 'Dominio no permitido en el proxy de medios' });
      }
      const ac = new AbortController();
      const timeoutMs = 120_000;
      const timer = setTimeout(() => ac.abort(new Error('Tiempo de espera agotado descargando el archivo')), timeoutMs);
      req.on('close', () => { if (!res.writableEnded) ac.abort(); });
      let upstream;
      try {
        upstream = await fetch(parsed.toString(), {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KarenStudioProxy/1.0)' },
          signal: ac.signal
        });
      } catch (fetchErr) {
        clearTimeout(timer);
        throw fetchErr;
      }
      if (!upstream.ok) {
        clearTimeout(timer);
        const local = /(^|\.)cloudinary\.com$/i.test(parsed.hostname) ? localCopyForCloudUrl(parsed.toString()) : null;
        if (local) {
          res.setHeader('Cache-Control', 'private, max-age=300');
          return res.sendFile(local);
        }
        return res.status(upstream.status).json({ success: false, error: `Error trayendo archivo (${upstream.status})` });
      }
      const contentType = String(upstream.headers.get('content-type') || 'application/octet-stream');
      if (!/^(image|video)\//i.test(contentType)) {
        clearTimeout(timer);
        return res.status(415).json({ success: false, error: 'Tipo de contenido no permitido' });
      }
      // En local permitimos videos grandes (hasta 500 MB) e imágenes hasta 25 MB usando streaming
      // para no cargar todo el archivo en RAM.
      const isVideo = /^video\//i.test(contentType);
      const maxBytes = isVideo ? 500 * 1024 * 1024 : 25 * 1024 * 1024;
      const maxMb = isVideo ? 500 : 25;
      const declaredLen = Number(upstream.headers.get('content-length') || 0);
      if (declaredLen > maxBytes) {
        clearTimeout(timer);
        ac.abort();
        return res.status(413).json({ success: false, error: `El archivo supera el máximo local de ${maxMb} MB` });
      }
      const wantsCompat = req.query.compat === '1' || /quicktime/i.test(contentType);
      if (isVideo && wantsCompat) {
        const cacheDir = path.join(__dirname, '.agent', 'tmp-media', 'gp-proxy-cache');
        fs.mkdirSync(cacheDir, { recursive: true });
        const key = crypto.createHash('sha1').update(parsed.toString()).digest('hex');
        const cachedMp4 = path.join(cacheDir, `${key}.mp4`);
        if (fs.existsSync(cachedMp4) && fs.statSync(cachedMp4).size > 0) {
          clearTimeout(timer);
          ac.abort();
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.setHeader('Content-Type', 'video/mp4');
          res.setHeader('Cache-Control', 'private, max-age=3600');
          return res.sendFile(cachedMp4);
        }
        if (!upstream.body) {
          clearTimeout(timer);
          return res.status(502).json({ success: false, error: 'Respuesta vacía del servidor de medios' });
        }
        const rawPath = path.join(cacheDir, `${key}.raw.${Date.now()}.tmp`);
        const outPath = path.join(cacheDir, `${key}.out.${Date.now()}.mp4`);
        const ws = fs.createWriteStream(rawPath);
        const nodeStream = Readable.fromWeb(upstream.body);
        let received = 0;
        try {
          await new Promise((resolve, reject) => {
            nodeStream.on('data', chunk => {
              received += chunk.length;
              if (received > maxBytes) {
                ac.abort();
                const e = new Error(`El archivo supera el máximo local de ${maxMb} MB`);
                nodeStream.destroy(e);
                ws.destroy(e);
              }
            });
            nodeStream.on('error', reject);
            ws.on('error', reject);
            ws.on('finish', resolve);
            nodeStream.pipe(ws);
          });
          clearTimeout(timer);
          // Revisar códec real: iPhone/Google Fotos suelen devolver MOV/HEVC 10-bit que Chrome Linux
          // muestra en negro. Si no es H.264 yuv420p en MP4, lo convertimos con ffmpeg.
          let isBrowserSafe = false;
          try {
            const { stdout } = await execFileAsync('ffprobe', [
              '-v', 'error', '-select_streams', 'v:0',
              '-show_entries', 'stream=codec_name,pix_fmt',
              '-of', 'json', rawPath
            ], { timeout: 15_000 });
            const st = JSON.parse(stdout || '{}').streams?.[0];
            isBrowserSafe = st?.codec_name === 'h264' && st?.pix_fmt === 'yuv420p' && !/quicktime/i.test(contentType);
          } catch {}
          if (isBrowserSafe) {
            fs.renameSync(rawPath, cachedMp4);
          } else {
            const staticFfmpeg = path.join(__dirname, 'fabrica de reels', 'node_modules', 'ffmpeg-static', 'ffmpeg');
            const ffmpegBin = fs.existsSync(staticFfmpeg) ? staticFfmpeg : 'ffmpeg';
            await execFileAsync(ffmpegBin, [
              '-y', '-i', rawPath,
              '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22',
              '-pix_fmt', 'yuv420p',
              '-vf', "scale='min(1080,iw)':-2",
              '-c:a', 'aac', '-b:a', '128k',
              '-movflags', '+faststart',
              outPath
            ], { timeout: 180_000 });
            fs.renameSync(outPath, cachedMp4);
            try { fs.unlinkSync(rawPath); } catch {}
          }
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.setHeader('Content-Type', 'video/mp4');
          res.setHeader('Cache-Control', 'private, max-age=3600');
          return res.sendFile(cachedMp4);
        } catch (err) {
          clearTimeout(timer);
          try { if (fs.existsSync(rawPath)) fs.unlinkSync(rawPath); } catch {}
          try { if (fs.existsSync(outPath)) fs.unlinkSync(outPath); } catch {}
          const isTooBig = /máximo local/i.test(String(err?.message || ''));
          return res.status(isTooBig ? 413 : 502).json({ success: false, error: err?.message || 'Error procesando video' });
        }
      }
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Content-Type', contentType);
      if (declaredLen > 0) res.setHeader('Content-Length', String(declaredLen));
      res.setHeader('Cache-Control', 'private, max-age=300');
      if (!upstream.body) {
        clearTimeout(timer);
        return res.status(502).json({ success: false, error: 'Respuesta vacía del servidor de medios' });
      }
      const nodeStream = Readable.fromWeb(upstream.body);
      let received = 0;
      nodeStream.on('data', chunk => {
        received += chunk.length;
        if (received > maxBytes) {
          clearTimeout(timer);
          ac.abort();
          nodeStream.destroy(new Error(`El archivo supera el máximo local de ${maxMb} MB`));
        }
      });
      nodeStream.on('error', err => {
        clearTimeout(timer);
        if (!res.headersSent) {
          const isTooBig = /máximo local/i.test(String(err?.message || ''));
          res.status(isTooBig ? 413 : 502).json({ success: false, error: err?.message || 'Error en proxy de medios' });
        } else {
          res.destroy(err);
        }
      });
      nodeStream.on('end', () => clearTimeout(timer));
      res.on('close', () => clearTimeout(timer));
      return nodeStream.pipe(res);
    } catch (err) {
      return res.status(502).json({ success: false, error: err?.message || 'Error en proxy de medios' });
    }
  });

  app.get('/api/agency/admin/clients/:id/media', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    res.json({ success: true, client: { id: client.id, businessName: client.businessName, igHandle: client.igHandle || '', niche: client.niche || '' }, items: clientMediaPayload(client) });
  });

  // Estado integral de Personaje (Avatar + MI clon + Kit + Charlas) para la Fábrica
  app.get('/api/agency/admin/clients/:id/character/status', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const niche = normalizeAvatarNiche(client.avatarConfig?.niche || client.niche || '');
    const items = clientMediaPayload(client).filter(it => it.kind === 'video' && it.status !== 'trashed');
    const avatarClips = items.filter(it => it.look === 'avatar' && it.cloneType !== 'complete').length;
    const clonePhraseClips = items.filter(it => it.look === 'clon' && it.cloneType !== 'complete' && it.cloneUnit !== 'palabra').length;
    const cloneWordClips = items.filter(it => it.look === 'clon' && it.cloneUnit === 'palabra').length;
    const talks = Array.isArray(client.cloneTalks) ? client.cloneTalks : [];
    const talksReady = talks.filter(t => {
      if (!t) return false;
      const validUpload = t.uploadId && (client.uploads || []).some(u => u && u.id === t.uploadId && u.status !== 'trashed');
      return Boolean(validUpload || t.videoUrl || (t.video && t.video.url));
    }).length;
    const recordedAvatarPhrases = items
      .filter(it => it.singlePhrase && it.look === 'avatar' && it.phraseText)
      .map(it => it.phraseText);
    const kit = avatarKitCoverage(niche, recordedAvatarPhrases);
    const plan = planAvatarSlots(niche, recordedAvatarPhrases);
    const silentClip = items.find(it => it.avatarRole === 'silent' || it.spokenRole === 'silencio') || null;
    res.json({
      success: true,
      ready: {
        hasPhoto: Boolean(client.avatarConfig?.photoUrl || client.profilePicUrl),
        hasIgHandle: Boolean(String(client.igHandle || '').replace(/^@/, '').trim()),
        browserBusy: activeBrowsers.has(client.id),
        niche,
        hasSilentClip: Boolean(silentClip)
      },
      silentClip: silentClip ? { id: silentClip.id, url: silentClip.url, durationSec: silentClip.durationSec || 10 } : null,
      kit,
      plan,
      inventory: computeAvatarInventory(client),
      counts: {
        avatarClips,
        clonePhraseClips,
        cloneWordClips,
        talksReady,
        talksTotal: talks.length
      }
    });
  });

  // Controlador de inventario y balanceo (ganchos, conectores y cierres) global y por look
  app.get('/api/agency/admin/clients/:id/avatar/inventory', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const lookId = String(req.query?.lookId || '').trim();
    res.json({ success: true, ...computeAvatarInventory(client, { lookId }) });
  });

  // Incrementar uso real de uploads en el servidor (una sola verdad entre PCs y la Fábrica)
  app.post('/api/agency/admin/clients/:id/media/usage', (req, res) => {
    const db = readAgencyDB();
    const baseDb = structuredClone(db);
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const ids = new Set((Array.isArray(req.body?.uploadIds) ? req.body.uploadIds : []).map(x => String(x || '').trim()).filter(Boolean));
    const urls = new Set((Array.isArray(req.body?.urls) ? req.body.urls : []).map(x => String(x || '').trim()).filter(Boolean));
    if (!ids.size && !urls.size) return res.json({ success: true, updated: 0 });
    const now = new Date().toISOString();
    let updated = 0;
    for (const u of (client.uploads || [])) {
      if (!u) continue;
      if ((u.id && ids.has(String(u.id))) || (u.url && urls.has(String(u.url)))) {
        u.usageCount = (Number(u.usageCount) || 0) + 1;
        u.lastUsedAt = now;
        updated++;
      }
    }
    if (updated > 0) saveAgencyDbChanges(baseDb, db);
    res.json({ success: true, updated });
  });
  return { MEDIA_PROXY_HOSTS, clientMediaPayload };
}
