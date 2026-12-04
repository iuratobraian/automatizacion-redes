import express from 'express';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import {
  PRICING_CONFIG,
  EXTRAS_CATALOG,
  CLIENT_UPLOADS_DIR,
  BROWSER_PROFILES_DIR,
  DATA_DIR,
  calculateQuotePrice,
  readAgencyDB,
  saveAgencyDB,
  sanitizeClientForPublic,
  createClientFromQuote,
  authenticateClient,
  getClientByToken,
  addAdminNotification,
  saveClientUploadFile,
  uploadBase64ToCloudinary
} from './agency-manager.mjs';
import { scoreHook, lintCaption, humanizeText, generateBeatSheet } from './instagram-agent-bridge.mjs';
import { AURORA_ROOT } from './aurora-social-bridge.mjs';
import { scrapeInstagramAccount } from './instagram-account-scraper.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Registro en memoria de procesos locales (bots y perfiles de navegador por cliente)
const activeProcesses = new Map(); // key: `${clientId}:${botType}` -> { pid, status, startedAt, logs: [] }
const activeBrowsers = new Map();  // key: clientId -> { status, startedAt }
const activeScrapes = new Set();

function appendLog(key, line) {
  const proc = activeProcesses.get(key);
  if (!proc) return;
  const entry = `[${new Date().toLocaleTimeString()}] ${line}`;
  proc.logs.push(entry);
  if (proc.logs.length > 80) proc.logs.shift();
}

function getClientTokenFromReq(req) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return req.headers['x-client-token'] || req.query.token || '';
}

