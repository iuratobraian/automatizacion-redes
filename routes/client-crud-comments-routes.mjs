// Admin: alta/baja/edición de clientes, kit de marca y rondas de comentarios
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import {
  authenticateClient, readAgencyDB, saveAgencyDB, createClientFromQuote, sanitizeClientForPublic,
  computeClientEnabledPanels, computeClientBotConfig, generateUniqueAiDmReply, saveAgencyDbChanges
} from '../agency-manager.mjs';
import { watchChild } from '../child-watchdog.mjs';
import { resolveClientBrowserConfig } from '../browser-profile-resolver.mjs';

export function mountClientCrudCommentsRoutes(app, deps) {
  const {
    collectRobustClientInstagramStats, activeProcesses, activeBrowsers, normalizeCleanIgHandle,
    runAutoMetaOnboarding, isIgBrowserBotsSuspended, isApiOnlyClient, __dirname, appendLog,
    DM_ROUND_TIMEOUT_MS, getClientTokenFromReq
  } = deps;

  // ── ESTADÍSTICAS DIARIAS (BOT SCRAPER + CRM) ────────────────────────────
  app.post('/api/agency/admin/clients/:id/stats/collect', async (req, res) => {
    try {
      const result = await collectRobustClientInstagramStats(req.params.id, { preferComposio: false });
      res.json({ success: true, ...result });
    } catch (err) {
      res.status(err.message === 'Cliente no encontrado' ? 404 : 500).json({ success: false, error: err.message });
    }
  });

  // Permite que el cliente actualice sus métricas desde su propio panel vía Bot Scraper + CRM
  app.post('/api/agency/client/stats/refresh', authenticateClient, async (req, res) => {
    try {
      const result = await collectRobustClientInstagramStats(req.client.id, { preferComposio: false });
      res.json({ success: true, ...result });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ── GESTIÓN DE REDES, FACTURACIÓN Y ALTA DE CLIENTES ───────────────────
  // Eliminar un cliente/cuenta. Queda anotado en deletedClientIds para que la sincronización
  // con la nube no lo vuelva a traer. Los archivos (perfil de navegador, subidas) no se borran.
  app.delete('/api/agency/admin/clients/:id', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    for (const [key, proc] of activeProcesses) {
      if (key.startsWith(`${client.id}:`) && proc?.pid && proc.status === 'running') {
        try { process.kill(proc.pid, 'SIGTERM'); } catch {}
      }
    }
    activeBrowsers.delete(client.id);
    db.clients = db.clients.filter(c => c.id !== client.id);
    db.deletedClientIds = [...new Set([...(db.deletedClientIds || []), client.id])];
    if (db.settings?.agencyAccountClientId === client.id) db.settings.agencyAccountClientId = '';
    saveAgencyDB(db);
    res.json({ success: true, deletedId: client.id, message: `Cuenta @${client.igHandle || client.businessName} eliminada.` });
  });

  app.post('/api/agency/admin/clients', (req, res) => {
    try {
      const payload = req.body || {};
      if (!payload.businessName || !payload.email || String(payload.password || '').length < 12) {
        return res.status(400).json({ success: false, error: 'businessName, email y una contraseña de al menos 12 caracteres son requeridos.' });
      }
      const created = createClientFromQuote({ ...payload, acceptImmediately: true });
      if (created?.client?.id && normalizeCleanIgHandle(created.client.igHandle || '')) {
        setImmediate(() => {
          runAutoMetaOnboarding(created.client.id).catch(e => console.warn('[META-ONBOARD]', e.message));
        });
      }
      res.json({ success: true, ...created });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.put('/api/agency/admin/clients/:id/social-accounts', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const { socialAccounts, igHandle, storyAutoOverlays } = req.body || {};
    const prevHandle = String(client.igHandle || '').replace(/^@+/, '').trim();
    if (igHandle !== undefined) client.igHandle = String(igHandle).replace(/^@+/, '').trim();
    if (typeof storyAutoOverlays === 'boolean') client.storyAutoOverlays = storyAutoOverlays;
    if (socialAccounts && typeof socialAccounts === 'object') {
      client.socialAccounts = { ...(client.socialAccounts || {}), ...socialAccounts };
      if (igHandle === undefined && socialAccounts.instagram?.handle !== undefined) {
        client.igHandle = String(socialAccounts.instagram.handle).replace(/^@+/, '').trim();
      }
      if (client.socialAccounts.instagram && typeof client.socialAccounts.instagram === 'object') {
        client.socialAccounts.instagram = { ...client.socialAccounts.instagram, handle: client.igHandle || '' };
      }
    }
    const nextHandle = String(client.igHandle || '').replace(/^@+/, '').trim();
    const handleChanged = Boolean(nextHandle && nextHandle.toLowerCase() !== prevHandle.toLowerCase());
    if (handleChanged) {
      client.sessionFile = `instagram_auth_${nextHandle}.json`;
      const testerHandle = String(client.metaTester?.handle || '').replace(/^@+/, '').trim().toLowerCase();
      if (client.metaTester && (!testerHandle || testerHandle !== nextHandle.toLowerCase())) {
        delete client.metaTester;
      }
      const metaUser = String(client.metaInstagram?.username || client.metaInstagramUsername || '').replace(/^@+/, '').trim().toLowerCase();
      if ((client.metaInstagram || client.metaInstagramConnected) && metaUser && metaUser !== nextHandle.toLowerCase()) {
        delete client.metaInstagram;
        delete client.metaInstagramUsername;
        delete client.metaInstagramId;
        delete client.metaInstagramExpiresAt;
        client.metaInstagramConnected = false;
        client.metaInstagramDisconnectedAt = new Date().toISOString();
      }
    }
    client.socialAccountsUpdatedAt = new Date().toISOString();
    saveAgencyDB(db);
    if (handleChanged) {
      setImmediate(() => {
        runAutoMetaOnboarding(client.id).catch(e => console.warn('[META-ONBOARD]', e.message));
      });
    }
    res.json({ success: true, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/admin/clients/:id/profile', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const { businessName, name, planName, accountType, category, niche, brandTone, targetAudience, aiContentBrief, requireApproval } = req.body || {};
    if (businessName !== undefined) {
      const cleanBiz = String(businessName).trim().slice(0, 80);
      if (cleanBiz) client.businessName = cleanBiz;
    }
    if (name !== undefined) {
      const cleanName = String(name).trim().slice(0, 80);
      if (cleanName) client.name = cleanName;
    }
    if (planName !== undefined) {
      const cleanPlan = String(planName).trim().slice(0, 60);
      client.plan = client.plan && typeof client.plan === 'object' ? { ...client.plan } : {};
      if (cleanPlan) client.plan.name = cleanPlan;
      else delete client.plan.name;
    }
    if (accountType === 'personal' || accountType === 'business') client.accountType = accountType;
    if (category !== undefined) client.category = String(category).trim().slice(0, 80);
    if (niche !== undefined) client.niche = String(niche).trim().slice(0, 120);
    if (brandTone !== undefined) client.brandTone = String(brandTone).trim().slice(0, 240);
    if (targetAudience !== undefined) client.targetAudience = String(targetAudience).trim().slice(0, 240);
    if (aiContentBrief !== undefined) client.aiContentBrief = String(aiContentBrief).trim().slice(0, 1000);
    if (requireApproval !== undefined) client.requireApproval = Boolean(requireApproval);
    client.profileUpdatedAt = new Date().toISOString();
    saveAgencyDB(db);
    res.json({ success: true, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/admin/clients/:id/billing', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const { startDate, dueDate, amountDueUSD, paymentStatus, paymentMethod, contractedSummary } = req.body || {};
    client.billing = client.billing || {};
    if (startDate !== undefined) client.billing.startDate = startDate;
    if (dueDate !== undefined) {
      client.billing.dueDate = dueDate;
      client.billing.nextBillingDate = dueDate;
    }
    if (amountDueUSD !== undefined) client.billing.amountDueUSD = Number(amountDueUSD);
    if (paymentStatus !== undefined) {
      client.billing.paymentStatus = paymentStatus;
      if (paymentStatus === 'paid') client.billing.lastPaymentAt = new Date().toISOString();
    }
    if (paymentMethod !== undefined) client.billing.paymentMethod = paymentMethod;
    if (contractedSummary !== undefined) client.billing.contractedSummary = contractedSummary;

    saveAgencyDB(db);
    res.json({ success: true, billing: client.billing });
  });

  app.get('/api/agency/admin/clients/:id/brand-kit', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    res.json({ success: true, brandKit: client.brandKit && typeof client.brandKit === 'object' ? client.brandKit : {} });
  });

  app.put('/api/agency/admin/clients/:id/brand-kit', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const raw = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const clean = {};
    for (const [k, v] of Object.entries(raw)) {
      if (k === '_logo' || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      if (typeof v === 'string') clean[k] = v.slice(0, 2000);
      else if (typeof v === 'number' || typeof v === 'boolean' || v === null) clean[k] = v;
    }
    clean.updatedAt = new Date().toISOString();
    client.brandKit = { ...(client.brandKit && typeof client.brandKit === 'object' ? client.brandKit : {}), ...clean };
    saveAgencyDB(db);
    res.json({ success: true, brandKit: client.brandKit });
  });

  const commentRoundsPreparing = new Set();
  app.post('/api/agency/admin/clients/:id/comments/round', async (req, res) => {
    const db = readAgencyDB();
    const baseDb = structuredClone(db); // al guardar se aplican solo los cambios de esta ronda (la IA tarda)
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const ep = computeClientEnabledPanels(client);
    const bots = computeClientBotConfig(client);
    if (!ep.comments && !bots.commentsRound) {
      return res.status(403).json({ success: false, error: 'La Ronda de Comentarios no está habilitada para este cliente.' });
    }
    if (!bots.commentsRound) {
      return res.status(403).json({ success: false, error: 'La Ronda de Comentarios está deshabilitada para esta cuenta.' });
    }
    if (isIgBrowserBotsSuspended('ig_browser_comments') && !isApiOnlyClient(client)) {
      return res.status(403).json({ success: false, error: 'La Ronda de Comentarios por navegador está suspendida en Control del Sistema.' });
    }
    // Una ronda por cuenta: dos a la vez publicaban dos veces la misma respuesta en cola.
    if (commentRoundsPreparing.has(client.id) || activeProcesses.get(`${client.id}:ig_comments`)?.status === 'running') {
      return res.status(409).json({ success: false, error: 'Ya hay una ronda de comentarios corriendo para esta cuenta. Esperá a que termine.' });
    }
    commentRoundsPreparing.add(client.id);
    try {

    const now = new Date().toISOString();
    const roundId = `crnd_${Date.now().toString(36)}`;
    client.comments = Array.isArray(client.comments) ? client.comments : [];

    // Generar borrador IA para comentarios pendientes sin sugerencia
    let draftedCount = 0;
    const recentReplies = client.comments
      .filter(c => c.reply || c.aiSuggestedReply)
      .map(c => c.reply || c.aiSuggestedReply)
      .slice(-10);

    for (const com of client.comments) {
      if ((com.status === 'pending' || !com.status) && !com.aiSuggestedReply && !com.reply) {
        try {
          const reply = await generateUniqueAiDmReply({
            client,
            incomingText: com.text,
            senderUsername: com.username,
            recentReplies
          });
          if (reply) {
            com.aiSuggestedReply = reply;
            recentReplies.push(reply);
            draftedCount++;
          }
        } catch {}
      }
    }

    // Se guarda ANTES de lanzar el bot (que lee la base al arrancar), y solo con los cambios de esta ronda.
    saveAgencyDbChanges(baseDb, db);

    const key = `${client.id}:ig_comments`;
    const commentsScript = path.join(__dirname, 'ig-comments-bot.mjs');
    const cfg = resolveClientBrowserConfig(client);
    if (!fs.existsSync(cfg.profileDir)) fs.mkdirSync(cfg.profileDir, { recursive: true });
    let botPid = null;
    if (fs.existsSync(commentsScript) && client.igHandle && !isApiOnlyClient(client) && !isIgBrowserBotsSuspended('ig_browser_comments')) {
      const child = spawn(process.execPath, [
        commentsScript,
        `--account=${client.igHandle}`,
        `--client-id=${client.id}`,
        `--profile-dir=${cfg.profileDir}`,
        `--session-file=${cfg.sessionFile}`,
        ...(cfg.profileName ? [`--profile-name=${cfg.profileName}`] : []),
        ...(cfg.executablePath ? [`--executable-path=${cfg.executablePath}`] : []),
        `--round=${roundId}`,
        '--headless'
      ], {
        cwd: __dirname,
        env: { ...process.env, IG_ACCOUNT: client.igHandle }
      });
      botPid = child.pid;
      const procInfo = {
        pid: botPid,
        status: 'running',
        startedAt: now,
        logs: [`💭 Ronda Comentarios ${roundId} iniciada para @${client.igHandle} (${draftedCount} borradores IA)...`]
      };
      activeProcesses.set(key, procInfo);
      child.stdout.on('data', d => appendLog(key, d.toString().trim()));
      child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
      watchChild(child, {
        timeoutMs: DM_ROUND_TIMEOUT_MS,
        onTimeout: () => appendLog(key, `⏱️ La ronda de comentarios superó ${Math.round(DM_ROUND_TIMEOUT_MS / 60_000)} min y se cortó.`),
        onError: error => { procInfo.status = 'error'; appendLog(key, `No se pudo lanzar la ronda de comentarios: ${error.message}`); }
      });
      child.on('close', code => {
        procInfo.status = code === 0 ? 'completed' : 'error';
        appendLog(key, `Ronda Comentarios finalizada con código ${code}`);
      });
    }

    res.json({
      success: true,
      roundId,
      draftedCount,
      botPid,
      comments: client.comments,
      commentRounds: client.commentRounds || []
    });
    } catch (error) {
      console.error('[COMMENTS-ROUND] Error preparando la ronda:', error?.message || error);
      if (!res.headersSent) res.status(500).json({ success: false, error: `No se pudo preparar la ronda de comentarios: ${error?.message || error}` });
    } finally {
      commentRoundsPreparing.delete(client.id);
    }
  });

  app.post('/api/agency/admin/clients/:id/comments/reply', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const ep = computeClientEnabledPanels(client);
    if (!ep.comments) {
      return res.status(403).json({ success: false, error: 'El servicio de Comentarios no está habilitado para este cliente.' });
    }

    const { commentId, reply, status } = req.body || {};
    const com = (client.comments || []).find(c => c.id === commentId);
    if (!com) return res.status(404).json({ success: false, error: 'Comentario no encontrado' });

    const nowIso = new Date().toISOString();
    com.reply = String(reply ?? com.reply ?? '').slice(0, 1000);
    com.status = status || 'replied';
    com.repliedAt = nowIso;
    com.repliedBy = 'admin';
    com.history = Array.isArray(com.history) ? com.history : [];
    com.history.push({ action: com.status, text: com.reply, by: 'admin', at: nowIso });
    if (com.status === 'replied') {
      client.metrics = client.metrics || {};
      client.metrics.commentsReplied = (client.metrics.commentsReplied || 0) + 1;
    }
    saveAgencyDB(db);
    res.json({ success: true, comment: com, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/admin/clients/:id/comments/:commentId', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const com = (client.comments || []).find(c => c.id === req.params.commentId);
    if (!com) return res.status(404).json({ success: false, error: 'Comentario no encontrado' });

    const nowIso = new Date().toISOString();
    if (req.body.aiSuggestedReply !== undefined) com.aiSuggestedReply = String(req.body.aiSuggestedReply).slice(0, 1000);
    if (req.body.reply !== undefined) {
      com.reply = String(req.body.reply).slice(0, 1000);
      com.repliedAt = nowIso;
    }
    if (req.body.status) com.status = String(req.body.status);
    com.history = Array.isArray(com.history) ? com.history : [];
    com.history.push({ action: com.status || 'updated', text: com.reply || com.aiSuggestedReply || '', by: 'admin', at: nowIso });
    saveAgencyDB(db);
    res.json({ success: true, comment: com, client: sanitizeClientForPublic(client) });
  });

  app.delete('/api/agency/admin/clients/:id/comments/:commentId', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const before = (client.comments || []).length;
    client.comments = (client.comments || []).filter(c => c.id !== req.params.commentId);
    if (client.comments.length === before) return res.status(404).json({ success: false, error: 'Comentario no encontrado' });
    saveAgencyDB(db);
    res.json({ success: true, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/client/comments/:commentId/queue-reply', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const ep = computeClientEnabledPanels(client);
    if (!ep.comments) return res.status(403).json({ success: false, error: 'Servicio de Comentarios no habilitado.' });

    const com = (client.comments || []).find(c => c.id === req.params.commentId);
    if (!com) return res.status(404).json({ success: false, error: 'Comentario no encontrado' });

    const text = String(req.body?.replyText || com.aiSuggestedReply || com.reply || '').trim().slice(0, 1000);
    if (!text) return res.status(400).json({ success: false, error: 'Escribí una respuesta antes de enviar.' });
    const nowIso = new Date().toISOString();
    com.aiSuggestedReply = text;
    com.reply = text;
    com.status = 'queued_reply';
    com.queuedByClientAt = nowIso;
    com.history = Array.isArray(com.history) ? com.history : [];
    com.history.push({ action: 'queued_reply', text, by: 'client', at: nowIso });
    saveAgencyDB(db);
    res.json({ success: true, comment: com, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/client/comments/:commentId/ignore', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const ep = computeClientEnabledPanels(client);
    if (!ep.comments) return res.status(403).json({ success: false, error: 'Servicio de Comentarios no habilitado.' });

    const com = (client.comments || []).find(c => c.id === req.params.commentId);
    if (!com) return res.status(404).json({ success: false, error: 'Comentario no encontrado' });

    const nowIso = new Date().toISOString();
    com.status = 'ignored';
    com.history = Array.isArray(com.history) ? com.history : [];
    com.history.push({ action: 'ignored', text: '', by: 'client', at: nowIso });
    saveAgencyDB(db);
    res.json({ success: true, comment: com, client: sanitizeClientForPublic(client) });
  });
  return { commentRoundsPreparing };
}
