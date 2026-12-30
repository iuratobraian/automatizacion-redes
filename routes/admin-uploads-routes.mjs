// Admin: grupos y subidas masivas de material, pedidos de contenido y Aurora
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import fs from 'fs';
import {
  readAgencyDB, saveAgencyDB, sanitizeClientForPublic, generateCopyAndCtaWithAI, isPersonalAccount
} from '../agency-manager.mjs';
import { humanizeText, scoreHook, lintCaption, generateBeatSheet } from '../instagram-agent-bridge.mjs';
import { recordUploadTombstones } from '../karen-agency-vercel/api/_shared/upload-tombstones.mjs';
import { deleteUnreferencedCloudinaryAssets } from '../karen-agency-vercel/api/_shared/cloudinary.mjs';
import { nextSlots as regimeNextSlots } from '../publishing-regimes.mjs';
import { AURORA_ROOT } from '../aurora-social-bridge.mjs';

export function mountAdminUploadsRoutes(app, deps) {
  const {
    isSeparateWorkMaterial, contentQueueSettings, approvalStatus, enqueueOrAutoReel
  } = deps;

  app.post('/api/agency/admin/clients/:id/uploads/group', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const ids = Array.isArray(req.body?.uploadIds) ? req.body.uploadIds.filter(Boolean) : [];
    if (ids.length < 2) return res.status(400).json({ success: false, error: 'Seleccioná al menos 2 fotos para crear un carrusel.' });
    if (ids.length > 20) return res.status(400).json({ success: false, error: 'Instagram permite como máximo 20 fotos por carrusel.' });

    const matched = (client.uploads || []).filter(u => ids.includes(u.id));
    if (matched.length < 2) return res.status(404).json({ success: false, error: 'Archivos no encontrados.' });

    const gid = `grp_${Date.now().toString(36)}`;
    const cleanName = String(req.body?.groupName || `Carrusel ${matched.length} fotos`).trim().slice(0, 80) || `Carrusel ${matched.length} fotos`;
    for (const u of matched) {
      u.groupId = gid;
      u.groupName = cleanName;
      if (req.body?.targetFormat && ['feed', 'story', 'reel', 'logo_business', 'photo_bank'].includes(req.body.targetFormat)) {
        u.targetFormat = req.body.targetFormat;
      }
    }
    saveAgencyDB(db);
    res.json({ success: true, groupId: gid, groupName: cleanName, count: matched.length, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/admin/clients/:id/uploads/group/:groupId', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const gid = req.params.groupId;
    const uploads = client.uploads || [];
    const existing = uploads.filter(u => u.groupId === gid);
    if (!existing.length) return res.status(404).json({ success: false, error: 'Carrusel no encontrado.' });

    const rawName = req.body?.groupName;
    const nextName = rawName != null && String(rawName).trim()
      ? String(rawName).trim().slice(0, 80)
      : (existing[0].groupName || `Carrusel ${existing.length} fotos`);

    for (const u of existing) {
      u.groupName = nextName;
    }

    const addIds = Array.isArray(req.body?.addUploadIds) ? req.body.addUploadIds.filter(Boolean) : [];
    if (existing.length + addIds.filter(id => !existing.some(u => u.id === id)).length > 20) return res.status(400).json({ success: false, error: 'Instagram permite como máximo 20 fotos por carrusel.' });
    if (addIds.length) {
      const targetFmt = existing[0].targetFormat || 'feed';
      for (const u of uploads) {
        if (addIds.includes(u.id)) {
          u.groupId = gid;
          u.groupName = nextName;
          if (!u.targetFormat || u.targetFormat === 'photo_bank') u.targetFormat = targetFmt;
        }
      }
    }

    const removeIds = Array.isArray(req.body?.removeUploadIds) ? req.body.removeUploadIds.filter(Boolean) : [];
    if (removeIds.length) {
      for (const u of uploads) {
        if (u.groupId === gid && removeIds.includes(u.id)) {
          u.groupId = null;
          u.groupName = null;
        }
      }
    }

    saveAgencyDB(db);
    const count = uploads.filter(u => u.groupId === gid).length;
    res.json({ success: true, groupId: gid, groupName: nextName, count, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/admin/clients/:id/uploads/bulk', async (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(x => String(x || '')).filter(Boolean) : [];
    if (!ids.length) return res.status(400).json({ success: false, error: 'No se indicaron archivos para mover.' });
    const idSet = new Set(ids);

    if (String(req.body?.action || '').trim() === 'delete') {
      const removed = (client.uploads || []).filter(u => idSet.has(String(u?.id || '')));
      client.uploads = (client.uploads || []).filter(u => !idSet.has(String(u?.id || '')));
      const count = removed.length;
      if (!count) return res.status(404).json({ success: false, error: 'Material no encontrado' });
      recordUploadTombstones(client, removed, { recordSourceKeys: true });
      saveAgencyDB(db);
      const urls = removed.flatMap(u => [u?.url, u?.thumbnailUrl]).filter(Boolean);
      const cld = await deleteUnreferencedCloudinaryAssets(db, urls).catch(() => ({ deletedCount: 0, configured: false }));
      return res.json({ success: true, count, cloudinaryDeletedCount: cld.deletedCount, cloudinaryDestroyConfigured: cld.configured, client: sanitizeClientForPublic(client) });
    }

    const hasStatus = req.body?.status !== undefined && req.body?.status !== null && String(req.body.status).trim() !== '';
    const nextStatus = hasStatus ? String(req.body.status).trim() : '';
    const allowedStatuses = ['pending', 'used', 'published', 'trashed', 'archived', 'processing', 'scheduled'];
    if (hasStatus && !allowedStatuses.includes(nextStatus)) {
      return res.status(400).json({ success: false, error: 'Estado inválido para mover material.' });
    }
    const allowedFormats = ['feed', 'story', 'reel', 'logo_business', 'photo_bank'];
    const hasFormat = req.body?.targetFormat !== undefined && req.body?.targetFormat !== null && String(req.body.targetFormat).trim() !== '';
    const rawFormat = hasFormat ? String(req.body.targetFormat || '').trim() : '';
    if (hasFormat && !allowedFormats.includes(rawFormat)) {
      return res.status(400).json({ success: false, error: 'Carpeta destino inválida.' });
    }
    const validFormat = hasFormat ? rawFormat : '';
    const hasGroupId = Object.prototype.hasOwnProperty.call(req.body || {}, 'groupId');
    const nextGroupId = hasGroupId ? (req.body.groupId ? String(req.body.groupId).trim() : null) : undefined;
    const nextGroupName = hasGroupId && nextGroupId && req.body.groupName !== undefined ? String(req.body.groupName || '').trim() : null;

    let count = 0;
    for (const up of client.uploads || []) {
      if (!idSet.has(String(up.id))) continue;
      count++;
      if (hasStatus) {
        if (nextStatus === 'trashed') {
          if (up.status !== 'trashed') up.previousStatus = up.status || 'pending';
          up.status = 'trashed';
          up.trashedAt = new Date().toISOString();
          delete up.restoredAt;
        } else {
          const wasTrashed = up.status === 'trashed';
          up.status = nextStatus;
          if (wasTrashed) {
            delete up.trashedAt;
            delete up.previousStatus;
            up.restoredAt = new Date().toISOString();
          }
          if (!wasTrashed && (nextStatus === 'used' || nextStatus === 'published')) {
            up.usedAt = new Date().toISOString();
            up.usageCount = (Number(up.usageCount) || 0) + 1;
          }
        }
      }
      if (validFormat) {
        up.targetFormat = validFormat;
        if (up.status === 'trashed' && nextStatus !== 'trashed') {
          up.status = up.previousStatus || 'pending';
          delete up.trashedAt;
          delete up.previousStatus;
          up.restoredAt = new Date().toISOString();
        }
      }
      if (hasGroupId) {
        if (nextGroupId) {
          up.groupId = nextGroupId;
          if (nextGroupName !== null) up.groupName = nextGroupName || up.groupName || null;
        } else {
          up.groupId = null;
          up.groupName = null;
        }
      }
    }

    if (count > 0) saveAgencyDB(db);
    res.json({ success: true, count, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/admin/clients/:id/uploads/:uploadId', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const up = client.uploads.find(u => u.id === req.params.uploadId);
    if (!up) return res.status(404).json({ success: false, error: 'Upload no encontrado' });

    if (req.body.status) {
      const nextStatus = String(req.body.status);
      if (nextStatus === 'trashed') {
        if (up.status !== 'trashed') up.previousStatus = up.status || 'pending';
        up.status = 'trashed';
        up.trashedAt = new Date().toISOString();
        delete up.restoredAt;
      } else {
        const wasTrashed = up.status === 'trashed';
        up.status = nextStatus;
        if (wasTrashed) {
          delete up.trashedAt;
          delete up.previousStatus;
          up.restoredAt = new Date().toISOString();
        }
        if (!wasTrashed && (nextStatus === 'used' || nextStatus === 'published')) {
          up.usedAt = new Date().toISOString();
          up.usageCount = (Number(up.usageCount) || 0) + 1;
        }
      }
    }
    if (req.body.reusable !== undefined) up.reusable = Boolean(req.body.reusable);
    // «Listos para publicar»: el panel los programa solos en el próximo hueco del plan
    if (req.body.readyToPublish !== undefined) {
      up.readyToPublish = Boolean(req.body.readyToPublish);
      if (up.readyToPublish) up.readyAt = new Date().toISOString();
      else delete up.readyAt;
    }
    if (req.body.targetFormat && ['feed', 'story', 'reel', 'logo_business', 'photo_bank'].includes(String(req.body.targetFormat))) {
      up.targetFormat = String(req.body.targetFormat);
      if (up.status === 'trashed' && req.body.status !== 'trashed') {
        up.status = up.previousStatus || 'pending';
        delete up.trashedAt;
        delete up.previousStatus;
        up.restoredAt = new Date().toISOString();
      }
    }
    if (req.body.adminNotes !== undefined) up.adminNotes = req.body.adminNotes;
    if (req.body.photoEnhancement && up.type !== 'video') up.photoEnhancement = {
      enhanced: Boolean(req.body.photoEnhancement.enhanced),
      filter: String(req.body.photoEnhancement.filter || 'none').slice(0, 20),
      processedAt: String(req.body.photoEnhancement.processedAt || new Date().toISOString())
    };
    if (req.body.url) up.url = String(req.body.url).slice(0, 2000);
    if (req.body.filename) up.filename = String(req.body.filename).slice(0, 240);
    saveAgencyDB(db);
    res.json({ success: true, upload: up });
  });

  app.delete('/api/agency/admin/clients/:id/uploads/:uploadId', async (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const removed = (client.uploads || []).filter(u => u.id === req.params.uploadId);
    if (!removed.length) return res.status(404).json({ success: false, error: 'Material no encontrado' });
    client.uploads = (client.uploads || []).filter(u => u.id !== req.params.uploadId);
    recordUploadTombstones(client, removed, { recordSourceKeys: true });
    saveAgencyDB(db);
    const urls = removed.flatMap(u => [u?.url, u?.thumbnailUrl]).filter(Boolean);
    const cld = await deleteUnreferencedCloudinaryAssets(db, urls).catch(() => ({ deletedCount: 0, configured: false }));
    res.json({ success: true, cloudinaryDeletedCount: cld.deletedCount, cloudinaryDestroyConfigured: cld.configured });
  });

  app.put('/api/agency/admin/clients/:id/content-requests/:reqId', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const creq = (client.contentRequests || []).find(r => r.id === req.params.reqId);
    if (!creq) return res.status(404).json({ success: false, error: 'Solicitud no encontrada' });

    if (req.body.status) creq.status = req.body.status;
    saveAgencyDB(db);
    res.json({ success: true, request: creq });
  });

  // ── AURORA OS STUDIO GENERATOR FOR CLIENT ──────────────────────────────
  app.post('/api/agency/admin/clients/:id/aurora-generate', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

      const { topic, format = 'reel', brief = '', imageUrl = '' } = req.body || {};
      const aiResult = await generateCopyAndCtaWithAI({ client, topic, format, brief, imageUrl });
      if (aiResult) {
        return res.json({ success: true, ...aiResult });
      }

      const isPersonal = isPersonalAccount(client);
      const targetTopic = String(topic || client.niche || client.businessName).replace(/^(REEL|FEED|STORY):\s*/i, '');
      const L = client.language === 'pt' ? 'pt' : client.language === 'en' ? 'en' : 'es';
      const HOOKS = isPersonal
        ? {
            es: [`Un momento que vale la pena compartir ✨`, `${targetTopic}: así lo vivo hoy`, `Pequeños detalles de ${targetTopic}`],
            pt: [`Um momento que vale a pena compartilhar ✨`, `${targetTopic}: como vivo isso hoje`, `Pequenos detalhes de ${targetTopic}`],
            en: [`A moment worth sharing ✨`, `${targetTopic}: how I live it today`, `Little details of ${targetTopic}`]
          }
        : {
            es: [`3 errores que se cometen con ${targetTopic} (y cómo evitarlos)`, `Lo que nadie te cuenta sobre ${targetTopic}`, `Si te interesa ${targetTopic}, mirá esto antes de decidir`, `Guardá esto: tu guía simple de ${targetTopic}`],
            pt: [`3 erros que se comete com ${targetTopic} (e como evitar)`, `O que ninguém te conta sobre ${targetTopic}`, `Se você se interessa por ${targetTopic}, veja isto antes de decidir`, `Salve isto: seu guia simples de ${targetTopic}`],
            en: [`3 mistakes people make with ${targetTopic} (and how to avoid them)`, `What nobody tells you about ${targetTopic}`, `If you care about ${targetTopic}, watch this before deciding`, `Save this: your simple guide to ${targetTopic}`]
          };
      const BODY = isPersonal
        ? {
            es: `${brief ? brief + '\n\n' : ''}Compartiendo un poco de mi día a día desde @${client.igHandle || client.businessName}.`,
            pt: `${brief ? brief + '\n\n' : ''}Compartilhando um pouco do meu dia a dia em @${client.igHandle || client.businessName}.`,
            en: `${brief ? brief + '\n\n' : ''}Sharing a bit of my day to day from @${client.igHandle || client.businessName}.`
          }
        : {
            es: `${brief ? brief + '\n\n' : ''}En ${client.businessName} (${client.niche || 'marca profesional'}) cuidamos cada detalle con un enfoque ${client.brandTone || 'estratégico y cercano'} ✨`,
            pt: `${brief ? brief + '\n\n' : ''}Na ${client.businessName} cuidamos de cada detalhe para você ✨`,
            en: `${brief ? brief + '\n\n' : ''}At ${client.businessName} we care about every detail for you ✨`
          };
      const CTA_DM = isPersonal
        ? { es: '', pt: '', en: '' }
        : {
            es: `💬 Escribinos "${targetTopic.split(' ')[0].toUpperCase()}" por DM y te asesoramos personalmente al instante.`,
            pt: `💬 Chame no DM com "${targetTopic.split(' ')[0].toUpperCase()}" e te atendemos pessoalmente.`,
            en: `💬 DM us "${targetTopic.split(' ')[0].toUpperCase()}" and we will guide you personally.`
          };
      const hooks = HOOKS[L];
      const bestHook = hooks[Math.floor(Math.random() * hooks.length)];
      const rawCaption = [bestHook, BODY[L], CTA_DM[L]].filter(Boolean).join('\n\n');

      let finalCaption = rawCaption;
      let hookScore = null;
      let captionLint = null;
      let beatSheet = null;

      try {
        const hum = await humanizeText(rawCaption);
        if (hum?.humanized) finalCaption = hum.humanized;
      } catch (error) {
        console.warn('[AGENCY-AI] Humanización no disponible:', error.message);
      }
      try {
        hookScore = await scoreHook(bestHook);
      } catch (error) {
        console.warn('[AGENCY-AI] Score de hook no disponible:', error.message);
      }
      try {
        captionLint = await lintCaption(finalCaption);
      } catch {}
      try {
        if (format === 'reel') beatSheet = await generateBeatSheet(targetTopic, 30);
      } catch {}

      const cleanTitle = targetTopic.toLowerCase() === (client.businessName || '').toLowerCase()
        ? `Claves de ${client.niche || targetTopic} que marcan la diferencia`.slice(0, 80)
        : targetTopic.slice(0, 80);

      res.json({
        success: true,
        auroraEngine: fs.existsSync(AURORA_ROOT) ? 'Aurora OS + IG Agent Skill' : 'Karen CMO Engine',
        title: cleanTitle,
        hook: bestHook,
        ctaDm: CTA_DM[L],
        caption: finalCaption,
        hookScore,
        captionLint,
        beatSheet,
        hooksSuite: hooks
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  function registerAdminClientUpload({
    db,
    client,
    finalUrl,
    filename,
    isVideo,
    notes = '',
    processingMode = 'edit',
    targetFormat = '',
    purpose = '',
    groupId = null,
    groupName = null,
    sizeBytes = null,
    provider = null,
    driveFileId = null,
    photoEnhancement = null,
    autoCreateReel = true
  }) {
    const validFormat = ['feed', 'story', 'reel', 'logo_business'].includes(targetFormat) ? targetFormat : (isVideo ? 'reel' : 'feed');
    const uploadItem = {
      id: `up_${Date.now().toString(36)}`,
      filename: filename || (isVideo ? 'video_estudio.mp4' : 'material_estudio.jpg'),
      url: finalUrl,
      ...(provider ? { provider } : {}),
      ...(driveFileId ? { driveFileId: String(driveFileId) } : {}),
      ...(Number.isFinite(sizeBytes) ? { sizeBytes } : {}),
      type: isVideo ? 'video' : 'image',
      targetFormat: validFormat,
      // Material publicitario: solo para los reels publicitarios del cliente
      ...(purpose === 'ads' ? { purpose: 'ads' } : {}),
      groupId: groupId || null,
      groupName: groupName || null,
      processingMode: processingMode === 'as_is' ? 'as_is' : 'edit',
      ...(photoEnhancement && !isVideo ? { photoEnhancement } : {}),
      ...(isVideo ? { autoCreateReel: Boolean(autoCreateReel) } : {}),
      notes: String(notes || '').slice(0, 500),
      status: 'pending',
      uploadedAt: new Date().toISOString()
    };
    client.uploads = client.uploads || [];
    client.uploads.unshift(uploadItem);

    let autoDraftPost = null;
    // Los videos de avatar y de MI clon no arman borrador ni reel automático
    const autoReelTriggered = uploadItem.type === 'video' && validFormat !== 'logo_business' && autoCreateReel
      && groupId !== 'folder_avatar' && groupId !== 'folder_mi_clon'
      && !/^avatar$/i.test(String(groupName || '').trim()) && !/^mi\s*clon$/i.test(String(groupName || '').trim())
      && !isSeparateWorkMaterial(uploadItem)
      && contentQueueSettings(readAgencyDB()).enabled; // interruptor general de creación automática
    if (autoReelTriggered) {
      const nextReelSlot = regimeNextSlots(client, 'reel', 1, { startTomorrow: true })[0] || null;
      autoDraftPost = {
        id: `post_${Date.now().toString(36)}`,
        type: 'reel',
        title: (notes || filename || 'Reel Automático').slice(0, 80),
        caption: String(notes || '').trim(),
        cta: '',
        mediaUrl: finalUrl,
        mediaUrls: [finalUrl],
        sourceUploadId: uploadItem.id,
        scheduledAt: nextReelSlot,
        autoPublish: Boolean(nextReelSlot),
        status: nextReelSlot ? approvalStatus(client) : 'pending_approval',
        createdByAgent: 'Bot Fábrica de Reels + Aurora AI',
        likes: 0,
        comments: 0
      };
      client.posts = Array.isArray(client.posts) ? client.posts : [];
      client.posts.unshift(autoDraftPost);
    }

    saveAgencyDB(db);
    if (autoReelTriggered && autoDraftPost) {
      setImmediate(() => {
        enqueueOrAutoReel({
          clientId: client.id,
          uploadId: uploadItem.id,
          postId: autoDraftPost.id
        }).catch(() => {});
      });
    }
    return { upload: uploadItem, autoDraftPost, autoReelTriggered };
  }
  return { registerAdminClientUpload };
}