export function mountAgencyRoutes(app, orchestrator) {
  const agencyPublicDir = path.join(__dirname, 'public', 'agency');
  if (!fs.existsSync(agencyPublicDir)) fs.mkdirSync(agencyPublicDir, { recursive: true });

  // Permitir que la web en Vercel (HTTPS) se conecte directo al puente local (http://localhost:5680)
  app.use((req, res, next) => {
    if (req.headers['access-control-request-private-network']) {
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
    }
    next();
  });

  app.get('/api/agency/bridge/status', (req, res) => {
    res.json({
      success: true,
      connected: true,
      mode: 'local-pc',
      port: 5680,
      botsAvailable: true,
      activeBrowsers: activeBrowsers.size,
      activeBots: Array.from(activeProcesses.entries()).filter(([, v]) => v.status === 'running').length
    });
  });

  app.get('/api/agency/sync/export', (req, res) => {
    const db = readAgencyDB();
    res.json({ success: true, db });
  });

  app.post('/api/agency/sync/import', (req, res) => {
    if (!req.body?.db || !Array.isArray(req.body.db.clients)) {
      return res.status(400).json({ success: false, error: 'Invalid sync payload' });
    }
    saveAgencyDB(req.body.db);
    res.json({ success: true, clientsCount: req.body.db.clients.length });
  });

  // Servir archivos estáticos del portal y subidas de clientes
  app.use('/agency-assets', express.static(agencyPublicDir));
  app.use('/agency-uploads', express.static(CLIENT_UPLOADS_DIR));

  // Rutas HTML limpias
  app.get('/agency', (req, res) => {
    res.sendFile(path.join(agencyPublicDir, 'index.html'));
  });
  app.get('/portal', (req, res) => {
    res.sendFile(path.join(agencyPublicDir, 'index.html'));
  });
  app.get('/client', (req, res) => {
    res.sendFile(path.join(agencyPublicDir, 'client.html'));
  });
  app.get('/admin', (req, res) => {
    res.sendFile(path.join(agencyPublicDir, 'admin.html'));
  });

  // ── 1. PUBLIC PORTAL & QUOTES ──────────────────────────────────────────
  app.get('/api/agency/pricing-config', (req, res) => {
    res.json({ success: true, config: PRICING_CONFIG });
  });

  app.post('/api/agency/quotes/calculate', (req, res) => {
    const pricing = calculateQuotePrice(req.body || {});
    res.json({ success: true, pricing });
  });

  app.post('/api/agency/quotes', (req, res) => {
    try {
      const payload = req.body || {};
      if (!payload.email || !payload.businessName) {
        return res.status(400).json({ success: false, error: 'Email and businessName are required.' });
      }
      if (payload.acceptImmediately === false) {
        const db = readAgencyDB();
        const pricing = calculateQuotePrice(payload.plan || {});
        const quote = {
          id: `quo_${Date.now().toString(36)}`,
          businessName: payload.businessName,
          email: payload.email,
          igHandle: payload.igHandle || '',
          pricing,
          status: 'pending',
          createdAt: new Date().toISOString()
        };
        db.quotes.unshift(quote);
        addAdminNotification(db, {
          clientId: null,
          clientName: payload.businessName,
          type: 'new_quote',
          message: `Nueva solicitud de presupuesto de ${payload.businessName} (US$ ${pricing.totalUSD}/mes).`
        });
        saveAgencyDB(db);
        return res.json({ success: true, quote, pricing });
      }

      // Aceptación inmediata: crea usuario, perfil aislado y objetivos
      const result = createClientFromQuote(payload);
      return res.json({ success: true, ...result });
    } catch (err) {
      console.error('[AGENCY] Error en /api/agency/quotes:', err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ── 2. CLIENT AUTH & PANEL ─────────────────────────────────────────────
  app.post('/api/agency/auth/login', (req, res) => {
    const { email, password } = req.body || {};
    const auth = authenticateClient(email, password);
    if (!auth) {
      return res.status(401).json({ success: false, error: 'Credenciales inválidas / Credenciais inválidas' });
    }
    res.json({ success: true, ...auth });
  });

  app.get('/api/agency/client/me', (req, res) => {
    const token = getClientTokenFromReq(req);
    const client = getClientByToken(token);
    if (!client) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }
    res.json({ success: true, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/client/account', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const { igHandle, niche, brandTone, targetAudience, accessNotes } = req.body || {};
    if (igHandle) {
      client.igHandle = String(igHandle).replace(/^@/, '').replace(/[^a-zA-Z0-9._-]/g, '').toLowerCase();
      client.sessionFile = `instagram_auth_${client.igHandle}.json`;
    }
    if (niche !== undefined) client.niche = String(niche);
    if (brandTone !== undefined) client.brandTone = String(brandTone);
    if (targetAudience !== undefined) client.targetAudience = String(targetAudience);
    if (accessNotes !== undefined) client.accessNotes = String(accessNotes);

    addAdminNotification(db, {
      clientId: client.id,
      clientName: client.businessName,
      type: 'credentials_updated',
      message: `${client.businessName} (@${client.igHandle}) actualizó los datos de su cuenta para conexión.`
    });

    saveAgencyDB(db);
    res.json({ success: true, client: sanitizeClientForPublic(client) });
  });

  app.get('/api/agency/extras', (req, res) => {
    res.json({ success: true, extras: EXTRAS_CATALOG });
  });

  app.post('/api/agency/client/extras', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const { extraId } = req.body || {};
    const item = EXTRAS_CATALOG.find(e => e.id === extraId);
    if (!item) return res.status(404).json({ success: false, error: 'Extra no encontrado' });

    if (!Array.isArray(client.extras)) client.extras = [];
    const added = {
      id: `ext_${Date.now().toString(36)}`,
      extraId: item.id,
      title: item.title,
      priceUSD: item.priceUSD,
      addedAt: new Date().toISOString()
    };
    client.extras.unshift(added);
    client.plan.monthlyPriceUSD = (Number(client.plan.monthlyPriceUSD) || 0) + item.priceUSD;

    addAdminNotification(db, {
      clientId: client.id,
      clientName: client.businessName,
      type: 'extra_purchased',
      message: `💎 ${client.businessName} (@${client.igHandle}) sumó el extra "${item.title}" (+US$ ${item.priceUSD}/mes).`
    });

    saveAgencyDB(db);
    res.json({ success: true, extra: added, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/client/content-requests', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const { topic, format, description, styleReference } = req.body || {};
    if (!topic || !description) {
      return res.status(400).json({ success: false, error: 'Indicá el tema y qué buscás comunicar.' });
    }

    if (!Array.isArray(client.contentRequests)) client.contentRequests = [];
    const reqItem = {
      id: `creq_${Date.now().toString(36)}`,
      topic: String(topic).slice(0, 140),
      format: format || 'reel',
      description: String(description).slice(0, 800),
      styleReference: String(styleReference || '').slice(0, 200),
      status: 'pending',
      createdAt: new Date().toISOString()
    };
    client.contentRequests.unshift(reqItem);

    addAdminNotification(db, {
      clientId: client.id,
      clientName: client.businessName,
      type: 'content_request',
      message: `✨ ${client.businessName} (@${client.igHandle}) solicitó creación de ${reqItem.format.toUpperCase()}: "${reqItem.topic}".`
    });

    saveAgencyDB(db);
    res.json({ success: true, request: reqItem });
  });

  app.post('/api/agency/client/upload', async (req, res) => {
    try {
      const token = getClientTokenFromReq(req);
      const db = readAgencyDB();
      const client = db.clients.find(c => c.token === token);
      if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

      const { filename, base64Data, url, type, notes, processingMode } = req.body || {};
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
      const uploadItem = {
        id: `up_${Date.now().toString(36)}`,
        filename: finalName,
        url: finalUrl,
        provider,
        type: type || (finalName.match(/\.(mp4|mov|webm)$/i) ? 'video' : 'image'),
        processingMode: mode,
        notes: String(notes || '').slice(0, 500),
        status: 'pending',
        uploadedAt: new Date().toISOString()
      };

      client.uploads.unshift(uploadItem);
      const modeLabel = mode === 'edit' ? 'Para Editar' : 'Subir Tal Cual';
      addAdminNotification(db, {
        clientId: client.id,
        clientName: client.businessName,
        type: 'new_upload',
        message: `${client.businessName} (@${client.igHandle}) subió "${finalName}" (${modeLabel}) en Cloudinary.`
      });

      saveAgencyDB(db);
      res.json({ success: true, upload: uploadItem });
    } catch (err) {
      console.error('[AGENCY] Error en upload cliente:', err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ── 3. ADMIN PANEL: MULTI-CLIENT, NOTIFICATIONS & BOT ORCHESTRATION ────
  app.get('/api/agency/admin/overview', (req, res) => {
    const db = readAgencyDB();
    const clients = db.clients.map(c => {
      const sessionPath = path.join(DATA_DIR, c.sessionFile || `instagram_auth_${c.igHandle}.json`);
      const hasSessionFile = fs.existsSync(sessionPath);
      const hasProfileDir = c.browserProfileDir && fs.existsSync(c.browserProfileDir);
      return {
        ...sanitizeClientForPublic(c),
        hasSessionFile,
        hasProfileDir,
        browserActive: activeBrowsers.has(c.id)
      };
    });

    const bots = {};
    for (const [k, v] of activeProcesses.entries()) {
      bots[k] = { pid: v.pid, status: v.status, startedAt: v.startedAt, logs: v.logs.slice(-25) };
    }

    res.json({
      success: true,
      clients,
      notifications: db.notifications,
      unreadCount: db.notifications.filter(n => !n.read).length,
      bots,
      auroraAvailable: fs.existsSync(AURORA_ROOT)
    });
  });

  app.post('/api/agency/admin/clients/:id/instagram-scrape', async (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    if (!client.igHandle) return res.status(400).json({ success: false, error: 'Falta el usuario de Instagram del cliente.' });
    if (activeBrowsers.has(client.id) || activeScrapes.has(client.id)) {
      return res.status(409).json({ success: false, error: 'Cerrá el perfil de Instagram de este cliente antes de iniciar la recolección.' });
    }

    const profileDir = client.browserProfileDir || path.join(BROWSER_PROFILES_DIR, client.id);
    if (!fs.existsSync(profileDir)) fs.mkdirSync(profileDir, { recursive: true });
    activeScrapes.add(client.id);
    try {
      const snapshot = await scrapeInstagramAccount({ handle: client.igHandle, profileDir });
      const freshDb = readAgencyDB();
      const target = freshDb.clients.find(c => c.id === client.id);
      if (!target) return res.status(404).json({ success: false, error: 'El cliente ya no existe.' });
      target.instagramSnapshot = snapshot;
      saveAgencyDB(freshDb);
      return res.json({ success: true, snapshot });
    } catch (err) {
      const message = /timeout|net::|navigation/i.test(err.message)
        ? 'No se pudo cargar Instagram. Revisá la conexión y volvé a intentar.'
        : err.message;
      return res.status(502).json({ success: false, error: message });
    } finally {
      activeScrapes.delete(client.id);
    }
  });

  app.post('/api/agency/admin/notifications/read', (req, res) => {
    const db = readAgencyDB();
    const { id } = req.body || {};
    db.notifications.forEach(n => {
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
    if (metrics && typeof metrics === 'object') client.metrics = { ...client.metrics, ...metrics };
    if (status) client.status = status;

    saveAgencyDB(db);
    res.json({ success: true, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/admin/clients/:id/uploads/:uploadId', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const up = client.uploads.find(u => u.id === req.params.uploadId);
    if (!up) return res.status(404).json({ success: false, error: 'Upload no encontrado' });

    if (req.body.status) {
      up.status = req.body.status;
      if (req.body.status === 'used' || req.body.status === 'published') {
        up.usedAt = new Date().toISOString();
      }
    }
    if (req.body.adminNotes !== undefined) up.adminNotes = req.body.adminNotes;
    saveAgencyDB(db);
    res.json({ success: true, upload: up });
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

      const { topic, format = 'reel', brief = '' } = req.body || {};
      const targetTopic = String(topic || client.niche || client.businessName).replace(/^(REEL|FEED|STORY):\s*/i, '');
      const L = client.language === 'pt' ? 'pt' : client.language === 'en' ? 'en' : 'es';
      const HOOKS = {
        es: [`3 errores que se cometen con ${targetTopic} (y cómo evitarlos)`, `Lo que nadie te cuenta sobre ${targetTopic}`, `Si te interesa ${targetTopic}, mirá esto antes de decidir`, `Guardá esto: tu guía simple de ${targetTopic}`],
        pt: [`3 erros que se comete com ${targetTopic} (e como evitar)`, `O que ninguém te conta sobre ${targetTopic}`, `Se você se interessa por ${targetTopic}, veja isto antes de decidir`, `Salve isto: seu guia simples de ${targetTopic}`],
        en: [`3 mistakes people make with ${targetTopic} (and how to avoid them)`, `What nobody tells you about ${targetTopic}`, `If you care about ${targetTopic}, watch this before deciding`, `Save this: your simple guide to ${targetTopic}`]
      };
      const BODY = {
        es: `${brief ? brief + '\n\n' : ''}En ${client.businessName} cuidamos cada detalle para vos ✨`,
        pt: `${brief ? brief + '\n\n' : ''}Na ${client.businessName} cuidamos de cada detalhe para você ✨`,
        en: `${brief ? brief + '\n\n' : ''}At ${client.businessName} we care about every detail for you ✨`
      };
      const CTA = {
        es: '💬 Escribinos por DM y te asesoramos personalmente.',
        pt: '💬 Chame no DM e te atendemos pessoalmente.',
        en: '💬 DM us and we will guide you personally.'
      };
      const hooks = HOOKS[L];
      const bestHook = hooks[Math.floor(Math.random() * hooks.length)];
      const rawCaption = `${bestHook}\n\n${BODY[L]}\n\n${CTA[L]}`;

      let finalCaption = rawCaption;
      let hookScore = null;
      let captionLint = null;
      let beatSheet = null;

      try {
        const hum = await humanizeText(rawCaption);
        if (hum?.humanized) finalCaption = hum.humanized;
      } catch {}
      try {
        hookScore = await scoreHook(bestHook);
      } catch {}
      try {
        captionLint = await lintCaption(finalCaption);
      } catch {}
      try {
        if (format === 'reel') beatSheet = await generateBeatSheet(targetTopic, 30);
      } catch {}

      res.json({
        success: true,
        auroraEngine: fs.existsSync(AURORA_ROOT) ? 'Aurora OS + IG Agent Skill' : 'Karen CMO Engine',
        title: `${format.toUpperCase()}: ${targetTopic}`.slice(0, 80),
        hook: bestHook,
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

  app.post('/api/agency/admin/clients/:id/posts', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const { type, title, caption, mediaUrl, scheduledAt, publishNow, sourceUploadId, sourceRequestId } = req.body || {};
    const now = new Date().toISOString();
    const post = {
      id: `post_${Date.now().toString(36)}`,
      type: type || 'feed',
      title: title || 'Publicación',
      caption: caption || '',
      mediaUrl: mediaUrl || 'https://res.cloudinary.com/dpm4bnral/image/upload/v1796347541/mjnrwzeix6rkn7u5ljp1.jpg',
      scheduledAt: scheduledAt || now,
      publishedAt: publishNow ? now : null,
      status: publishNow ? 'published' : 'scheduled',
      likes: 0,
      comments: 0
    };

    client.posts.unshift(post);
    if (publishNow) {
      client.metrics.postsPublished = (client.metrics.postsPublished || 0) + 1;
      const postObj = client.objectives.find(o => o.unit === 'posts');
      if (postObj) postObj.current = (postObj.current || 0) + 1;
    }

    // Marcar imagen subida como ya utilizada si vino de un upload
    if (sourceUploadId) {
      const up = (client.uploads || []).find(u => u.id === sourceUploadId);
      if (up) {
        up.status = 'used';
        up.usedAt = now;
        up.usedInPostId = post.id;
      }
    }
    if (sourceRequestId) {
      const creq = (client.contentRequests || []).find(r => r.id === sourceRequestId);
      if (creq) creq.status = 'completed';
    }

    saveAgencyDB(db);

    // Si se solicita publicación real inmediata en la PC con el bot de IG
    let botTriggered = false;
    if (publishNow && req.body.triggerLocalBot) {
      const key = `${client.id}:ig_publish`;
      const child = spawn('node', [
        path.join(__dirname, 'ig-publisher.mjs'),
        `--type=${post.type}`,
        `--account=${client.igHandle}`
      ], { cwd: __dirname });

      const procInfo = { pid: child.pid, status: 'running', startedAt: now, logs: [`🚀 Publicando ${post.type} para @${client.igHandle}...`] };
      activeProcesses.set(key, procInfo);
      child.stdout.on('data', d => appendLog(key, d.toString().trim()));
      child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
      child.on('close', code => {
        procInfo.status = code === 0 ? 'completed' : 'error';
        appendLog(key, `Proceso finalizado con código ${code}`);
      });
      botTriggered = true;
    }

    res.json({ success: true, post, botTriggered });
  });

  app.post('/api/agency/admin/clients/:id/dms/send', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const { username, message, triggerLocalBot } = req.body || {};
    if (!username || !message) {
      return res.status(400).json({ success: false, error: 'username y message son requeridos.' });
    }

    const dm = {
      id: `dm_${Date.now().toString(36)}`,
      direction: 'sent',
      username: String(username).replace(/^@/, ''),
      message: String(message),
      timestamp: new Date().toISOString(),
      status: 'sent'
    };
    client.dms.unshift(dm);
    client.metrics.dmsSent = (client.metrics.dmsSent || 0) + 1;
    saveAgencyDB(db);

    if (triggerLocalBot) {
      const key = `${client.id}:ig_dm`;
      const child = spawn('node', [
        path.join(__dirname, 'ig-dm.mjs'),
        `--user=${dm.username}`,
        `--message=${dm.message}`,
        `--account=${client.igHandle}`
      ], { cwd: __dirname });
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

  app.post('/api/agency/admin/clients/:id/comments/reply', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const { commentId, reply } = req.body || {};
    const com = client.comments.find(c => c.id === commentId);
    if (!com) return res.status(404).json({ success: false, error: 'Comentario no encontrado' });

    com.reply = String(reply || '');
    com.status = 'replied';
    client.metrics.commentsReplied = (client.metrics.commentsReplied || 0) + 1;
    saveAgencyDB(db);
    res.json({ success: true, comment: com });
  });

  // ── 4. ISOLATED BROWSER PROFILE LAUNCHER & LOCAL BOTS ──────────────────
  app.post('/api/agency/admin/clients/:id/browser-profile/launch', async (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const profileDir = client.browserProfileDir || path.join(BROWSER_PROFILES_DIR, client.id);
    if (!fs.existsSync(profileDir)) fs.mkdirSync(profileDir, { recursive: true });
    const sessionOut = path.join(DATA_DIR, client.sessionFile || `instagram_auth_${client.igHandle}.json`);

    if (activeBrowsers.has(client.id)) {
      return res.json({ success: true, message: `El perfil de @${client.igHandle} ya está abierto en tu PC.` });
    }

    activeBrowsers.set(client.id, { status: 'open', startedAt: new Date().toISOString() });

    // Lanzar Playwright con perfil persistente 100% aislado en segundo plano
    const runnerScript = `
      import { chromium } from 'playwright';
      const context = await chromium.launchPersistentContext(${JSON.stringify(profileDir)}, {
        headless: false,
        viewport: { width: 1280, height: 820 },
        args: ['--disable-blink-features=AutomationControlled']
      });
      const page = context.pages()[0] || await context.newPage();
      await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded' }).catch(() => {});
      context.on('close', async () => {
        try { await context.storageState({ path: ${JSON.stringify(sessionOut)} }); } catch {}
        process.exit(0);
      });
      // Guardar estado cada 10s mientras esté abierto
      setInterval(async () => {
        try { await context.storageState({ path: ${JSON.stringify(sessionOut)} }); } catch {}
      }, 10000);
    `;

    const child = spawn('node', ['--input-type=module', '-e', runnerScript], { cwd: __dirname });
    const key = `${client.id}:browser_profile`;
    activeProcesses.set(key, {
      pid: child.pid,
      status: 'running',
      startedAt: new Date().toISOString(),
      logs: [`🌐 Perfil aislado abierto para @${client.igHandle} en ${profileDir}`]
    });

    child.on('close', () => {
      activeBrowsers.delete(client.id);
      const proc = activeProcesses.get(key);
      if (proc) {
        proc.status = 'completed';
        appendLog(key, 'Perfil cerrado y sesión guardada.');
      }
      // Marcar conectado si existe archivo de sesión
      if (fs.existsSync(sessionOut)) {
        const freshDb = readAgencyDB();
        const c = freshDb.clients.find(x => x.id === client.id);
        if (c) {
          c.igConnected = true;
          c.status = 'active';
          saveAgencyDB(freshDb);
        }
      }
    });

    res.json({
      success: true,
      message: `Perfil de navegador aislado abierto para @${client.igHandle}. Inicia sesión en Instagram y al cerrar se guardará automáticamente.`,
      profileDir
    });
  });

  app.post('/api/agency/admin/clients/:id/bot/run', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const { botType } = req.body || {};
    const key = `${client.id}:${botType}`;

    let scriptFile = '';
    let args = [];

    switch (botType) {
      case 'ig_publish_feed':
        scriptFile = 'ig-publisher.mjs';
        args = ['--type=feed', `--account=${client.igHandle}`];
        break;
      case 'ig_publish_reel':
        scriptFile = 'ig-publisher.mjs';
        args = ['--type=reel', `--account=${client.igHandle}`];
        break;
      case 'ig_publish_story':
        scriptFile = 'ig-publisher.mjs';
        args = ['--type=story', `--account=${client.igHandle}`];
        break;
      case 'ig_comments':
        scriptFile = 'ig-playwriter-daemon.mjs';
        args = [`--account=${client.igHandle}`];
        break;
      case 'dm_monitor':
        scriptFile = 'dm-monitor.mjs';
        args = [`--account=${client.igHandle}`];
        break;
      case 'threads_quotes':
        scriptFile = 'threads-quotes-bot.mjs';
        args = [`--account=${client.igHandle}`];
        break;
      default:
        return res.status(400).json({ success: false, error: `Bot desconocido: ${botType}` });
    }

    const absScript = path.join(__dirname, scriptFile);
    if (!fs.existsSync(absScript)) {
      return res.status(404).json({ success: false, error: `Script no encontrado: ${scriptFile}` });
    }

    const child = spawn('node', [absScript, ...args], {
      cwd: __dirname,
      env: { ...process.env, IG_ACCOUNT: client.igHandle }
    });

    const procInfo = {
      pid: child.pid,
      status: 'running',
      startedAt: new Date().toISOString(),
      logs: [`🤖 Iniciando ${botType} para @${client.igHandle} (PID ${child.pid})...`]
    };
    activeProcesses.set(key, procInfo);

    child.stdout.on('data', d => appendLog(key, d.toString().trim()));
    child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
    child.on('close', code => {
      procInfo.status = code === 0 ? 'completed' : 'error';
      appendLog(key, `Finalizado con código ${code}`);
    });

    res.json({
      success: true,
      message: `Bot ${botType} lanzado en tu PC para @${client.igHandle}.`,
      pid: child.pid
    });
  });

  app.post('/api/agency/admin/clients/:id/bot/stop', (req, res) => {
    const { botType } = req.body || {};
    const key = `${req.params.id}:${botType}`;
    const proc = activeProcesses.get(key);
    if (proc && proc.pid) {
      try {
        process.kill(proc.pid, 'SIGTERM');
        proc.status = 'stopped';
        appendLog(key, '🛑 Bot detenido manualmente por Admin.');
      } catch (e) {}
    }
    res.json({ success: true });
  });
}
