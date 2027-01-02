// Posts del admin y del cliente: crear, editar, archivar, aprobar, borrar; subidas y DMs del portal
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import fs from 'fs';
import path from 'path';
import { readAgencyDB, saveAgencyDB, sanitizeClientForPublic } from '../agency-manager.mjs';
import { recordPostTombstone } from '../karen-agency-vercel/api/_shared/post-tombstones.mjs';
import { recordUploadTombstones } from '../karen-agency-vercel/api/_shared/upload-tombstones.mjs';
import { deleteUnreferencedCloudinaryAssets } from '../karen-agency-vercel/api/_shared/cloudinary.mjs';
import { resolveClientBrowserConfig } from '../browser-profile-resolver.mjs';

export function mountPostsRoutes(app, deps) {
  const {
    spawnPublisherBotForPost, isIgBrowserBotsSuspended, __dirname, execFileAsync, getClientTokenFromReq
  } = deps;

  app.post('/api/agency/admin/clients/:id/posts', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const { sourceUploadIds, sourceRequestId, publishNow } = req.body || {};
    const now = new Date().toISOString();
    const post = buildClientPost(req.body || {}, now);

    client.posts.unshift(post);

    const usedIds = new Set([...(Array.isArray(sourceUploadIds) ? sourceUploadIds : []), ...(post.sourceUploadId ? [post.sourceUploadId] : [])]);
    const usedUrls = new Set(post.mediaUrls);
    for (const up of (client.uploads || [])) {
      if (usedIds.has(up.id) || (up.url && usedUrls.has(up.url))) {
        up.status = 'used';
        up.usedAt = now;
        up.usedInPostId = post.id;
        up.usageCount = (Number(up.usageCount) || 0) + 1;
        up.usedInPostIds = Array.isArray(up.usedInPostIds) ? [...up.usedInPostIds, post.id] : [post.id];
      }
    }
    if (sourceRequestId) {
      const creq = (client.contentRequests || []).find(r => r.id === sourceRequestId);
      if (creq) creq.status = 'completed';
    }

    saveAgencyDB(db);

    let spawned = null;
    let publishError = '';
    if (publishNow && req.body.triggerLocalBot) {
      spawned = spawnPublisherBotForPost(client, post);
      if (!spawned) {
        post.publishState = 'error';
        post.lastPublishError = post.lastPublishError || 'No se pudo iniciar la publicación (publicador ocupado o no disponible); el post quedó en cola.';
        publishError = post.lastPublishError;
      }
      saveAgencyDB(db);
    }

    res.json({ success: true, post, botTriggered: Boolean(spawned), via: spawned?.via || null, publishError });
  });

  /** Arma un post del cliente (lo usan la ruta de arriba y los sectores que programan contenido desde el servidor). */
  function buildClientPost(body, now = new Date().toISOString()) {
    const { type, title, caption, cta, mediaUrl, mediaUrls, scheduledAt, autoPublish, publishNow, status: reqStatus, sourceUploadId, groupId, groupName, storyText, storyQuestion, storyMusic, alsoTikTok } = body || {};
    const postStatus = publishNow ? 'pending_publish' : (reqStatus && reqStatus !== 'published' ? reqStatus : 'pending_publish');
    const urlsArr = Array.isArray(mediaUrls) && mediaUrls.length > 0 ? mediaUrls.filter(Boolean) : (mediaUrl ? [mediaUrl] : []);
    // Sin archivo queda vacío: antes ponía una foto fija de Cloudinary (link muerto desde que bloquearon la cuenta)
    const primaryMedia = urlsArr[0] || mediaUrl || '';
    return {
      // Sufijo al azar: varios posts creados en el mismo milisegundo (reel + historia + carrusel) no chocan.
      id: `post_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
      type: ['feed', 'story', 'reel'].includes(type) ? type : 'feed',
      title: title || 'Publicación',
      caption: caption || '',
      cta: cta ? String(cta).slice(0, 200) : '',
      mediaUrl: primaryMedia,
      mediaUrls: urlsArr.length > 0 ? urlsArr : [primaryMedia],
      sourceUploadId: sourceUploadId || null,
      groupId: groupId || null,
      groupName: groupName || null,
      scheduledAt: scheduledAt || now,
      autoPublish: Boolean(autoPublish),
      storyText: storyText ? String(storyText).slice(0, 140) : '',
      storyQuestion: storyQuestion ? String(storyQuestion).slice(0, 90) : '',
      storyMusic: storyMusic ? String(storyMusic).slice(0, 80) : '',
      // TikTok sólo admite video: se habilita para reels
      tiktok: alsoTikTok && type === 'reel' ? { enabled: true, state: 'pending', attempts: 0 } : undefined,
      publishedAt: null,
      status: postStatus,
      likes: 0,
      comments: 0
    };
  }

  async function runIgPostAction(client, action, postUrl, caption = '') {
    if (isIgBrowserBotsSuspended()) {
      throw new Error('Los bots de Instagram desde el navegador están suspendidos.');
    }
    const absScript = path.join(__dirname, 'ig-publisher.mjs');
    const cfg = resolveClientBrowserConfig(client);
    if (!fs.existsSync(cfg.profileDir)) fs.mkdirSync(cfg.profileDir, { recursive: true });
    const args = [
      absScript,
      `--action=${action}`,
      `--account=${client.igHandle}`,
      `--client-id=${client.id}`,
      `--profile-dir=${cfg.profileDir}`,
      `--session-file=${cfg.sessionFile}`,
      ...(cfg.profileName ? [`--profile-name=${cfg.profileName}`] : []),
      ...(cfg.executablePath ? [`--executable-path=${cfg.executablePath}`] : []),
      ...(process.env.KS_USE_PLAYWRITER_PUBLISH === '1' && client.igPublishMode === 'chrome' ? ['--use-chrome=1'] : []),
      `--post-url=${postUrl}`,
      ...(action === 'edit' ? [`--caption=${caption || ''}`] : [])
    ];
    await execFileAsync('node', args, { cwd: __dirname, env: { ...process.env, IG_ACCOUNT: client.igHandle }, timeout: 90_000 });
  }

  app.put('/api/agency/admin/clients/:id/posts/:postId', async (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const post = (client.posts || []).find(p => p.id === req.params.postId);
    if (!post) return res.status(404).json({ success: false, error: 'Publicación no encontrada' });

    const { scheduledAt, autoPublish, title, caption, cta, status, mediaUrls, storyText, storyQuestion, storyMusic, alsoTikTok, syncToIg } = req.body || {};
    if (scheduledAt !== undefined) post.scheduledAt = scheduledAt;
    if (alsoTikTok !== undefined && post.type === 'reel') {
      post.tiktok = alsoTikTok
        ? { ...(post.tiktok || {}), enabled: true, state: post.tiktok?.state === 'published' ? 'published' : 'pending' }
        : { ...(post.tiktok || {}), enabled: false };
    }
    if (autoPublish !== undefined) post.autoPublish = Boolean(autoPublish);
    if (title !== undefined) post.title = String(title).slice(0, 120);
    if (caption !== undefined) post.caption = String(caption);
    if (cta !== undefined) post.cta = String(cta).slice(0, 200);
    if (status && ['pending_approval', 'pending_publish', 'scheduled', 'published', 'archived'].includes(status)) post.status = status;
    if (Array.isArray(mediaUrls) && mediaUrls.length > 0) {
      post.mediaUrls = mediaUrls.filter(Boolean);
      if (post.mediaUrls[0]) post.mediaUrl = post.mediaUrls[0];
    }
    if (storyText !== undefined) post.storyText = String(storyText).slice(0, 140);
    if (storyQuestion !== undefined) post.storyQuestion = String(storyQuestion).slice(0, 90);
    if (storyMusic !== undefined) post.storyMusic = String(storyMusic).slice(0, 80);

    let syncedToIg = false;
    let igError = null;
    if (syncToIg === true && post.status === 'published' && post.igPostUrl) {
      try {
        await runIgPostAction(client, 'edit', post.igPostUrl, post.caption || '');
        syncedToIg = true;
      } catch (err) {
        igError = err.message;
      }
    }

    saveAgencyDB(db);
    res.json({ success: true, syncedToIg, igError, post, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/admin/clients/:id/posts/:postId/archive', async (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const post = (client.posts || []).find(p => p.id === req.params.postId);
    if (!post) return res.status(404).json({ success: false, error: 'Publicación no encontrada' });

    let archivedOnIg = false;
    let igError = null;
    if (req.body?.archiveOnIg === true && post.igPostUrl) {
      try {
        await runIgPostAction(client, 'archive', post.igPostUrl);
        archivedOnIg = true;
      } catch (err) {
        igError = err.message;
      }
    }

    post.status = 'archived';
    post.archivedAt = new Date().toISOString();
    client.metrics = client.metrics || {};
    client.metrics.postsPublished = (client.posts || []).filter(p => p.status === 'published').length;
    saveAgencyDB(db);
    res.json({ success: true, archivedOnIg, igError, post, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/admin/clients/:id/posts/:postId/approve', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const post = (client.posts || []).find(p => p.id === req.params.postId);
    if (!post) return res.status(404).json({ success: false, error: 'Publicación no encontrada' });

    post.status = 'scheduled';
    post.autoPublish = true;
    post.approvedAt = new Date().toISOString();
    saveAgencyDB(db);
    res.json({ success: true, post, client: sanitizeClientForPublic(client) });
  });

  app.delete('/api/agency/admin/clients/:id/posts/:postId', async (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const removed = (client.posts || []).find(p => p.id === req.params.postId);
    if (!removed) {
      // Puede existir solo en la otra base (nube/PC): igual se anota como borrada para que no vuelva
      recordPostTombstone(client, req.params.postId);
      saveAgencyDB(db);
      return res.json({ success: true, deletedFromIg: false, alreadyGone: true, client: sanitizeClientForPublic(client) });
    }

    const wantDeleteFromIg = req.query?.deleteFromIg === '1' || req.body?.deleteFromIg === true;
    const isStory = removed.type === 'story' || /\/stories\//i.test(String(removed.igPostUrl || ''));
    if (wantDeleteFromIg && removed.status === 'published' && (removed.igPostUrl || removed.igMediaId)) {
      const error = isStory
        ? 'No se usó el bot: Meta no permite eliminar historias por API en ningún modo. Vencen a las 24 h o podés eliminarla manualmente desde la app de Instagram.'
        : 'No se usó el bot: la API actual de Instagram (Instagram Login / graph.instagram.com) no permite eliminar publicaciones publicadas. Eliminala manualmente desde la app de Instagram.';
      return res.status(501).json({
        success: false,
        code: isStory ? 'IG_API_DELETE_STORY_UNSUPPORTED' : 'IG_API_DELETE_UNSUPPORTED',
        igManualRequired: true,
        igPostUrl: removed.igPostUrl || null,
        error
      });
    }

    recordPostTombstone(client, removed);
    client.posts = (client.posts || []).filter(p => p.id !== req.params.postId);
    client.metrics = client.metrics || {};
    client.metrics.postsPublished = client.posts.filter(p => p.status === 'published').length;
    saveAgencyDB(db);
    const postUrls = [removed.mediaUrl, removed.thumbnailUrl, ...(Array.isArray(removed.mediaUrls) ? removed.mediaUrls : [])].filter(Boolean);
    const cld = await deleteUnreferencedCloudinaryAssets(db, postUrls).catch(() => ({ deletedCount: 0, configured: false }));
    res.json({ success: true, deletedFromIg: false, igError: null, cloudinaryDeletedCount: cld.deletedCount, cloudinaryDestroyConfigured: cld.configured, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/admin/clients/:id/notes', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    client.adminNotes = String(req.body?.notes || '').slice(0, 3000);
    client.adminNotesUpdatedAt = new Date().toISOString();
    saveAgencyDB(db);
    res.json({ success: true, adminNotes: client.adminNotes, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/admin/clients/:id/social-links', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const s = req.body?.socialLinks || req.body || {};
    client.socialLinks = {
      instagram: String(s.instagram || '').trim().slice(0, 200),
      facebook: String(s.facebook || '').trim().slice(0, 200),
      tiktok: String(s.tiktok || '').trim().slice(0, 200),
      youtube: String(s.youtube || '').trim().slice(0, 200),
      storeUrl: String(s.storeUrl || '').trim().slice(0, 250)
    };
    saveAgencyDB(db);
    res.json({ success: true, socialLinks: client.socialLinks, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/client/social-links', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const s = req.body?.socialLinks || req.body || {};
    client.socialLinks = {
      instagram: String(s.instagram || '').trim().slice(0, 200),
      facebook: String(s.facebook || '').trim().slice(0, 200),
      tiktok: String(s.tiktok || '').trim().slice(0, 200),
      youtube: String(s.youtube || '').trim().slice(0, 200),
      storeUrl: String(s.storeUrl || '').trim().slice(0, 250)
    };
    saveAgencyDB(db);
    res.json({ success: true, socialLinks: client.socialLinks, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/client/uploads/group/:groupId', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const gid = req.params.groupId;
    const uploads = client.uploads || [];
    const existing = uploads.filter(u => u.groupId === gid);
    if (!existing.length) return res.status(404).json({ success: false, error: 'Carrusel no encontrado.' });

    const rawName = req.body?.groupName;
    const nextName = rawName != null && String(rawName).trim()
      ? String(rawName).trim().slice(0, 80)
      : (existing[0].groupName || `Carrusel ${existing.length} fotos`);

    for (const u of existing) u.groupName = nextName;

    const addIds = Array.isArray(req.body?.addUploadIds) ? req.body.addUploadIds.filter(Boolean) : [];
    const newCount = addIds.filter(id => !existing.some(u => u.id === id)).length;
    if (existing.length + newCount > 20) return res.status(400).json({ success: false, error: 'Instagram permite como máximo 20 fotos por carrusel.' });
    if (addIds.length) {
      const targetFmt = existing[0].targetFormat || 'feed';
      for (const u of uploads) {
        if (addIds.includes(u.id)) {
          u.groupId = gid;
          u.groupName = nextName;
          if (!u.targetFormat || u.targetFormat === 'photo_bank') u.targetFormat = targetFmt;
          if (u.status === 'trashed') { u.status = u.previousStatus || 'pending'; delete u.trashedAt; delete u.previousStatus; u.restoredAt = new Date().toISOString(); }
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

  app.put('/api/agency/client/uploads/:uploadId', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const upload = (client.uploads || client.clientUploads || []).find(u => u.id === req.params.uploadId);
    if (!upload) return res.status(404).json({ success: false, error: 'Archivo no encontrado' });

    if (typeof req.body?.reusable === 'boolean') {
      upload.reusable = req.body.reusable;
    }
    if (req.body?.targetFormat && ['feed', 'story', 'reel', 'logo_business', 'photo_bank'].includes(String(req.body.targetFormat))) {
      upload.targetFormat = String(req.body.targetFormat);
      if (upload.status === 'trashed' && req.body?.status !== 'trashed') {
        upload.status = upload.previousStatus || 'pending';
        delete upload.trashedAt;
        delete upload.previousStatus;
        upload.restoredAt = new Date().toISOString();
      }
    }
    if (req.body?.maxUses !== undefined) {
      const parsed = Number(req.body.maxUses);
      upload.maxUses = Number.isFinite(parsed) && parsed > 0 ? Math.min(999, Math.round(parsed)) : null;
    }
    if (typeof req.body?.status === 'string') {
      const allowed = ['pending', 'used', 'trashed'];
      const nextStatus = req.body.status.trim();
      if (allowed.includes(nextStatus)) {
        if (nextStatus === 'trashed') {
          if (upload.status !== 'trashed') upload.previousStatus = upload.status || 'pending';
          upload.status = 'trashed';
          upload.trashedAt = new Date().toISOString();
          delete upload.restoredAt;
        } else {
          upload.status = nextStatus === 'pending' && upload.previousStatus ? upload.previousStatus : nextStatus;
          delete upload.trashedAt;
          delete upload.previousStatus;
          upload.restoredAt = new Date().toISOString();
        }
      }
    }
    saveAgencyDB(db);
    res.json({ success: true, upload, client: sanitizeClientForPublic(client) });
  });

  app.delete('/api/agency/client/uploads/:uploadId', async (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const removed = (client.uploads || []).filter(u => u.id === req.params.uploadId);
    if (!removed.length) return res.status(404).json({ success: false, error: 'Archivo no encontrado' });
    client.uploads = (client.uploads || []).filter(u => u.id !== req.params.uploadId);
    recordUploadTombstones(client, removed, { recordSourceKeys: true });
    saveAgencyDB(db);
    const urls = removed.flatMap(u => [u?.url, u?.thumbnailUrl]).filter(Boolean);
    const cld = await deleteUnreferencedCloudinaryAssets(db, urls).catch(() => ({ deletedCount: 0, configured: false }));
    res.json({ success: true, cloudinaryDeletedCount: cld.deletedCount, cloudinaryDestroyConfigured: cld.configured, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/client/dm-filters', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const rawList = Array.isArray(req.body?.excludedUsers)
      ? req.body.excludedUsers
      : String(req.body?.excludedUsers || '').split(/[\n,;]+/);

    client.dmExcludedUsers = [...new Set(
      rawList.map(u => String(u || '').trim().replace(/^@+/, '').toLowerCase()).filter(Boolean)
    )].slice(0, 200);
    saveAgencyDB(db);
    res.json({ success: true, dmExcludedUsers: client.dmExcludedUsers, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/client/dms/:dmId/queue-reply', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const dm = (client.dms || []).find(d => d.id === req.params.dmId);
    if (!dm) return res.status(404).json({ success: false, error: 'Mensaje no encontrado' });

    const replyText = String(req.body?.reply || '').trim().slice(0, 1000);
    if (!replyText) return res.status(400).json({ success: false, error: 'Escribí una respuesta antes de encolar.' });

    const now = new Date().toISOString();
    const uKey = String(dm.username || '').toLowerCase().replace(/^@+/, '');
    if (uKey) {
      for (const other of client.dms || []) {
        if (other.id !== dm.id && other.direction === 'received' && other.status === 'queued_reply') {
          const otherUser = String(other.username || '').toLowerCase().replace(/^@+/, '');
          if (otherUser === uKey) other.status = 'ai_drafted';
        }
      }
    }
    dm.aiSuggestedReply = replyText;
    dm.status = 'queued_reply';
    dm.priorityFollowUp = true;
    dm.queuedByClientAt = now;
    saveAgencyDB(db);
    res.json({ success: true, dm, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/client/dms/:dmId/pause', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const dm = (client.dms || []).find(d => d.id === req.params.dmId);
    if (!dm) return res.status(404).json({ success: false, error: 'Mensaje no encontrado' });

    dm.status = 'paused';
    dm.priorityFollowUp = false;
    dm.pausedByClientAt = new Date().toISOString();
    const handle = String(dm.username || '').trim().replace(/^@+/, '').toLowerCase();
    if (handle) {
      client.dmExcludedUsers = Array.isArray(client.dmExcludedUsers) ? client.dmExcludedUsers : [];
      if (!client.dmExcludedUsers.includes(handle)) {
        client.dmExcludedUsers.push(handle);
      }
    }
    saveAgencyDB(db);
    res.json({ success: true, dm, client: sanitizeClientForPublic(client) });
  });

  app.delete('/api/agency/client/dms/:dmId', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const before = (client.dms || []).length;
    client.dms = (client.dms || []).filter(d => d.id !== req.params.dmId);
    if (client.dms.length === before) return res.status(404).json({ success: false, error: 'Mensaje no encontrado' });
    saveAgencyDB(db);
    res.json({ success: true, client: sanitizeClientForPublic(client) });
  });

  app.delete('/api/agency/admin/clients/:id/dms/:dmId', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const before = (client.dms || []).length;
    client.dms = (client.dms || []).filter(d => d.id !== req.params.dmId);
    if (client.dms.length === before) return res.status(404).json({ success: false, error: 'Mensaje no encontrado' });
    saveAgencyDB(db);
    res.json({ success: true, client: sanitizeClientForPublic(client) });
  });
  return { buildClientPost };
}
