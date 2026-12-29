// Admin: login, música, notas, análisis de imagen, scraping de Instagram, avisos y objetivos
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import {
  readAgencyDB, DEFAULT_PORTAL_MUSIC, extractYoutubeVideoId, saveAgencyDB, analyzeImageAndDraftCopy,
  runTrainedMarketingAgent, upsertClientMonthlyStats, sanitizeClientForPublic
} from '../agency-manager.mjs';
import { scrapeInstagramAccount } from '../instagram-account-scraper.mjs';
import { resolveClientBrowserConfig } from '../browser-profile-resolver.mjs';
import { resolveMetaConfig, getInstagramAnalytics, applyMetaAnalyticsToClient } from '../meta-instagram-api.mjs';

export function mountAdminClientsRoutes(app, deps) {
  const {
    adminLoginAttempts, issueAdminToken, ADMIN_SESSION_TTL_MS, activeBrowsers, activeScrapes, activeProcesses,
    appendLog, isIgBrowserBotsSuspended
  } = deps;

  app.post('/api/agency/admin/login', (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const attempt = adminLoginAttempts.get(ip);
    if (attempt && attempt.resetAt > now && attempt.count >= 8) {
      return res.status(429).json({ success: false, error: 'Demasiados intentos. Esperá unos minutos.' });
    }
    const expected = String(process.env.ADMIN_PASSWORD || '');
    if (!expected) {
      return res.status(503).json({ success: false, error: 'ADMIN_PASSWORD no está configurada.' });
    }
    const supplied = Buffer.from(String(req.body?.password || ''));
    const expectedBuffer = Buffer.from(expected);
    const valid = supplied.length === expectedBuffer.length && crypto.timingSafeEqual(supplied, expectedBuffer);
    if (!valid) {
      const next = attempt && attempt.resetAt > now ? attempt : { count: 0, resetAt: now + 10 * 60 * 1000 };
      next.count += 1;
      adminLoginAttempts.set(ip, next);
      return res.status(401).json({ success: false, error: 'Contraseña incorrecta.' });
    }
    adminLoginAttempts.delete(ip);
    res.json({ success: true, token: issueAdminToken(), expiresIn: ADMIN_SESSION_TTL_MS / 1000 });
  });

  app.get('/api/agency/music', (req, res) => {
    const db = readAgencyDB();
    res.json({ success: true, music: db.portalMusic || DEFAULT_PORTAL_MUSIC });
  });

  app.put('/api/agency/admin/music', (req, res) => {
    const db = readAgencyDB();
    const { youtubeUrl, title, enabled, volume } = req.body || {};
    const current = db.portalMusic || { ...DEFAULT_PORTAL_MUSIC };
    const vid = youtubeUrl !== undefined ? extractYoutubeVideoId(youtubeUrl) : current.videoId;
    if (youtubeUrl && !vid) {
      return res.status(400).json({ success: false, error: 'Pegá un link válido de YouTube (ej: https://www.youtube.com/watch?v=...).' });
    }
    db.portalMusic = {
      youtubeUrl: youtubeUrl !== undefined ? String(youtubeUrl).trim() : current.youtubeUrl,
      videoId: vid || current.videoId,
      title: title !== undefined ? String(title).trim().slice(0, 80) : current.title,
      enabled: enabled !== undefined ? Boolean(enabled) : current.enabled,
      volume: volume !== undefined ? Math.max(5, Math.min(100, Number(volume) || 35)) : current.volume
    };
    saveAgencyDB(db);
    res.json({ success: true, music: db.portalMusic });
  });

  app.put('/api/agency/admin/notes', (req, res) => {
    const db = readAgencyDB();
    db.adminNotes = String(req.body?.notes || '').slice(0, 5000);
    saveAgencyDB(db);
    res.json({ success: true, adminNotes: db.adminNotes });
  });

  app.post('/api/agency/admin/clients/:id/analyze-image', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

      const { uploadId, imageUrl, format = 'feed', notes = '' } = req.body || {};
      const upload = uploadId ? (client.uploads || []).find(u => u.id === uploadId) : null;
      const targetUrl = upload?.url || imageUrl;
      if (!targetUrl) return res.status(400).json({ success: false, error: 'Falta imagen para analizar.' });

      const analysis = await analyzeImageAndDraftCopy({
        imageUrl: targetUrl,
        client,
        format,
        notes: notes || upload?.notes || ''
      });
      res.json({ success: true, analysis });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/clients/:id/marketing-agent', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

      const { prompt, format = 'feed' } = req.body || {};
      if (!prompt) return res.status(400).json({ success: false, error: 'Escribí una consulta para el agente de marketing.' });

      const result = await runTrainedMarketingAgent({ client, prompt, format });
      res.json({ success: true, ...result });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/clients/:id/instagram-scrape', async (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    if (!client.igHandle) return res.status(400).json({ success: false, error: 'Falta el usuario de Instagram del cliente.' });
    if (activeBrowsers.has(client.id) || activeScrapes.has(client.id)) {
      return res.status(409).json({ success: false, error: 'Cerrá el perfil de Instagram de este cliente antes de iniciar la recolección.' });
    }

    const cfg = resolveClientBrowserConfig(client);
    if (!fs.existsSync(cfg.profileDir)) fs.mkdirSync(cfg.profileDir, { recursive: true });
    const scrapeKey = `${client.id}:ig_scrape`;
    const procInfo = {
      pid: process.pid,
      status: 'running',
      startedAt: new Date().toISOString(),
      logs: [`🔍 Recolectando perfil @${client.igHandle} desde Instagram (${cfg.profileName || path.basename(cfg.profileDir)})...`]
    };
    activeProcesses.set(scrapeKey, procInfo);
    activeScrapes.add(client.id);
    try {
      // 1) Intentar primero por API oficial de Meta si el cliente está conectado
      if (client.metaInstagram?.accessToken && req.body?.forceBot !== true) {
        try {
          const dbMeta = readAgencyDB();
          const metaCfg = resolveMetaConfig(dbMeta.settings);
          const analytics = await getInstagramAnalytics({
            accessToken: client.metaInstagram.accessToken,
            igUserId: client.metaInstagram.igUserId || 'me',
            mediaLimit: 25,
            apiVersion: metaCfg.apiVersion
          });
          const freshDb = readAgencyDB();
          const target = freshDb.clients.find(c => c.id === client.id);
          if (target) {
            applyMetaAnalyticsToClient(target, analytics);
            const today = new Date().toISOString().slice(0, 10);
            target.statsHistory = Array.isArray(target.statsHistory) ? target.statsHistory : [];
            const dayEntry = {
              date: today,
              followers: target.metrics?.followers || 0,
              postsPublished: (target.posts || []).filter(p => p.status === 'published').length,
              reachMonthly: target.metrics?.reachMonthly || 0,
              engagementRate: target.metrics?.engagementRate || 0,
              source: 'Meta Instagram API',
              collectedAt: new Date().toISOString()
            };
            const idx = target.statsHistory.findIndex(s => s.date === today);
            if (idx >= 0) target.statsHistory[idx] = dayEntry;
            else target.statsHistory.unshift(dayEntry);
            target.statsHistory = target.statsHistory.slice(0, 90);
            upsertClientMonthlyStats(target, {
              followersEnd: target.metrics?.followers || 0,
              postsPublished: dayEntry.postsPublished,
              reachMonthly: target.metrics?.reachMonthly || 0,
              engagementRate: target.metrics?.engagementRate || 0
            });
            saveAgencyDB(freshDb);
            procInfo.status = 'completed';
            appendLog(scrapeKey, `✅ API Meta OK @${target.igHandle}: ${target.metrics?.followers ?? '?'} seguidores · ${target.metrics?.igPostsTotal ?? '?'} publicaciones`);
            return res.json({ success: true, source: 'meta_api', snapshot: target.instagramSnapshot, igAnalytics: target.igAnalytics, client: sanitizeClientForPublic(target) });
          }
        } catch (apiErr) {
          appendLog(scrapeKey, `⚠️ API Meta falló (${apiErr.message}), usando bot como respaldo...`);
        }
      }

      // 2) Respaldo con el bot (Playwright)
      if (isIgBrowserBotsSuspended()) {
        procInfo.status = 'error';
        appendLog(scrapeKey, '⏸ Bots de Instagram en el navegador suspendidos: no se abrió Chrome.');
        return res.status(503).json({ success: false, error: 'Bots de Instagram en el navegador suspendidos: verificá la conexión de la API oficial de Meta.' });
      }
      const snapshot = await scrapeInstagramAccount({
        handle: client.igHandle,
        ...cfg,
        useMyChrome: client.igPublishMode === 'chrome' || Boolean(client.chromeProfile?.loggedInAt && !client.botBrowserProfile?.loggedInAt)
      });
      const freshDb = readAgencyDB();
      const target = freshDb.clients.find(c => c.id === client.id);
      if (!target) return res.status(404).json({ success: false, error: 'El cliente ya no existe.' });
      target.instagramSnapshot = snapshot;
      if (snapshot.bio) {
        if (!target.originalBio) target.originalBio = snapshot.bio;
        target.currentBio = snapshot.bio;
      }
      if (snapshot.profilePicUrl) target.profilePicUrl = snapshot.profilePicUrl;
      target.metrics = target.metrics || {};
      if (Number.isFinite(snapshot.followers)) {
        if (!(target.metrics.followersStart > 0)) target.metrics.followersStart = snapshot.followers;
        target.metrics.followers = snapshot.followers;
      }
      if (Number.isFinite(snapshot.postsTotal)) target.metrics.igPostsTotal = snapshot.postsTotal;
      if (snapshot.isLoggedIn || snapshot.followers !== null || snapshot.postsTotal !== null) {
        target.igConnected = true;
        if (target.status === 'pending_setup') target.status = 'active';
      }
      if (snapshot.insights?.account) {
        const acc = snapshot.insights.account;
        if (acc.reach28d > 0) target.metrics.reachMonthly = acc.reach28d;
        if (acc.engagementRate > 0) target.metrics.engagementRate = acc.engagementRate;
        target.igAnalytics = {
          ...snapshot.insights,
          dmSalesCount: target.metrics.dmSalesCount || 0,
          postsPublishedInternal: (target.posts || []).filter(p => p.status === 'published').length
        };
      }
      if (Array.isArray(snapshot.visiblePosts) && snapshot.visiblePosts.length) {
        target.posts = Array.isArray(target.posts) ? target.posts : [];
        const deletedSet = new Set((target.deletedPostIds || []).map(x => String(x || '').replace(/\/+$/, '')));
        for (const vp of snapshot.visiblePosts) {
          if (!vp?.url || !vp?.mediaUrl) continue;
          const cleanUrl = vp.url.replace(/\/+$/, '') + '/';
          if (deletedSet.has(cleanUrl.replace(/\/+$/, '')) || deletedSet.has(cleanUrl)) continue;
          const existing = target.posts.find(p => (p.igPostUrl || '').replace(/\/+$/, '') + '/' === cleanUrl);
          if (existing) {
            if (!existing.mediaUrl) existing.mediaUrl = vp.mediaUrl;
            existing.status = 'published';
          } else {
            target.posts.push({
              id: `ig_${Buffer.from(cleanUrl).toString('base64').replace(/[^a-zA-Z0-9]/g, '').slice(-10)}`,
              type: vp.type || 'feed',
              title: (vp.caption || 'Publicación IG').slice(0, 60),
              caption: vp.caption || '',
              mediaUrl: vp.mediaUrl,
              igPostUrl: cleanUrl,
              status: 'published',
              publishedAt: snapshot.scrapedAt || new Date().toISOString(),
              importedFromIg: true
            });
          }
        }
      }
      const today = new Date().toISOString().slice(0, 10);
      target.statsHistory = Array.isArray(target.statsHistory) ? target.statsHistory : [];
      const dayEntry = {
        date: today,
        followers: target.metrics.followers || 0,
        postsPublished: (target.posts || []).filter(p => p.status === 'published').length,
        source: 'IG Live Scraper',
        collectedAt: new Date().toISOString()
      };
      const idx = target.statsHistory.findIndex(s => s.date === today);
      if (idx >= 0) target.statsHistory[idx] = dayEntry;
      else target.statsHistory.unshift(dayEntry);
      target.statsHistory = target.statsHistory.slice(0, 90);
      upsertClientMonthlyStats(target, {
        followersEnd: target.metrics.followers || 0,
        postsPublished: dayEntry.postsPublished
      });
      saveAgencyDB(freshDb);
      procInfo.status = 'completed';
      appendLog(scrapeKey, `✅ Recolección OK @${client.igHandle}: ${snapshot.followers ?? '?'} seguidores · ${snapshot.postsTotal ?? '?'} publicaciones`);
      return res.json({ success: true, snapshot, client: sanitizeClientForPublic(target) });
    } catch (err) {
      const message = /timeout|net::|navigation/i.test(err.message)
        ? 'No se pudo cargar Instagram. Revisá la conexión y volvé a intentar.'
        : err.message;
      procInfo.status = 'error';
      appendLog(scrapeKey, `❌ Error recolectando @${client.igHandle}: ${message}`);
      return res.status(502).json({ success: false, error: message });
    } finally {
      activeScrapes.delete(client.id);
    }
  });

  app.get('/api/agency/admin/notifications', (req, res) => {
    const db = readAgencyDB();
    const list = Array.isArray(db.notifications) ? db.notifications : [];
    res.json({ success: true, notifications: list.slice(0, 40), unreadCount: list.filter(n => !n.read).length });
  });

  app.post('/api/agency/admin/notifications/read', (req, res) => {
    const db = readAgencyDB();
    const { id } = req.body || {};
    (db.notifications || []).forEach(n => {
      if (!id || n.id === id) n.read = true;
    });
    saveAgencyDB(db);
    res.json({ success: true });
  });

  app.put('/api/agency/admin/clients/:id/objectives', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const { objectives, metrics, status } = req.body || {};
    if (Array.isArray(objectives)) client.objectives = objectives;
    if (metrics && typeof metrics === 'object') {
      client.metrics = { ...client.metrics, ...metrics };
      upsertClientMonthlyStats(client);
    }
    if (status) client.status = status;

    saveAgencyDB(db);
    res.json({ success: true, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/admin/clients/:id/monthly-stats', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const { month, followersStart, followersEnd, followersGoal, postsPublished, reelsPublished, storiesPublished, reachMonthly, engagementRate, dmSalesCount, notes } = req.body || {};
    const entry = upsertClientMonthlyStats(client, {
      month: month || new Date().toISOString().slice(0, 7),
      ...(followersStart !== undefined ? { followersStart: Number(followersStart) } : {}),
      ...(followersEnd !== undefined ? { followersEnd: Number(followersEnd) } : {}),
      ...(followersGoal !== undefined ? { followersGoal: Number(followersGoal) } : {}),
      ...(postsPublished !== undefined ? { postsPublished: Number(postsPublished) } : {}),
      ...(reelsPublished !== undefined ? { reelsPublished: Number(reelsPublished) } : {}),
      ...(storiesPublished !== undefined ? { storiesPublished: Number(storiesPublished) } : {}),
      ...(reachMonthly !== undefined ? { reachMonthly: Number(reachMonthly) } : {}),
      ...(engagementRate !== undefined ? { engagementRate: Number(engagementRate) } : {}),
      ...(dmSalesCount !== undefined ? { dmSalesCount: Number(dmSalesCount) } : {}),
      ...(notes !== undefined ? { notes: String(notes) } : {})
    });
    if (!month || month === new Date().toISOString().slice(0, 7)) {
      client.metrics = client.metrics || {};
      if (followersEnd !== undefined) client.metrics.followers = Number(followersEnd);
      if (followersGoal !== undefined) client.metrics.monthlyFollowersGoal = Number(followersGoal);
      if (reachMonthly !== undefined) client.metrics.reachMonthly = Number(reachMonthly);
      if (engagementRate !== undefined) client.metrics.engagementRate = Number(engagementRate);
    }
    saveAgencyDB(db);
    res.json({ success: true, entry, monthlyStats: client.monthlyStats, client: sanitizeClientForPublic(client) });
  });
}
