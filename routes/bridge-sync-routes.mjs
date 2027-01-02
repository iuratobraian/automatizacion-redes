// Puente local: Cloudinary, reportes, actividad de bots, sync con la nube y archivos estáticos
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import express from 'express';
import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import { spawn } from 'child_process';
import { generateVoiceWithFallback } from '../free-tts.mjs';
import {
  getClientByToken, readAgencyDB, saveAgencyDB, withoutPcStamp, addAdminNotification, DATA_DIR, sanitizeClientForPublic,
  CLIENT_UPLOADS_DIR, getClientProfileSlug, PROFILE_MEDIA_ROOT, unionByIdKeepNewest
} from '../agency-manager.mjs';
import { summarizeBotActivity, getBotActivity } from '../bot-activity-log.mjs';
import { getBotMemorySummary, clearAccountCooldown } from '../chrome-bot-memory.mjs';
import { mergeBilling, mergeQuotes } from '../karen-agency-vercel/api/_shared/agency-finance.mjs';
import { mergeAds } from '../karen-agency-vercel/api/_shared/agency-ads.mjs';
import { mergeNotificationLists } from '../karen-agency-vercel/api/_shared/agency-alerts.mjs';
import { applyPostTombstones } from '../karen-agency-vercel/api/_shared/post-tombstones.mjs';
import { applyUploadTombstones } from '../karen-agency-vercel/api/_shared/upload-tombstones.mjs';
import { buildTodayInbox, recordLeadContact, buildMonthlyReport, applyClientFeedback } from '../karen-agency-vercel/api/_shared/agency-insights.mjs';
import { mergeFactoryLibraries } from '../karen-agency-vercel/api/_shared/factory-library-store.mjs';
import { mergePcFleet, mergePcShare } from '../karen-agency-vercel/api/_shared/pc-fleet.mjs';
import {
  getPublicCloudinaryConfig, getCloudinaryAccounts, getOrderedCloudinaryAccounts, buildSignedUploadParams, isCloudinaryDisabled
} from '../karen-agency-vercel/api/_shared/cloudinary.mjs';
import { saveRawClientUploadFile } from '../agency-manager.mjs';
import { requestMirrorSoon } from '../cloud-media-mirror.mjs';

/** Carpeta de /agency-uploads para lo que sube el panel sin cliente (solo la ve el admin). */
export const PANEL_UPLOADS_ID = '_panel';

/**
 * ¿De qué cliente es un archivo que sube el navegador? Cliente logueado: el suyo. Admin: el que diga la cabecera o
 * la carpeta («clientes/<id>/…»), si existe; si no, la carpeta del panel.
 */
export function storeRawClientId({ owner = null, isAdmin = false, headerClientId = '', folder = '', clients = [] } = {}) {
  if (owner) return owner.id;
  if (!isAdmin) return '';
  // La carpeta manda: la cabecera sale de lo último abierto en el panel y puede ser de otro cliente
  const wanted = (String(folder || '').match(/(?:^|\/)clientes\/([\w-]+)/)?.[1] || '') || String(headerClientId || '').trim();
  return wanted && clients.some(c => c?.id === wanted) ? wanted : PANEL_UPLOADS_ID;
}
import { resolveClientBrowserConfig } from '../browser-profile-resolver.mjs';
import { peerMediaFallback, mergePcLan } from '../peer-media.mjs';
import { mergeAvatarConfigs } from '../avatar-looks.mjs';
import { mergeMediaMirror, referencedLocalPaths } from '../cloud-media-mirror.mjs';

