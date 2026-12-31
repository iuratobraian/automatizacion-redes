// Subidas del cliente: archivos, grupos y subida directa
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import express from 'express';
import {
  readAgencyDB, uploadBase64ToCloudinary, saveClientUploadFile, generateCopyAndCtaWithAI, addAdminNotification,
  saveAgencyDB, sanitizeClientForPublic, saveRawClientUploadFile
} from '../agency-manager.mjs';
import { nextSlots as regimeNextSlots } from '../publishing-regimes.mjs';
import { normalizeContentPurpose } from '../karen-agency-vercel/api/_shared/business-info.mjs';

export function mountClientUploadRoutes(app, deps) {
  const {
    getClientTokenFromReq, contentQueueSettings, learnedHoursFor, isSeparateWorkMaterial, approvalStatus,
    enqueueOrAutoReel
  } = deps;

  app.post('/api/agency/client/upload', async (req, res) => {
    try {
      const token = getClientTokenFromReq(req);
      const db = readAgencyDB();
      const client = db.clients.find(c => c.token === token);
      if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

      const { filename, base64Data, url, type, notes, processingMode, targetFormat, groupId, groupName, isUrgent, requestedPublishDate, purpose, contentPurpose } = req.body || {};
      // Interruptor general "Crear reels solos con videos nuevos" (Cola de creación automática)
      const autoCreateReel = req.body?.autoCreateReel !== false && contentQueueSettings(db).enabled;
      let finalUrl = url || '';
      let finalName = filename || 'material_cliente.jpg';
      let provider = 'external';

      if (base64Data) {
        // Prioridad: subir a Cloudinary CDN (https://res.cloudinary.com/)
        const cloud = await uploadBase64ToCloudinary(base64Data, finalName);
        if (cloud?.url) {
          finalUrl = cloud.url;
          provider = 'cloudinary';
        } else {
          const saved = saveClientUploadFile(client.id, finalName, base64Data);
          finalUrl = saved.url;
          finalName = saved.filename;
          provider = 'local';
        }
      }

      if (!finalUrl) {
        return res.status(400).json({ success: false, error: 'Se requiere archivo o URL.' });
      }

      const mode = processingMode === 'as_is' ? 'as_is' : 'edit';
      const validFormat = ['feed', 'story', 'reel', 'logo_business'].includes(targetFormat) ? targetFormat : 'feed';
      const cleanReqDate = requestedPublishDate ? String(requestedPublishDate).slice(0, 40) : null;

      // Calcular próxima fecha respetando frecuencia diaria (1/día) y cupo mensual del cliente
      const computeSmartSlot = () => {
        if (isUrgent && cleanReqDate) return cleanReqDate;
        // Reparto según lo contratado (posts/reels por mes, historias por día) en los mejores días y horarios
        const kindForSlot = validFormat === 'story' ? 'story' : (validFormat === 'reel' ? 'reel' : 'feed');
        const planned = regimeNextSlots(client, kindForSlot, 1, { startTomorrow: true, ...(kindForSlot === 'reel' ? { hoursOverride: learnedHoursFor(client) } : {}) })[0];
        if (planned) return planned;
        const postsPerDay = Math.max(1, Number(client.plan?.postsPerDay || 1));
        const objPosts = (client.objectives || []).find(o => o.unit === 'posts')?.target;
        const postsPerMonth = Math.max(1, Number(client.plan?.postsPerMonth || objPosts || 12));
        const spacingDays = Math.max(1, Math.floor(30 / postsPerMonth));
        const existingDates = new Map();
        const nowMs = Date.now();
        let monthlyCount = 0;
        for (const p of client.posts || []) {
          const dt = p.scheduledAt || p.publishedAt;
          if (!dt) continue;
          const t = new Date(dt).getTime();
          if (Number.isFinite(t) && Math.abs(t - nowMs) <= 31 * 86400_000) monthlyCount++;
          const dayKey = new Date(dt).toISOString().slice(0, 10);
          existingDates.set(dayKey, (existingDates.get(dayKey) || 0) + 1);
        }
        const startOffset = monthlyCount >= postsPerMonth ? 31 : 1;
        for (let d = startOffset; d <= startOffset + 60; d += (d === startOffset ? 1 : spacingDays)) {
          const cand = new Date(nowMs + d * 86400_000);
          const dayKey = cand.toISOString().slice(0, 10);
          if ((existingDates.get(dayKey) || 0) < postsPerDay) {
            cand.setHours(18, 30, 0, 0);
            return cand.toISOString();
          }
        }
        return new Date(nowMs + 86400_000).toISOString();
      };

      const uploadItem = {
        id: `up_${Date.now().toString(36)}`,
        filename: finalName,
        url: finalUrl,
        provider,
        type: type || (finalName.match(/\.(mp4|mov|webm)$/i) ? 'video' : 'image'),
        targetFormat: validFormat,
        // Material publicitario (solo si el cliente tiene activados los reels publicitarios)
        ...(purpose === 'ads' && client.adReels?.enabled === true ? { purpose: 'ads' } : {}),
        ...(purpose !== 'ads' ? { contentPurpose: normalizeContentPurpose(contentPurpose) } : {}),
        processingMode: mode,
        groupId: groupId ? String(groupId).slice(0, 64) : null,
        groupName: groupName ? String(groupName).slice(0, 80) : null,
        isUrgent: Boolean(isUrgent),
        requestedPublishDate: cleanReqDate,
        notes: String(notes || '').slice(0, 500),
        autoCreateReel: type === 'video' ? autoCreateReel : undefined,
        status: 'pending',
        uploadedAt: new Date().toISOString()
      };

      client.uploads.unshift(uploadItem);

      // Cada imagen/video subido (excepto logo_business) crea automáticamente 1 publicación en Lista de Espera de Aprobación
      let autoDraftPost = null;
      if (validFormat !== 'logo_business' && !isSeparateWorkMaterial(uploadItem) && (uploadItem.type !== 'video' || autoCreateReel)) {
        const aiCopy = await generateCopyAndCtaWithAI({
          client,
          topic: notes || finalName.replace(/\.[^.]+$/, ''),
          format: validFormat,
          brief: notes || '',
          imageUrl: finalUrl
        }).catch(() => null);

        if (groupId) {
          const existingGroupPost = (client.posts || []).find(p => p.groupId === groupId && p.status === 'pending_approval');
          if (existingGroupPost) {
            existingGroupPost.mediaUrls = Array.isArray(existingGroupPost.mediaUrls) ? existingGroupPost.mediaUrls : [existingGroupPost.mediaUrl].filter(Boolean);
            existingGroupPost.mediaUrls.push(finalUrl);
            autoDraftPost = existingGroupPost;
          }
        }
        if (!autoDraftPost) {
          autoDraftPost = {
            id: `post_${Date.now().toString(36)}`,
            type: validFormat,
            title: '',
            caption: aiCopy?.caption || `${notes || ''}`,
            cta: aiCopy?.cta || '',
            mediaUrl: finalUrl,
            mediaUrls: [finalUrl],
            sourceUploadId: uploadItem.id,
            groupId: uploadItem.groupId,
            groupName: uploadItem.groupName,
            isUrgent: Boolean(isUrgent),
            requestedPublishDate: cleanReqDate,
            scheduledAt: computeSmartSlot(),
            autoPublish: true,
            status: approvalStatus(client),
            createdByAgent: 'Aurora OS + Karen AI',
            likes: 0,
            comments: 0
          };
          client.posts = Array.isArray(client.posts) ? client.posts : [];
          client.posts.unshift(autoDraftPost);
        }
      }

      const modeLabel = mode === 'edit' ? 'Para Editar' : 'Listo p/ Aprobar';
      const urgentTag = isUrgent ? ' ⚡ URGENTE' : '';
      addAdminNotification(db, {
        clientId: client.id,
        clientName: client.businessName,
        type: 'new_upload',
        message: `${client.businessName} (@${client.igHandle}) subió "${finalName}" (${modeLabel}${urgentTag}).`
      });

      saveAgencyDB(db);
      const autoReelTriggered = uploadItem.type === 'video' && validFormat !== 'logo_business' && autoCreateReel;
      if (autoReelTriggered && autoDraftPost) {
        setImmediate(() => {
          enqueueOrAutoReel({
            clientId: client.id,
            uploadId: uploadItem.id,
            postId: autoDraftPost.id
          }).catch(() => {});
        });
      }
      res.json({ success: true, upload: uploadItem, autoDraftPost, autoReelTriggered });
    } catch (err) {
      console.error('[AGENCY] Error en upload cliente:', err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/client/uploads/group', async (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const { uploadIds, groupName, isUrgent, requestedPublishDate, notes } = req.body || {};
    const ids = Array.isArray(uploadIds) ? uploadIds.filter(Boolean) : [];
    if (ids.length > 20) return res.status(400).json({ success: false, error: 'Instagram permite como máximo 20 fotos por carrusel.' });
    if (ids.length < 2) return res.status(400).json({ success: false, error: 'Seleccioná al menos 2 imágenes para agrupar.' });

    const matched = (client.uploads || []).filter(u => ids.includes(u.id));
    if (matched.length < 2) return res.status(404).json({ success: false, error: 'Archivos no encontrados.' });

    const gid = `grp_${Date.now().toString(36)}`;
    const cleanName = String(groupName || `Carrusel ${matched.length} fotos`).slice(0, 80);
    const cleanDate = requestedPublishDate ? String(requestedPublishDate).slice(0, 40) : null;
    for (const u of matched) {
      u.groupId = gid;
      u.groupName = cleanName;
      if (isUrgent !== undefined) u.isUrgent = Boolean(isUrgent);
      if (cleanDate) u.requestedPublishDate = cleanDate;
    }

    const aiCopy = await generateCopyAndCtaWithAI({
      client,
      topic: notes || cleanName,
      format: 'feed',
      brief: notes || '',
      imageUrl: matched[0].url
    }).catch(() => null);

    const post = {
      id: `post_${Date.now().toString(36)}`,
      type: 'feed',
      title: (aiCopy?.title || cleanName).slice(0, 80),
      caption: aiCopy?.caption || notes || cleanName,
      cta: aiCopy?.cta || '',
      mediaUrl: matched[0].url,
      mediaUrls: matched.map(u => u.url),
      groupId: gid,
      groupName: cleanName,
      isUrgent: Boolean(isUrgent),
      requestedPublishDate: cleanDate,
      scheduledAt: cleanDate || regimeNextSlots(client, 'feed', 1, { startTomorrow: true })[0] || new Date(Date.now() + 86_400_000).toISOString(),
      autoPublish: true,
      status: approvalStatus(client),
      createdByAgent: 'Aurora OS + Karen AI',
      likes: 0,
      comments: 0
    };
    client.posts = Array.isArray(client.posts) ? client.posts : [];
    client.posts.unshift(post);

    addAdminNotification(db, {
      clientId: client.id,
      clientName: client.businessName,
      type: 'new_upload',
      message: `${client.businessName} agrupó ${matched.length} imágenes en "${cleanName}"${isUrgent ? ' ⚡ URGENTE' : ''}.`
    });
    saveAgencyDB(db);
    res.json({ success: true, groupId: gid, post, client: sanitizeClientForPublic(client) });
  });

  // ── 2B. SERVIDOR DE VIDEOS / MEDIA SIN PÉRDIDA DE CALIDAD ──────────────
  app.post('/api/agency/media/upload-raw', express.raw({ type: () => true, limit: '500mb' }), async (req, res) => {
    try {
      const token = getClientTokenFromReq(req);
      const db = readAgencyDB();
      const client = db.clients.find(c => c.token === token);
      if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

      const rawName = decodeURIComponent(String(req.headers['x-filename'] || req.query.filename || `video_${Date.now()}.mp4`));
      const mode = req.headers['x-processing-mode'] === 'as_is' ? 'as_is' : 'edit';
      const notes = decodeURIComponent(String(req.headers['x-notes'] || '')).slice(0, 500);
      const targetFormatRaw = String(req.headers['x-target-format'] || 'feed');
      const validFormat = ['feed', 'story', 'reel', 'logo_business'].includes(targetFormatRaw) ? targetFormatRaw : 'feed';
      const groupId = req.headers['x-group-id'] ? String(req.headers['x-group-id']).slice(0, 64) : null;
      const groupName = req.headers['x-group-name'] ? decodeURIComponent(String(req.headers['x-group-name'])).slice(0, 80) : null;
      const isUrgent = req.headers['x-urgent'] === '1' || req.headers['x-urgent'] === 'true';
      const requestedPublishDate = req.headers['x-requested-date'] ? decodeURIComponent(String(req.headers['x-requested-date'])).slice(0, 40) : null;
      const autoCreateReel = req.headers['x-auto-create-reel'] !== '0' && contentQueueSettings(readAgencyDB()).enabled;
      const contentPurpose = req.headers['x-content-purpose'];
      const buffer = Buffer.isBuffer(req.body) ? req.body : (typeof req.body === 'string' ? Buffer.from(req.body) : Buffer.alloc(0));

      if (!buffer.length) {
        return res.status(400).json({ success: false, error: 'Archivo vacío.' });
      }

      const saved = saveRawClientUploadFile(client.id, rawName, buffer);
      const isVideo = /\.(mp4|mov|webm|m4v|avi|mkv)$/i.test(rawName) || String(req.headers['x-media-type'] || '').includes('video');
      const uploadItem = {
        id: `up_${Date.now().toString(36)}`,
        filename: saved.filename,
        url: saved.url,
        provider: 'local-lossless',
        type: isVideo ? 'video' : 'image',
        targetFormat: validFormat,
        ...(String(req.headers['x-purpose'] || '') === 'ads' && client.adReels?.enabled === true ? { purpose: 'ads' } : {}),
        ...(String(req.headers['x-purpose'] || '') !== 'ads' ? { contentPurpose: normalizeContentPurpose(contentPurpose) } : {}),
        processingMode: mode,
        groupId,
        groupName,
        isUrgent,
        requestedPublishDate,
        notes,
        autoCreateReel,
        sizeBytes: saved.sizeBytes,
        status: 'pending',
        usageCount: 0,
        reusable: true,
        usedInPostIds: [],
        uploadedAt: new Date().toISOString()
      };

      client.uploads.unshift(uploadItem);

      let autoDraftPost = null;
      if (mode === 'as_is' && validFormat !== 'logo_business' && !isSeparateWorkMaterial(uploadItem) && (uploadItem.type !== 'video' || autoCreateReel)) {
        const aiCopy = await generateCopyAndCtaWithAI({
          client,
          topic: notes || rawName.replace(/\.[^.]+$/, ''),
          format: validFormat,
          brief: notes || '',
          imageUrl: saved.url
        }).catch(() => null);

        if (groupId) {
          const existingGroupPost = (client.posts || []).find(p => p.groupId === groupId && p.status === 'pending_approval');
          if (existingGroupPost) {
            existingGroupPost.mediaUrls = Array.isArray(existingGroupPost.mediaUrls) ? existingGroupPost.mediaUrls : [existingGroupPost.mediaUrl].filter(Boolean);
            existingGroupPost.mediaUrls.push(saved.url);
            autoDraftPost = existingGroupPost;
          }
        }
        if (!autoDraftPost) {
          autoDraftPost = {
            id: `post_${Date.now().toString(36)}`,
            type: validFormat,
            title: (aiCopy?.title || notes || rawName.replace(/\.[^.]+$/, '')).slice(0, 80),
            caption: aiCopy?.caption || notes || `Nuevo contenido de ${client.businessName}`,
            cta: aiCopy?.cta || '',
            mediaUrl: saved.url,
            mediaUrls: [saved.url],
            sourceUploadId: uploadItem.id,
            groupId,
            groupName,
            isUrgent,
            requestedPublishDate,
            scheduledAt: requestedPublishDate || regimeNextSlots(client, validFormat === 'story' ? 'story' : (validFormat === 'reel' ? 'reel' : 'feed'), 1, { startTomorrow: true })[0] || new Date(Date.now() + 86_400_000).toISOString(),
            autoPublish: true,
            status: approvalStatus(client),
            createdByAgent: 'Aurora OS + Karen AI',
            likes: 0,
            comments: 0
          };
          client.posts = Array.isArray(client.posts) ? client.posts : [];
          client.posts.unshift(autoDraftPost);
        }
      }

      addAdminNotification(db, {
        clientId: client.id,
        clientName: client.businessName,
        type: 'new_upload',
        message: `${client.businessName} subió ${isVideo ? 'video HD' : 'imagen'} sin pérdida: "${saved.filename}" (${(saved.sizeBytes / (1024 * 1024)).toFixed(1)} MB)${isUrgent ? ' ⚡ URGENTE' : ''}.`
      });
      saveAgencyDB(db);
      res.json({ success: true, upload: uploadItem, autoDraftPost });
    } catch (err) {
      console.error('[AGENCY] Error en upload-raw:', err);
      res.status(500).json({ success: false, error: err.message });
    }
  });
}
