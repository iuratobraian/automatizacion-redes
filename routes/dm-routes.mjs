// Publicar con bot, republicar y rondas/envíos de DMs
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import {
  readAgencyDB, saveAgencyDB, sanitizeClientForPublic, computeClientBotConfig, generateUniqueAiDmReply,
  saveAgencyDbChanges
} from '../agency-manager.mjs';
import { watchChild } from '../child-watchdog.mjs';
import { resolveClientBrowserConfig } from '../browser-profile-resolver.mjs';
import { resolveMetaConfig, sendInstagramReply } from '../meta-instagram-api.mjs';

export function mountDmRoutes(app, deps) {
  const {
    resetPostForRepublish, spawnPublisherBotForPost, controlOn, isApiOnlyClient, isIgBrowserBotsSuspended,
    __dirname, activeProcesses, appendLog, DM_ROUND_TIMEOUT_MS
  } = deps;

  app.post('/api/agency/admin/clients/:id/posts/:postId/publish-bot', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const post = (client.posts || []).find(p => p.id === req.params.postId);
    if (!post) return res.status(404).json({ success: false, error: 'Publicación no encontrada' });

    if (post.status === 'published') {
      resetPostForRepublish(client, post);
    }

    const spawned = spawnPublisherBotForPost(client, post);
    if (!spawned) {
      post.publishState = 'error';
      post.lastPublishError = post.lastPublishError || 'Ya hay un bot publicando este tipo de contenido o el publicador no está disponible.';
      saveAgencyDB(db);
      return res.status(409).json({
        success: false,
        error: post.lastPublishError,
        post
      });
    }
    saveAgencyDB(db);

    res.json({ success: true, post, pid: spawned?.pid || null, botType: spawned?.botType || `ig_publish_${post.type || 'feed'}`, via: spawned?.via || 'browser' });
  });

  app.post('/api/agency/admin/clients/:id/posts/:postId/republish', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const post = (client.posts || []).find(p => p.id === req.params.postId);
    if (!post) return res.status(404).json({ success: false, error: 'Publicación no encontrada' });

    const { mode = 'queue', scheduledAt, autoPublish } = req.body || {};
    resetPostForRepublish(client, post, { scheduledAt, autoPublish });

    if (mode === 'now') {
      saveAgencyDB(db);
      const spawned = spawnPublisherBotForPost(client, post);
      if (!spawned) {
        post.publishState = 'error';
        post.lastPublishError = post.lastPublishError || 'No se pudo iniciar la publicación; el post quedó en cola.';
        saveAgencyDB(db);
        return res.status(409).json({
          success: false,
          error: post.lastPublishError,
          post,
          client: sanitizeClientForPublic(client)
        });
      }
      saveAgencyDB(db);
      return res.json({
        success: true,
        post,
        pid: spawned?.pid || null,
        botType: spawned?.botType || `ig_publish_${post.type || 'feed'}`,
        via: spawned?.via || 'browser',
        client: sanitizeClientForPublic(client)
      });
    }

    saveAgencyDB(db);
    res.json({ success: true, post, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/admin/clients/:id/dms/send', async (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const { username, message, triggerLocalBot } = req.body || {};
    if (!username || !message) {
      return res.status(400).json({ success: false, error: 'username y message son requeridos.' });
    }
    const cleanUser = String(username).replace(/^@/, '').trim();
    const prevIncoming = (client.dms || []).find(d => d.direction === 'received' && String(d.username || '').replace(/^@/, '').toLowerCase() === cleanUser.toLowerCase() && d.igSenderId);
    const canReplyViaApi = Boolean(client.metaInstagram?.accessToken && prevIncoming?.igSenderId && controlOn('meta_api_dm_sync'));

    if (triggerLocalBot && !canReplyViaApi && !isApiOnlyClient(client) && isIgBrowserBotsSuspended('ig_browser_dms')) {
      return res.status(403).json({ success: false, error: 'Los envíos de DMs desde el navegador están deshabilitados en Control del Sistema.' });
    }

    let sentVia = 'manual';
    if (canReplyViaApi) {
      try {
        const metaCfg = resolveMetaConfig(db.settings);
        await sendInstagramReply({
          accessToken: client.metaInstagram.accessToken,
          igUserId: client.metaInstagram.igUserId || 'me',
          recipientId: prevIncoming.igSenderId,
          message: String(message),
          apiVersion: metaCfg.apiVersion
        });
        sentVia = 'meta_api';
      } catch (apiErr) {
        return res.status(502).json({ success: false, error: `Meta API no pudo enviar el DM: ${apiErr.message}` });
      }
    }

    const dm = {
      id: `dm_${Date.now().toString(36)}`,
      direction: 'sent',
      username: cleanUser,
      message: String(message),
      timestamp: new Date().toISOString(),
      status: 'sent',
      via: sentVia
    };
    client.dms = Array.isArray(client.dms) ? client.dms : [];
    client.dms.unshift(dm);
    client.metrics = client.metrics || {};
    client.metrics.dmsSent = (client.metrics.dmsSent || 0) + 1;
    saveAgencyDB(db);

    if (!canReplyViaApi && triggerLocalBot && !isApiOnlyClient(client) && !isIgBrowserBotsSuspended('ig_browser_dms')) {
      const cfg = resolveClientBrowserConfig(client);
      if (!fs.existsSync(cfg.profileDir)) fs.mkdirSync(cfg.profileDir, { recursive: true });
      const key = `${client.id}:ig_dm`;
      const child = spawn('node', [
        path.join(__dirname, 'ig-dm.mjs'),
        `--user=${dm.username}`,
        `--message=${dm.message}`,
        `--account=${client.igHandle}`,
        `--client-id=${client.id}`,
        `--profile-dir=${cfg.profileDir}`,
        `--session-file=${cfg.sessionFile}`,
        ...(cfg.profileName ? [`--profile-name=${cfg.profileName}`] : []),
        ...(cfg.executablePath ? [`--executable-path=${cfg.executablePath}`] : [])
      ], { cwd: __dirname, env: { ...process.env, IG_ACCOUNT: client.igHandle } });
      const procInfo = { pid: child.pid, status: 'running', startedAt: new Date().toISOString(), logs: [`📨 Enviando DM a @${dm.username} desde @${client.igHandle}...`] };
      activeProcesses.set(key, procInfo);
      child.stdout.on('data', d => appendLog(key, d.toString().trim()));
      child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
      child.on('close', code => {
        procInfo.status = code === 0 ? 'completed' : 'error';
        appendLog(key, `DM finalizado con código ${code}`);
      });
    }

    res.json({ success: true, dm });
  });

  // ── RONDAS DE BOT DM + BANDEJA DE ENTRADA + RESPUESTA IA ───────────────
  // Clientes con una ronda en preparación (la IA escribe los borradores antes de lanzar el bot).
  const dmRoundsPreparing = new Set();
  app.post('/api/agency/admin/clients/:id/dms/round', async (req, res) => {
    const db = readAgencyDB();
    const baseDb = structuredClone(db); // al guardar se aplican solo los cambios de esta ronda (la IA tarda)
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const bots = computeClientBotConfig(client);
    if (!bots.dmRound) {
      return res.status(403).json({ success: false, error: 'La Ronda de DM está deshabilitada para esta cuenta.' });
    }
    if (isIgBrowserBotsSuspended('ig_browser_dms') && !isApiOnlyClient(client)) {
      return res.status(403).json({ success: false, error: 'La Ronda de DM por navegador está suspendida en Control del Sistema.' });
    }
    // Una ronda por cuenta: dos clics (o un clic durante la ronda automática) lanzaban dos bots sobre la misma
    // respuesta en cola y el DM salía dos veces.
    if (dmRoundsPreparing.has(client.id) || activeProcesses.get(`${client.id}:dm_monitor`)?.status === 'running') {
      return res.status(409).json({ success: false, error: 'Ya hay una ronda de DM corriendo para esta cuenta. Esperá a que termine.' });
    }
    dmRoundsPreparing.add(client.id);
    try {

    const now = new Date().toISOString();
    const roundId = `rnd_${Date.now().toString(36)}`;
    let queuedCount = 0;
    let draftedCount = 0;

    const excludedSet = new Set(
      (Array.isArray(client.dmExcludedUsers) ? client.dmExcludedUsers : [])
        .map(u => String(u || '').toLowerCase().replace(/^@+/, '').trim())
        .filter(Boolean)
    );

    // 1. Marcar respuestas en cola (queued_reply) consolidando 1 por usuario para que dm-monitor.mjs no envíe múltiples mensajes al mismo usuario
    const queuedUsers = new Map();
    for (const dm of client.dms || []) {
      const uKey = String(dm.username || '').toLowerCase().replace(/^@+/, '');
      if (excludedSet.has(uKey)) continue;
      if (dm.direction === 'received' && dm.status === 'queued_reply' && dm.aiSuggestedReply) {
        const prev = queuedUsers.get(uKey);
        if (!prev) {
          queuedUsers.set(uKey, dm);
          dm.roundId = roundId;
          queuedCount++;
        } else {
          const prevTs = Date.parse(prev.timestamp || prev.receivedAt || 0) || 0;
          const curTs = Date.parse(dm.timestamp || dm.receivedAt || 0) || 0;
          if (curTs >= prevTs) {
            prev.status = 'ai_drafted';
            dm.roundId = roundId;
            queuedUsers.set(uKey, dm);
          } else {
            dm.status = 'ai_drafted';
          }
        }
      }
    }

    // 2. Generar respuesta IA automática variada (anti-spam) agrupada por usuario para DMs entrantes sin borrador
    const recentReplies = (client.dms || [])
      .filter(d => d.direction === 'sent' || d.status === 'auto_replied' || d.status === 'replied' || d.aiSuggestedReply)
      .map(d => d.aiSuggestedReply || d.message)
      .filter(Boolean)
      .slice(-15);

    const pendingByUser = new Map();
    for (const dm of client.dms || []) {
      const uKey = String(dm.username || '').toLowerCase().replace(/^@+/, '');
      if (!uKey || excludedSet.has(uKey) || queuedUsers.has(uKey)) continue;
      if (dm.direction === 'received' && (dm.status === 'unread' || !dm.aiSuggestedReply) && dm.status !== 'replied' && dm.status !== 'auto_replied' && dm.status !== 'queued_reply' && dm.status !== 'filtered_manual') {
        if (!pendingByUser.has(uKey)) pendingByUser.set(uKey, []);
        pendingByUser.get(uKey).push(dm);
      }
    }

    for (const [uKey, userDms] of pendingByUser.entries()) {
      userDms.sort((a, b) => (Date.parse(a.timestamp || a.receivedAt || 0) || 0) - (Date.parse(b.timestamp || b.receivedAt || 0) || 0));
      const latestDm = userDms[userDms.length - 1];
      const combinedText = userDms.map(d => d.message).filter(Boolean).join(' | ').slice(0, 900);
      const reply = await generateUniqueAiDmReply({
        client,
        incomingText: combinedText || latestDm.message,
        senderUsername: latestDm.username,
        recentReplies
      });
      if (reply) recentReplies.push(reply);
      for (const d of userDms) {
        d.aiSuggestedReply = reply;
        d.status = d === latestDm ? (reply ? 'queued_reply' : 'ai_drafted') : 'ai_drafted';
      }
      if (reply) queuedUsers.set(uKey, latestDm);
      draftedCount++;
    }

    // Se guarda ANTES de lanzar el bot (que lee la base al arrancar), y solo con los cambios de esta ronda.
    saveAgencyDbChanges(baseDb, db);

    // 3. Lanzar script local dm-monitor.mjs para revisar bandeja real en IG y enviar respuestas en cola
    const key = `${client.id}:dm_monitor`;
    const dmScript = path.join(__dirname, 'dm-monitor.mjs');
    const cfg = resolveClientBrowserConfig(client);
    if (!fs.existsSync(cfg.profileDir)) fs.mkdirSync(cfg.profileDir, { recursive: true });
    let botPid = null;
    if (fs.existsSync(dmScript) && !isApiOnlyClient(client) && !isIgBrowserBotsSuspended('ig_browser_dms')) {
      const child = spawn(process.execPath, [
        dmScript,
        `--account=${client.igHandle}`,
        `--client-id=${client.id}`,
        `--profile-dir=${cfg.profileDir}`,
        `--session-file=${cfg.sessionFile}`,
        ...(cfg.profileName ? [`--profile-name=${cfg.profileName}`] : []),
        ...(cfg.executablePath ? [`--executable-path=${cfg.executablePath}`] : []),
        `--round=${roundId}`,
        '--once'
      ], {
        cwd: __dirname,
        env: { ...process.env, IG_ACCOUNT: client.igHandle }
      });
      botPid = child.pid;
      const procInfo = {
        pid: botPid,
        status: 'running',
        startedAt: now,
        logs: [`🔄 Ronda DM ${roundId} iniciada para @${client.igHandle} (${queuedCount} en cola por enviar, ${draftedCount} borradores IA)...`]
      };
      activeProcesses.set(key, procInfo);
      child.stdout.on('data', d => appendLog(key, d.toString().trim()));
      child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
      watchChild(child, {
        timeoutMs: DM_ROUND_TIMEOUT_MS,
        onTimeout: () => appendLog(key, `⏱️ La ronda DM superó ${Math.round(DM_ROUND_TIMEOUT_MS / 60_000)} min y se cortó.`),
        onError: error => { procInfo.status = 'error'; appendLog(key, `No se pudo lanzar la ronda DM: ${error.message}`); }
      });
      child.on('close', code => {
        procInfo.status = code === 0 ? 'completed' : 'error';
        appendLog(key, `Ronda DM finalizada con código ${code}`);
      });
    }

    res.json({ success: true, roundId, sentCount: queuedCount, draftedCount, botPid, dms: client.dms });
    } catch (error) {
      console.error('[DM-ROUND] Error preparando la ronda:', error?.message || error);
      if (!res.headersSent) res.status(500).json({ success: false, error: `No se pudo preparar la ronda de DM: ${error?.message || error}` });
    } finally {
      dmRoundsPreparing.delete(client.id);
    }
  });

  app.put('/api/agency/admin/clients/:id/dm-filters', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const list = Array.isArray(req.body?.excludedUsers)
      ? req.body.excludedUsers
      : String(req.body?.excludedUsers || '').split(/[\s,;]+/);
    client.dmExcludedUsers = [...new Set(
      list.map(u => String(u || '').toLowerCase().replace(/^@+/, '').trim()).filter(Boolean)
    )];
    saveAgencyDB(db);
    res.json({ success: true, dmExcludedUsers: client.dmExcludedUsers, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/admin/clients/:id/dms/:dmId', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const dm = (client.dms || []).find(d => d.id === req.params.dmId);
    if (!dm) return res.status(404).json({ success: false, error: 'DM no encontrado' });

    client.metrics = client.metrics || {};
    if (req.body.aiSuggestedReply !== undefined) dm.aiSuggestedReply = String(req.body.aiSuggestedReply);
    if (req.body.replyText !== undefined) {
      dm.replyText = String(req.body.replyText).slice(0, 1000);
      dm.repliedAt = new Date().toISOString();
    }
    if (req.body.status) dm.status = req.body.status;

    const unameLower = String(dm.username || '').toLowerCase().replace(/^@+/, '');
    if (req.body.status === 'queued_reply' && unameLower) {
      for (const other of client.dms || []) {
        if (other.id !== dm.id && other.direction === 'received' && other.status === 'queued_reply') {
          if (String(other.username || '').toLowerCase().replace(/^@+/, '') === unameLower) {
            other.status = 'ai_drafted';
          }
        }
      }
    }

    if (req.body.status === 'replied' || req.body.status === 'auto_replied') {
      if (unameLower) {
        for (const other of client.dms || []) {
          if (other.id !== dm.id && other.direction === 'received' && (other.status === 'queued_reply' || other.status === 'unread' || other.status === 'ai_drafted')) {
            if (String(other.username || '').toLowerCase().replace(/^@+/, '') === unameLower) {
              other.status = req.body.status;
              if (dm.replyText) other.replyText = other.replyText || dm.replyText;
              other.repliedAt = other.repliedAt || dm.repliedAt || new Date().toISOString();
            }
          }
        }
      }
      if (dm.replyText) {
        const alreadySent = (client.dms || []).some(d => d.direction === 'sent' && String(d.username || '').toLowerCase().replace(/^@+/, '') === unameLower && d.message === dm.replyText);
        if (!alreadySent) {
          client.dms.unshift({
            id: `dm_${Date.now().toString(36)}_sent`,
            direction: 'sent',
            username: dm.username,
            message: dm.replyText,
            timestamp: new Date().toISOString(),
            status: 'sent'
          });
          client.metrics.dmsSent = (client.metrics.dmsSent || 0) + 1;
        }
      }
    }

    if (req.body.saleGenerated !== undefined) {
      dm.saleGenerated = Boolean(req.body.saleGenerated);
      if (req.body.saleAmountUSD !== undefined) dm.saleAmountUSD = Math.max(0, Number(req.body.saleAmountUSD) || 0);
      dm.saleMarkedAt = dm.saleGenerated ? new Date().toISOString() : null;
      client.metrics.dmSalesCount = (client.dms || []).filter(d => d.saleGenerated).length;
      client.metrics.dmSalesRevenueUSD = (client.dms || []).reduce((acc, d) => acc + (d.saleGenerated ? (Number(d.saleAmountUSD) || 0) : 0), 0);
    }

    saveAgencyDB(db);
    res.json({ success: true, dm, client: sanitizeClientForPublic(client) });
  });
  return { dmRoundsPreparing };
}