export function mountBridgeSyncRoutes(app, deps) {
  const {
    getClientTokenFromReq, isAdminToken, verifyTokenWithCloud, agencyPublicDir, activeBrowsers,
    activeProcesses, findAvailableVoxstudioPort, collectRobustClientInstagramStats, resetPostForRepublish,
    spawnPublisherBotForPost, isIgBrowserBotsSuspended, isApiOnlyClient, launchDmMonitorForClient, __dirname,
    appendLog, avatarGenerateHandler, cloneGenerateHandler, spawnTikTokPublisherForPost, agencyAssetsDir
  } = deps;
  // Datos públicos para que el navegador suba archivos grandes directo a Cloudinary (igual que Vercel)
  app.get('/api/agency/cloudinary-config', (req, res) => {
    const excludeRaw = String(req.query.exclude || '').trim();
    const excludeClouds = excludeRaw ? excludeRaw.split(',').map(s => s.trim()).filter(Boolean) : [];
    res.json(getPublicCloudinaryConfig(process.env, { excludeClouds }));
  });
  // Subida del navegador con Cloudinary apagado: el archivo queda en el disco de la PC (/agency-uploads/…) y el
  // espejo lo copia a Drive. Lo usa KSDirectUpload (direct-upload.js) en lugar de Cloudinary.
  app.post('/api/agency/media/store-raw', express.raw({ type: () => true, limit: '500mb' }), async (req, res) => {
    try {
      const token = getClientTokenFromReq(req);
      const isAdmin = isAdminToken(token) || Boolean(token && await verifyTokenWithCloud(token, req));
      const owner = isAdmin ? null : (token ? getClientByToken(token) : null);
      if (!isAdmin && !owner) return res.status(401).json({ success: false, error: 'Se requiere iniciar sesión para subir archivos.' });
      const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (!buffer.length) return res.status(400).json({ success: false, error: 'Archivo vacío.' });
      let rawName = 'archivo';
      try { rawName = decodeURIComponent(String(req.headers['x-filename'] || 'archivo')); } catch {}
      let folder = '';
      try { folder = decodeURIComponent(String(req.headers['x-folder'] || '')); } catch {}
      const clientId = storeRawClientId({
        owner, isAdmin, headerClientId: req.headers['x-client-id'], folder, clients: readAgencyDB().clients || []
      });
      const saved = saveRawClientUploadFile(clientId, rawName, buffer);
      try { requestMirrorSoon(); } catch {}
      res.json({ success: true, url: saved.url, filename: saved.filename, bytes: saved.sizeBytes, clientId, provider: 'local' });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });
  app.post('/api/agency/cloudinary-sign', async (req, res) => {
    if (isCloudinaryDisabled(process.env)) return res.status(409).json({ success: false, disabled: true, error: 'Cloudinary está apagado: los archivos se guardan en la PC y en Drive.' });
    const token = getClientTokenFromReq(req);
    const isAdmin = isAdminToken(token) || Boolean(token && await verifyTokenWithCloud(token, req));
    const isClient = !isAdmin && Boolean(token && getClientByToken(token));
    if (!isAdmin && !isClient) {
      return res.status(401).json({ success: false, error: 'Se requiere iniciar sesión para subir archivos.' });
    }
    const wantCloud = String(req.body?.cloudName || '').trim();
    const wantId = String(req.body?.accountId || '').trim();
    const folder = String(req.body?.folder || '').trim();
    const all = getCloudinaryAccounts(process.env);
    const ordered = getOrderedCloudinaryAccounts(process.env);
    const account = (wantCloud ? all.find(a => a.cloudName === wantCloud) : null)
      || (wantId ? all.find(a => a.id === wantId) : null)
      || ordered.find(a => a.apiKey && a.apiSecret);
    if (!account) {
      return res.status(404).json({ success: false, error: 'No hay cuenta de Cloudinary disponible para firma.' });
    }
    const signed = buildSignedUploadParams(account, { folder });
    if (!signed) {
      return res.status(400).json({ success: false, error: 'Esa cuenta no tiene clave configurada para subida firmada.' });
    }
    res.json({ success: true, ...signed });
  });
  // Bandeja "Hoy", seguimiento de interesados, aprobación del cliente y reporte mensual (lógica compartida con Vercel)
  app.get('/api/agency/admin/today', (req, res) => {
    const db = readAgencyDB();
    res.json({ success: true, ...buildTodayInbox(db, { botSummary: summarizeBotActivity({ days: 1 }) }) });
  });
  app.post('/api/agency/admin/leads/:id/contacted', (req, res) => {
    const db = readAgencyDB();
    const lead = recordLeadContact(db, req.params.id, { note: req.body?.note, close: Boolean(req.body?.close), converted: Boolean(req.body?.converted) });
    if (!lead) return res.status(404).json({ success: false, error: 'Interesado no encontrado.' });
    saveAgencyDB(db);
    res.json({ success: true, lead });
  });
  app.get('/api/agency/admin/clients/:id/report', (req, res) => {
    const client = (readAgencyDB().clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    res.json({ success: true, report: buildMonthlyReport(client, { month: String(req.query.month || '') }) });
  });
  app.get('/api/agency/client/report', (req, res) => {
    const client = getClientByToken(getClientTokenFromReq(req));
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    res.json({ success: true, report: buildMonthlyReport(client, { month: String(req.query.month || '') }) });
  });
  app.post('/api/agency/client/posts/:postId/feedback', (req, res) => {
    const db = readAgencyDB();
    const token = getClientTokenFromReq(req);
    const client = (db.clients || []).find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    try {
      const post = applyClientFeedback(client, req.params.postId, { action: req.body?.action, comment: req.body?.comment });
      if (req.body?.action === 'changes') addAdminNotification(db, { clientId: client.id, clientName: client.businessName || client.igHandle, type: 'client_changes', message: `Pidió cambios: ${String(post.clientComment || '').slice(0, 200)}` });
      saveAgencyDB(db);
      res.json({ success: true, post });
    } catch (err) {
      res.status(err.status || 500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/agency/admin/bot-activity', (req, res) => {
    const clientId = String(req.query.clientId || '');
    const days = Number(req.query.days) || 7;
    const limit = Number(req.query.limit) || 200;
    res.json({
      success: true,
      runs: getBotActivity({ clientId, days, limit }),
      today: summarizeBotActivity({ days: 1 }),
      period: summarizeBotActivity({ days })
    });
  });

  app.get('/api/agency/admin/chrome-bot-memory', (req, res) => {
    const limit = Number(req.query.limit) || 60;
    res.json({ success: true, ...getBotMemorySummary({ limitEvents: limit }) });
  });

  app.post('/api/agency/admin/chrome-bot-memory/reset', (req, res) => {
    const account = String(req.body?.account || '');
    clearAccountCooldown(account);
    res.json({ success: true, ...getBotMemorySummary({ limitEvents: 60 }) });
  });
  app.use('/api/agency/sync', async (req, res, next) => {
    const t = getClientTokenFromReq(req);
    if (!isAdminToken(t) && !(await verifyTokenWithCloud(t, req))) {
      return res.status(401).json({ success: false, error: 'Admin authentication required' });
    }
    next();
  });

  app.get('/robots.txt', (req, res) => {
    const p = path.join(agencyPublicDir, 'robots.txt');
    if (fs.existsSync(p)) return res.type('text/plain').sendFile(p);
    res.type('text/plain').send('User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /client\nDisallow: /api/\n');
  });

  // App instalable (PWA): manifiestos, service worker e íconos KS
  app.get(['/manifest-admin.webmanifest', '/manifest-client.webmanifest'], (req, res) => {
    const p = path.join(agencyPublicDir, path.basename(req.path));
    if (fs.existsSync(p)) return res.type('application/manifest+json').sendFile(p);
    res.status(404).end();
  });
  app.get('/sw.js', (req, res) => {
    const p = path.join(agencyPublicDir, 'sw.js');
    if (!fs.existsSync(p)) return res.status(404).end();
    res.set('Cache-Control', 'no-cache').set('Service-Worker-Allowed', '/').type('application/javascript').sendFile(p);
  });
  app.use('/icons', express.static(path.join(agencyPublicDir, 'icons')));

  app.get('/sitemap.xml', (req, res) => {
    const p = path.join(agencyPublicDir, 'sitemap.xml');
    if (fs.existsSync(p)) return res.type('application/xml').sendFile(p);
    res.status(404).end();
  });

  app.get('/api/agency/bridge/status', (req, res) => {
    res.json({
      success: true,
      connected: true,
      mode: 'local-pc',
      port: 5680,
      botsAvailable: true,
      activeBrowsers: activeBrowsers.size,
      activeBots: Array.from(activeProcesses.entries()).filter(([, v]) => v.status === 'running').length,
      remoteQueueWorkerAuth: process.env.AGENCY_REMOTE_QUEUE_SECRET ? 'AGENCY_REMOTE_QUEUE_SECRET' : (process.env.ADMIN_SESSION_SECRET ? 'ADMIN_SESSION_SECRET (fallback)' : (process.env.ADMIN_PASSWORD ? 'ADMIN_PASSWORD (fallback)' : 'missing')),
      publisherJobs: deps.publisherQueue?.snapshot?.() || [],
      automationJobs: deps.publisherQueue?.snapshot?.() || []
    });
  });

  app.post('/api/agency/bridge/configure-remote-queue', (req, res) => {
    if (!isAdminToken(getClientTokenFromReq(req))) return res.status(401).json({ success: false, error: 'Sesión local no autorizada.' });
    const cloudToken = String(req.body?.cloudToken || '').trim();
    if (!cloudToken || cloudToken.length > 600) return res.status(400).json({ success: false, error: 'Falta el token cloud.' });
    try {
      fs.writeFileSync(path.join(DATA_DIR, 'remote-queue-auth.json'), JSON.stringify({ cloudToken, updatedAt: new Date().toISOString() }, null, 2), { mode: 0o600 });
      res.json({ success: true, message: 'Puente emparejado con la cola cloud.' });
    } catch (error) {
      res.status(500).json({ success: false, error: `No se pudo guardar el emparejamiento: ${error.message}` });
    }
  });

  // Ejecutor reservado al worker del puente local. La nube sólo conserva la
  // cola; las sesiones de Instagram y Playwright permanecen en esta PC.
  app.post('/api/agency/bridge/automation/execute', async (req, res) => {
    const secret = String(process.env.AGENCY_REMOTE_QUEUE_SECRET || process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_PASSWORD || '').trim();
    // Comparación en tiempo constante (con !== se podía adivinar el secreto midiendo cuánto tarda cada respuesta).
    const sha = value => crypto.createHash('sha256').update(String(value)).digest();
    const provided = String(req.headers['x-agency-queue-secret'] || '');
    if (!secret || !provided || !crypto.timingSafeEqual(sha(provided), sha(secret))) {
      return res.status(401).json({ success: false, error: 'Worker no autorizado.' });
    }
    const job = req.body?.job;
    if (!job?.id || !job.clientId) return res.status(400).json({ success: false, error: 'Trabajo inválido.' });
    try {
      if (job.kind === 'voiceover_generate') {
        const port = await findAvailableVoxstudioPort();
        const out = await generateVoiceWithFallback(job.body || {}, port, { forceFree: job.body?.provider === 'free' });
        if (out.status >= 400) return res.status(out.status).json({ success: false, error: out.data?.error || 'No se pudo generar la voz.', result: out.data });
        return res.json({ success: true, result: out.data });
      }
      const db = readAgencyDB();
      const client = (db.clients || []).find(item => item.id === job.clientId);
      if (!client) throw new Error('Cliente no encontrado');
      let result = { clientId: client.id };
      if (job.kind === 'stats_collect' || job.kind === 'instagram_scrape') {
        result = await collectRobustClientInstagramStats(client.id, { preferComposio: false });
      } else if (job.kind === 'publish_post') {
        const post = (client.posts || []).find(item => item.id === job.body?.postId);
        if (!post) throw new Error('Publicación no encontrada');
        if (post.status === 'published') {
          resetPostForRepublish(client, post);
        }
        const spawned = spawnPublisherBotForPost(client, post);
        if (!spawned) {
          saveAgencyDB(db);
          throw new Error(post.lastPublishError || 'El publicador ya está ocupado o no está disponible.');
        }
        saveAgencyDB(db);
        result = { botType: spawned.botType, pid: spawned.pid || null, via: spawned.via || 'browser', client: sanitizeClientForPublic(client) };
      } else if (job.kind === 'dm_round') {
        if (isIgBrowserBotsSuspended()) {
          result = { skipped: true, reason: 'ig_browser_suspended', client: sanitizeClientForPublic(client) };
        } else if (isApiOnlyClient(client)) {
          result = { skipped: true, reason: 'api_only', client: sanitizeClientForPublic(client) };
        } else if (activeProcesses.get(`${client.id}:dm_monitor`)?.status === 'running') {
          result = { skipped: true, reason: 'already_running', client: sanitizeClientForPublic(client) };
        } else {
          const spawned = launchDmMonitorForClient(client, 'solicitud remota en cola');
          if (!spawned) throw new Error('No se pudo iniciar la ronda DM (falta dm-monitor.mjs).');
          result = { ...spawned, client: sanitizeClientForPublic(readAgencyDB().clients.find(item => item.id === client.id)) };
        }
      } else if (job.kind === 'send_dm') {
        if (isIgBrowserBotsSuspended()) {
          throw new Error('Bots de Instagram en el navegador suspendidos: envío de DMs por navegador desactivado.');
        }
        if (isApiOnlyClient(client)) {
          throw new Error('Modo Solo API (Meta) activo: envío de DMs por navegador desactivado para evitar alertas de bot.');
        }
        const username = String(job.body?.username || '').replace(/^@/, '').trim();
        const message = String(job.body?.message || '').trim();
        if (!username || !message) throw new Error('Faltan destinatario o mensaje.');
        const cfg = resolveClientBrowserConfig(client);
        if (!fs.existsSync(cfg.profileDir)) fs.mkdirSync(cfg.profileDir, { recursive: true });
        const key = `${client.id}:ig_dm`;
        const child = spawn('node', [path.join(__dirname, 'ig-dm.mjs'), `--user=${username}`, `--message=${message}`, `--account=${client.igHandle}`, `--client-id=${client.id}`, `--profile-dir=${cfg.profileDir}`, `--session-file=${cfg.sessionFile}`, ...(cfg.profileName ? [`--profile-name=${cfg.profileName}`] : []), ...(cfg.executablePath ? [`--executable-path=${cfg.executablePath}`] : [])], { cwd: __dirname, env: { ...process.env, IG_ACCOUNT: client.igHandle } });
        activeProcesses.set(key, { pid: child.pid, status: 'running', startedAt: new Date().toISOString(), logs: [`📨 DM remoto en cola para @${username} desde @${client.igHandle}...`] });
        child.stdout.on('data', d => appendLog(key, d.toString().trim()));
        child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
        child.on('close', code => { const proc = activeProcesses.get(key); if (proc) proc.status = code === 0 ? 'completed' : 'error'; });
        result = { pid: child.pid, client: sanitizeClientForPublic(readAgencyDB().clients.find(item => item.id === client.id)) };
      } else if (job.kind === 'avatar_generate') {
        let status = 200;
        let data = null;
        const fakeRes = { status(code) { status = code; return this; }, json(payload) { data = payload; return this; } };
        await avatarGenerateHandler({ params: { id: client.id }, body: job.body || {} }, fakeRes);
        if (status >= 400 || !data?.success) throw new Error(data?.error || 'No se pudo iniciar el bot de Gemini Avatar.');
        result = { ...data, clientId: client.id };
      } else if (job.kind === 'clone_generate') {
        let status = 200;
        let data = null;
        const fakeRes = { status(code) { status = code; return this; }, json(payload) { data = payload; return this; } };
        await cloneGenerateHandler({ params: { id: client.id }, body: job.body || {} }, fakeRes);
        if (status >= 400 || !data?.success) throw new Error(data?.error || 'No se pudo iniciar el bot de MI clon.');
        result = { ...data, clientId: client.id };
      } else if (job.kind === 'tiktok_publish') {
        const post = (client.posts || []).find(item => item.id === job.body?.postId) || (client.posts || []).find(item => item.type === 'reel' && item.mediaUrl);
        if (!post) throw new Error('Reel no encontrado');
        const spawned = spawnTikTokPublisherForPost(client, post);
        if (!spawned) throw new Error('TikTok ya está ocupado o no está disponible.');
        result = { ...spawned, client: sanitizeClientForPublic(client) };
      } else {
        throw new Error(`Tipo de automatización no soportado: ${job.kind}`);
      }
      res.json({ success: true, result });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  });

  app.get('/api/agency/sync/export', (req, res) => {
    const db = readAgencyDB();
    const { agencyProspects, agencyProspectRuns, factoryLibrary, ...syncDb } = db || {};
    res.json({ success: true, db: syncDb });
  });

  app.post('/api/agency/sync/import', (req, res) => {
    if (!req.body?.db || !Array.isArray(req.body.db.clients)) {
      return res.status(400).json({ success: false, error: 'Invalid sync payload' });
    }
    const clientsCount = importSyncedDb(req.body.db);
    res.json({ success: true, clientsCount });
  });

  // Servir archivos estáticos del portal, subidas de clientes, producciones por perfil y Fábrica de Reels
  app.use('/agency-assets', express.static(agencyAssetsDir));
  app.use('/agency-uploads', (req, res, next) => {
    const token = getClientTokenFromReq(req) || String(req.query?.token || '').trim();
    const clientId = path.basename(String(req.path || '').split('/')[1] || '');
    if (clientId === PANEL_UPLOADS_ID && isAdminToken(token)) {
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      return next();
    }
    const client = readAgencyDB().clients.find(item => item.id === clientId);
    if (!client || (client.token !== token && !isAdminToken(token))) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    next();
  }, express.static(CLIENT_UPLOADS_DIR), peerMediaFallback('uploads'));
  // Copia local de un link de Cloudinary (la cuenta devuelve 401 «ACL deny» y el panel no mostraba fotos ni videos).
  // El panel la pide sola cuando un <img>/<video> de Cloudinary falla (portal-shared.js). Admin: todo; cliente: lo suyo.
  app.get('/agency-cloud-copy', async (req, res) => {
    const token = getClientTokenFromReq(req) || String(req.query?.token || '').trim();
    const url = String(req.query?.u || '').trim();
    if (!/^https:\/\/res\.cloudinary\.com\//i.test(url) || url.length > 2000) return res.status(400).json({ success: false, error: 'Link inválido' });
    const admin = isAdminToken(token);
    const owner = admin ? null : readAgencyDB().clients.find(item => token && item.token === token);
    if (!admin && !owner) return res.status(401).json({ success: false, error: 'Unauthorized' });
    try {
      const { cloudCopyForRequest } = await import('../cloud-local-copy.mjs');
      const hit = await cloudCopyForRequest(url);
      if (!hit) return res.status(404).json({ success: false, error: 'Sin copia en esta PC' });
      if (owner) {
        const own = path.resolve(CLIENT_UPLOADS_DIR, owner.id) + path.sep;
        const frames = path.resolve(path.dirname(CLIENT_UPLOADS_DIR), 'tmp-media', 'cloud-frames') + path.sep;
        if (!hit.file.startsWith(own) && !hit.file.startsWith(frames)) return res.status(403).json({ success: false, error: 'No es de este cliente' });
      }
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.type(hit.contentType);
      return res.sendFile(hit.file);
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });
  app.use('/media/profiles', (req, res, next) => {
    const token = getClientTokenFromReq(req) || String(req.query?.token || '').trim();
    const slug = path.basename(String(req.path || '').split('/')[1] || '');
    const client = readAgencyDB().clients.find(item => getClientProfileSlug(item) === slug);
    if (!client || (client.token !== token && !isAdminToken(token))) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    next();
  }, express.static(PROFILE_MEDIA_ROOT), peerMediaFallback('profiles'));
}

/**
 * Mezcla una copia de la base que viene de afuera (panel o nube) con la de esta PC y la guarda.
 * La usan la ruta /api/agency/sync/import y la sincronización automática del puente (routes/pc-fleet-routes.mjs).
 */
export function importSyncedDb(incomingDb) {
  const existing = readAgencyDB();
  const incoming = incomingDb;
  const localMap = new Map((existing.clients || []).map(c => [c.id, c]));
  // El estado de TikTok lo escribe el bot en esta PC: una copia vieja de la nube no debe
  // devolver un reel ya publicado a "pendiente" (se publicaría dos veces).
  const TT_RANK = { pending: 0, retry: 1, running: 2, needs_login: 2, error: 3, published: 4 };
  const mergeTikTokState = (localC, c) => {
    const localPosts = new Map((localC?.posts || []).map(p => [p.id, p]));
    for (const p of c.posts || []) {
      const lt = localPosts.get(p.id)?.tiktok;
      if (!lt) continue;
      const keepLocal = !p.tiktok
        || (Number(lt.attempts) || 0) > (Number(p.tiktok.attempts) || 0)
        || (TT_RANK[lt.state] ?? 0) > (TT_RANK[p.tiktok.state] ?? 0);
      if (keepLocal) p.tiktok = { ...lt, enabled: p.tiktok ? p.tiktok.enabled !== false : lt.enabled };
    }
    const lAcc = localC?.socialAccounts?.tiktok;
    const cAcc = c.socialAccounts?.tiktok;
    if (lAcc?.checkedAt && (!cAcc?.checkedAt || lAcc.checkedAt > cAcc.checkedAt)) {
      c.socialAccounts = { ...(c.socialAccounts || {}), tiktok: { ...(cAcc || {}), connected: lAcc.connected, checkedAt: lAcc.checkedAt } };
    }
  };
  // Clientes eliminados: nunca vuelven por sincronización
  const deletedIds = new Set([...(existing.deletedClientIds || []), ...(incoming.deletedClientIds || [])]);
  incoming.deletedClientIds = [...deletedIds];
  incoming.clients = incoming.clients.filter(c => !deletedIds.has(c.id)).map(c => {
    const localC = localMap.get(c.id);
    if (localC) mergeTikTokState(localC, c);
    const localTs = localC?.nicheDossier?.updatedAt || '';
    const incTs = c.nicheDossier?.updatedAt || '';
    const keptDossier = (!incTs && localC?.nicheDossier) || (localTs > incTs) ? localC.nicheDossier : (c.nicheDossier || localC?.nicheDossier || null);
    const metaTs = (m) => {
      const raw = m?.connectedAt || m?.refreshedAt || m?.updatedAt;
      return raw ? (Date.parse(raw) || 0) : 0;
    };
    const discAt = [localC?.metaInstagramDisconnectedAt, c.metaInstagramDisconnectedAt].filter(Boolean).sort().pop() || '';
    const discTs = discAt ? (Date.parse(discAt) || 0) : 0;
    const metaCandidates = [localC?.metaInstagram, c.metaInstagram].filter(m => m?.accessToken && (discTs === 0 || metaTs(m) >= discTs));
    const keptMeta = metaCandidates.sort((a, b) => metaTs(b) - metaTs(a))[0] || (c.metaInstagram || localC?.metaInstagram || null);
    const metaExplicitlyDisconnected = discTs > 0 && metaCandidates.length === 0;
    const socTs = (x) => Date.parse(x?.socialAccountsUpdatedAt || 0) || 0;
    const keepLocalSoc = Boolean(localC) && socTs(localC) > socTs(c);
    const socWinner = keepLocalSoc ? localC : c;
    const socUpdatedAt = [localC?.socialAccountsUpdatedAt, c.socialAccountsUpdatedAt].filter(Boolean).sort().pop();
    const profTs = (x) => Date.parse(x?.profileUpdatedAt || 0) || 0;
    const keepLocalProf = Boolean(localC) && profTs(localC) > profTs(c);
    const profWinner = keepLocalProf ? localC : c;
    const profUpdatedAt = [localC?.profileUpdatedAt, c.profileUpdatedAt].filter(Boolean).sort().pop();
    const merged = {
      ...localC,
      ...c,
      ...(keptDossier ? { nicheDossier: keptDossier } : {}),
      ...(discAt ? { metaInstagramDisconnectedAt: discAt } : {}),
      ...(profUpdatedAt ? {
        ...(profWinner.businessName !== undefined ? { businessName: profWinner.businessName } : {}),
        ...(profWinner.name !== undefined ? { name: profWinner.name } : {}),
        ...(profWinner.plan !== undefined ? { plan: profWinner.plan } : {}),
        ...(profWinner.accountType !== undefined ? { accountType: profWinner.accountType } : {}),
        ...(profWinner.category !== undefined ? { category: profWinner.category } : {}),
        ...(profWinner.niche !== undefined ? { niche: profWinner.niche } : {}),
        ...(profWinner.brandTone !== undefined ? { brandTone: profWinner.brandTone } : {}),
        ...(profWinner.targetAudience !== undefined ? { targetAudience: profWinner.targetAudience } : {}),
        ...(profWinner.aiContentBrief !== undefined ? { aiContentBrief: profWinner.aiContentBrief } : {}),
        ...(profWinner.requireApproval !== undefined ? { requireApproval: profWinner.requireApproval } : {}),
        profileUpdatedAt: profUpdatedAt
      } : {}),
      ...(socUpdatedAt ? {
        igHandle: socWinner.igHandle,
        ...(socWinner.socialAccounts ? { socialAccounts: { ...socWinner.socialAccounts } } : {}),
        ...(socWinner.storyAutoOverlays !== undefined ? { storyAutoOverlays: socWinner.storyAutoOverlays } : {}),
        ...(socWinner.igHandle ? { sessionFile: `instagram_auth_${socWinner.igHandle}.json` } : {}),
        socialAccountsUpdatedAt: socUpdatedAt
      } : {}),
      // Looks del Avatar: se unen (la copia que llega no trae los looks que se crearon en esta PC).
      ...((localC?.avatarConfig && c.avatarConfig) ? { avatarConfig: mergeAvatarConfigs(localC.avatarConfig, c.avatarConfig) } : {}),
      ...((localC?.autoContentConfig || c.autoContentConfig) ? {
        autoContentConfig: (Date.parse(localC?.autoContentConfig?.updatedAt || 0) || 0) >= (Date.parse(c.autoContentConfig?.updatedAt || 0) || 0)
          ? { ...(c.autoContentConfig || {}), ...(localC?.autoContentConfig || {}) }
          : { ...(localC?.autoContentConfig || {}), ...(c.autoContentConfig || {}) }
      } : {}),
      billing: mergeBilling(localC?.billing, c.billing),
      ...(localC?.ads || c.ads ? { ads: mergeAds(localC?.ads, c.ads) } : {}),
      token: c.token || localC?.token,
      passwordHash: c.passwordHash || localC?.passwordHash,
      browserProfileDir: localC?.browserProfileDir || c.browserProfileDir || `.agent/browser-profiles/${c.id}`,
      sessionFile: (socUpdatedAt && socWinner.igHandle)
        ? `instagram_auth_${socWinner.igHandle}.json`
        : (localC?.sessionFile || c.sessionFile || `instagram_auth_${c.igHandle}.json`)
    };
    if (localC && socUpdatedAt && merged.socialAccounts) {
      const lTt = localC.socialAccounts?.tiktok;
      const cTt = c.socialAccounts?.tiktok;
      const bestTt = String(lTt?.checkedAt || '') >= String(cTt?.checkedAt || '') ? lTt : cTt;
      if (bestTt?.checkedAt) {
        merged.socialAccounts.tiktok = { ...(merged.socialAccounts.tiktok || {}), connected: bestTt.connected, checkedAt: bestTt.checkedAt };
      }
    }
    if (metaExplicitlyDisconnected) {
      delete merged.metaInstagram;
      merged.metaInstagramConnected = false;
    } else {
      if (keptMeta) merged.metaInstagram = keptMeta;
      if (keptMeta?.accessToken || localC?.metaInstagramConnected || c.metaInstagramConnected) {
        merged.metaInstagramConnected = true;
      }
    }
    // Las listas con id se UNEN: antes `...c` reemplazaba enteras las de la PC por las de la copia que llegaba,
    // y una copia vieja borraba horas de producción (29-dic: ~400 publicaciones). Lo que solo está en la PC queda;
    // si está en las dos, gana la versión más nueva (o la publicada).
    // Régimen y plan: gana el último cambio (una copia vieja devolvía una cuenta a "agresivo")
    if (localC && Date.parse(localC.regimeUpdatedAt || 0) > Date.parse(c.regimeUpdatedAt || 0)) {
      merged.regime = localC.regime; merged.regimeUpdatedAt = localC.regimeUpdatedAt;
      if (localC.plan) merged.plan = { ...(c.plan || {}), ...localC.plan };
    }
    // cloneTalks: el progreso de una charla en curso (toma N, error) se perdía con cada sync y quedaba «Toma 1».
    if (localC) for (const key of ['posts', 'producedReels', 'uploads', 'cloneTalks']) {
      if (Array.isArray(localC[key]) && Array.isArray(c[key])) merged[key] = unionByIdKeepNewest(localC[key], c[key]);
    }
    // Publicaciones y material borrados en cualquiera de las dos copias: no vuelven con una copia vieja
    applyPostTombstones(merged, localC);
    applyUploadTombstones(merged, localC);
    // Charlas borradas en cualquiera de las dos copias no vuelven.
    const goneTalks = new Set([...(localC?.deletedTalkIds || []), ...(c.deletedTalkIds || [])]);
    if (goneTalks.size) {
      merged.deletedTalkIds = [...goneTalks].slice(-300);
      if (Array.isArray(merged.cloneTalks)) merged.cloneTalks = merged.cloneTalks.filter(t => !goneTalks.has(t?.id));
    }
    return merged;
  });
  // Clientes que solo están en la PC no se pierden: borrar es solo con deletedClientIds
  const incomingIds = new Set(incoming.clients.map(c => c.id));
  for (const c of existing.clients || []) if (c?.id && !incomingIds.has(c.id) && !deletedIds.has(c.id)) incoming.clients.push(c);
  incoming.notifications = mergeNotificationLists(existing.notifications, incoming.notifications, 100);
  incoming.quotes = mergeQuotes(existing.quotes, incoming.quotes);
  // Se conservan las claves que el sync no trae (ajustes, prospectos de la agencia, biblioteca, etc.)
  // y solo se fusiona factoryLibrary si viene en el payload.
  if (incoming.agencyProspects === undefined || (Array.isArray(incoming.agencyProspects) && incoming.agencyProspects.length === 0)) {
    delete incoming.agencyProspects;
  }
  if (incoming.agencyProspectRuns === undefined || (Array.isArray(incoming.agencyProspectRuns) && incoming.agencyProspectRuns.length === 0)) {
    delete incoming.agencyProspectRuns;
  }
  const mergedFactoryLib = incoming.factoryLibrary
    ? mergeFactoryLibraries(existing.factoryLibrary, incoming.factoryLibrary)
    : existing.factoryLibrary;
  const { factoryLibrary: _ignoredLib, ...incomingRest } = incoming;
  // Qué PC hace cada tarea: gana la elección más nueva y la señal de vida más nueva de cada PC
  const mergedFleet = mergePcFleet(existing.pcFleet, incoming.pcFleet);
  if (mergedFleet) incomingRest.pcFleet = mergedFleet;
  const mergedShare = mergePcShare(existing.pcShare, incoming.pcShare);
  if (mergedShare) incomingRest.pcShare = mergedShare;
  const mergedLan = mergePcLan(existing.pcLan, incoming.pcLan);
  if (mergedLan) incomingRest.pcLan = mergedLan;
  // Links en la nube de los archivos de cada PC: se unen y se olvida lo que ya nadie usa
  const mergedMirror = mergeMediaMirror(existing.mediaMirror, incoming.mediaMirror, referencedLocalPaths({ clients: incoming.clients }));
  if (mergedMirror) incomingRest.mediaMirror = mergedMirror; else delete incomingRest.mediaMirror;
  // Banco de guiones por nicho (script-bank.mjs): se une por id y gana lo más nuevo (un guion usado en una PC queda usado)
  if (Array.isArray(existing.scriptBank) || Array.isArray(incoming.scriptBank)) {
    incomingRest.scriptBank = unionByIdKeepNewest(existing.scriptBank || [], incoming.scriptBank || []);
  }
  withoutPcStamp(() => saveAgencyDB({ ...existing, ...incomingRest, factoryLibrary: mergedFactoryLib }));
  return incoming.clients.length;
}
