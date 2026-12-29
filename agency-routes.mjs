import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import { chromeProfileNameFor } from './chrome-profiles.mjs';
import { CLONE_PHRASE_GROUPS, cloneActivePhrases } from './clone-video.mjs';
import { AVATAR_SCENE_CLOSERS } from './avatar-scenes.mjs';
import { usesAgencyTalkBank } from './clone-auto-talks.mjs';
import {
  ONE_TIME_SERVICES_CATALOG,
  BROWSER_PROFILES_DIR,
  DATA_DIR,
  readAgencyDB,
  saveAgencyDB,
  generateAiDmReply
} from './agency-manager.mjs';
import { mountBridgeSyncRoutes } from './routes/bridge-sync-routes.mjs';
import { mountFabricaRenderRoutes } from './routes/fabrica-render-routes.mjs';
import { mountClientAccountRoutes } from './routes/client-account-routes.mjs';
import { mountClientProfileRoutes } from './routes/client-profile-routes.mjs';
import { mountClientUploadRoutes } from './routes/client-upload-routes.mjs';
import { mountDriveImportRoutes } from './routes/drive-import-routes.mjs';
import { mountGooglePhotosRoutes } from './routes/google-photos-routes.mjs';
import { mountClientBillingRoutes } from './routes/client-billing-routes.mjs';
import { mountAdminSettingsAuthRoutes } from './routes/admin-settings-auth-routes.mjs';
import { mountSupportTiendaCloudRoutes } from './routes/support-tiendacloud-routes.mjs';
import { mountAdminClientsRoutes } from './routes/admin-clients-routes.mjs';
import { mountAdminUploadsRoutes } from './routes/admin-uploads-routes.mjs';
import { mountAdminMediaRoutes } from './routes/admin-media-routes.mjs';
import { mountAdminMediaToolsRoutes } from './routes/admin-media-tools-routes.mjs';
import { mountPublishingHelpers } from './routes/publishing-helpers.mjs';
import { mountPublisherBots } from './routes/publisher-bots.mjs';
import { mountPostsRoutes } from './routes/posts-routes.mjs';
import { mountDmRoutes } from './routes/dm-routes.mjs';
import { mountMetaRoutes } from './routes/meta-routes.mjs';
import { mountMetaOnboardingRoutes } from './routes/meta-onboarding-routes.mjs';
import { mountClientCrudCommentsRoutes } from './routes/client-crud-comments-routes.mjs';
import { mountBrowserProfileRoutes } from './routes/browser-profile-routes.mjs';
import { mountProspectsRoutes } from './routes/prospects-routes.mjs';
import { mountProspectHuntDmsApi } from './routes/prospect-hunt-dms-api.mjs';
import { mountProspectRoundsBotsRoutes } from './routes/prospect-rounds-bots-routes.mjs';
import { mountFactoryHelpers } from './routes/factory-helpers.mjs';
import { mountFactoryStockRoutes } from './routes/factory-stock-routes.mjs';
import { mountContentQueueHelpers } from './routes/content-queue-helpers.mjs';
import { mountContentJobs } from './routes/content-jobs.mjs';
import { mountContentQueueRoutes } from './routes/content-queue-routes.mjs';
import { mountGrowthMetricsRoutes } from './routes/growth-metrics-routes.mjs';
import { mountMetaAiRoutes } from './routes/meta-ai-routes.mjs';
import { mountAvatarRoutes } from './routes/avatar-routes.mjs';
import { mountCloneGenerationRoutes } from './routes/clone-generation-routes.mjs';
import { mountCloneComposeLooksRoutes } from './routes/clone-compose-looks-routes.mjs';
import { mountCloneTalksRoutes } from './routes/clone-talks-routes.mjs';
import { mountReelsProductionRoutes } from './routes/reels-production-routes.mjs';
import { mountReelsAutoProduceRoutes } from './routes/reels-auto-produce-routes.mjs';
import { mountPublisherQueue } from './routes/publisher-queue.mjs';
import { mountAutomationSchedulers } from './routes/automation-schedulers.mjs';
import { mountAiToolsRoutes } from './routes/ai-tools-routes.mjs';
import { mountCarouselConfigRoutes } from './routes/carousel-config-routes.mjs';
import { mountChatgptCarouselRoutes } from './routes/chatgpt-carousel-routes.mjs';
// Tiempo máximo de los bots de Instagram lanzados como proceso aparte (al vencer se cortan y guardan lo hecho).
const DM_ROUND_TIMEOUT_MS = 20 * 60_000;
const BOT_PROCESS_TIMEOUT_MS = 45 * 60_000;
import { searchPixabay } from './karen-agency-vercel/api/_shared/pixabay.mjs';
import { watchActiveProcesses, setClientNameResolver } from './bot-activity-log.mjs';
import { mountAgencyFinanceRoutes } from './agency-finance-routes.mjs';
import { markMonthlyPaid } from './karen-agency-vercel/api/_shared/agency-finance.mjs';
import { isInScheduleWindow } from './daily-automation-schedule.mjs';
// Cola inteligente: lo que produce contenido no tiene horario fijo (KS_SMART_QUEUE=0 vuelve a las ventanas);
// el turno entre render y navegadores lo decide la organizadora (queueOrganizer.whoseTurn).
const SMART_QUEUE_SLOTS = new Set(['daily_avatars', 'factory_reels', 'ai_carousels', 'daily_stories', 'feed_carousels', 'cloudflare_images']);
// Interruptor general (botones Parar / Arrancar producción del panel). Se lee de la base con caché corta.
let productionCache = { at: 0, on: true };
const productionOn = () => {
  if (Date.now() - productionCache.at < 10_000) return productionCache.on;
  let on = true;
  try { on = isControlEnabled(readAgencyDB(), 'content_production'); } catch {}
  productionCache = { at: Date.now(), on };
  return on;
};
const slotAllowed = (slotId, now = new Date()) => (SMART_QUEUE_SLOTS.has(slotId) ? productionOn() : true) && (process.env.KS_QUEUE_CONTINUOUS === '1'
  || (process.env.KS_SMART_QUEUE !== '0' && SMART_QUEUE_SLOTS.has(slotId))
  || isInScheduleWindow(slotId, now));
import { createContentQueue, DEFAULT_QUEUE_SETTINGS } from './content-queue.mjs';
import { createQueueOrganizer } from './queue-organizer.mjs';
import { getPureHooksForNiche, getConnectorsBank, groupAvatarHooks, pickUnusedAvatarHooks, getHooksForFocus } from './avatar-hooks.mjs';
import { AVATAR_PHRASE_FUNCTIONS } from './avatar-phrase-kit.mjs';
import { callFreeLlmApi } from './llm-router.mjs';
import { buildTrainedSystemPrompt } from './agency-ai-bible.mjs';
import { parseChatgptLimitLine } from './chatgpt-carousel-bot.mjs';
import { createSalaTrabajoService } from './sala-trabajo.mjs';
import { callOpenCodeCli } from './llm-router.mjs';
import { postTeamMessage, readTeamChat, runGrowthRoundtable, runPostProductionDebrief, runBrainSupervision, replyToOwnerMessage, shouldRunDailyRoundtable, shouldRunContinuousRoundtable } from './team-chat-bus.mjs';
import {
  listIdeas as listVideoIdeas,
  addIdea as addVideoIdea,
  updateIdea as updateVideoIdea,
  deleteIdea as deleteVideoIdea,
  buildDirectorBlueprint,
  generateIdeasForProfile,
  reviewIdeasWithAI,
  auditAndUpgradeBlueprintWithAgents,
  stripBrokenGlyphs
} from './video-idea-bank.mjs';
import {
  analyzeClientGrowth,
  getClientGrowthSnapshot
} from './growth-metrics-advisor.mjs';
import {
  normalizeWhatsappConfig,
  publicWhatsappConfig,
  generateWhatsappReply,
  sendWhatsappCloudText,
  connectWhatsappFromSignup,
  listWabaPhoneNumbers,
  whatsappMissingSteps,
  defaultVerifyToken
} from './whatsapp-service.mjs';
import { resolveMetaConfig } from './meta-instagram-api.mjs';
import { isControlEnabled } from './system-controls.mjs';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Registro en memoria de procesos locales (bots y perfiles de navegador por cliente)
const activeProcesses = new Map(); // key: `${clientId}:${botType}` -> { pid, status, startedAt, logs: [] }
const activeBrowsers = new Map();  // key: clientId -> { status, startedAt }
const activeScrapes = new Set();
// Cola de creación automática (videos nuevos → Fábrica de Reels en esta PC)
const contentQueue = createContentQueue(path.join(DATA_DIR, 'content-queue.json'));
// Organizadora de la cola (agente IA): decide en vivo qué tanda va primero según la cobertura de cada cuenta
const queueOrganizer = createQueueOrganizer({ dataDir: DATA_DIR, callLlm: callFreeLlmApi, postTeamMessage, log: m => console.warn(m) });
let contentJobRunning = null; // { ids, clientId, startedAt } mientras la Fábrica oculta trabaja
// Sesiones del puente: se guardan en disco para que reiniciar el puente no cierre la sesión del admin
const ADMIN_SESSIONS_FILE = path.join(DATA_DIR, 'admin-sessions.json');
const adminSessions = new Map((() => {
  try {
    const now = Date.now();
    return Object.entries(JSON.parse(fs.readFileSync(ADMIN_SESSIONS_FILE, 'utf8'))).filter(([, exp]) => Number(exp) > now);
  } catch { return []; }
})()); // token -> expiresAt
function persistAdminSessions() {
  try {
    const now = Date.now();
    const obj = Object.fromEntries([...adminSessions].filter(([, exp]) => exp > now));
    fs.writeFileSync(ADMIN_SESSIONS_FILE, JSON.stringify(obj), { mode: 0o600 });
  } catch {}
}
const adminLoginAttempts = new Map(); // client IP -> { count, resetAt }
const ADMIN_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 días: no cerrar la sesión de la PC a cada rato
const ADMIN_SECRET = () => String(process.env.ADMIN_SESSION_SECRET || '');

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
  return req.headers['x-client-token'] || '';
}

function isValidAdminToken(token) {
  if (!token) return false;
  const expiresAt = adminSessions.get(token);
  if (!expiresAt) return false;
  if (expiresAt <= Date.now()) {
    adminSessions.delete(token);
    return false;
  }
  return true;
}

function isAdminToken(token) {
  if (isValidAdminToken(token)) return true;
  const secret = ADMIN_SECRET();
  const [payload, signature, extra] = String(token || '').split('.');
  if (!secret || !payload || !signature || extra) return false;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest();
  let actual;
  try { actual = Buffer.from(signature, 'base64url'); } catch { return false; }
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return false;
  try { return JSON.parse(Buffer.from(payload, 'base64url').toString()).exp > Date.now(); } catch { return false; }
}

function issueAdminToken() {
  const secret = ADMIN_SECRET();
  if (secret) {
    const payload = Buffer.from(JSON.stringify({
      role: 'admin',
      exp: Date.now() + ADMIN_SESSION_TTL_MS
    })).toString('base64url');
    const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
    return `${payload}.${sig}`;
  }
  const token = `adm_${crypto.randomBytes(32).toString('hex')}`;
  adminSessions.set(token, Date.now() + ADMIN_SESSION_TTL_MS);
  persistAdminSessions();
  return token;
}

// Si la PC no conoce la sesión, le pregunta a la nube (Vercel) si es válida.
// Si la nube dice que sí, la PC la recuerda 30 días (en disco): no hay que volver a iniciar sesión en la PC.
const CLOUD_TRUST_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const cloudRejected = new Map(); // token -> hasta cuándo no volver a preguntar
function cloudCandidates(req) {
  // La nube viva es autredes.vercel.app (karen-agency-vercel.vercel.app quedó apagada por Vercel)
  const allowed = String(process.env.AGENCY_ALLOWED_ORIGINS || 'https://autredes.vercel.app,https://karen-agency-vercel.vercel.app').split(',').map(s => s.trim()).filter(s => /^https:\/\//.test(s));
  const origin = String(req.headers.origin || '');
  return [...new Set([process.env.KS_CLOUD_URL, allowed.includes(origin) ? origin : '', ...allowed].filter(Boolean))].slice(0, 3);
}
async function verifyTokenWithCloud(token, req) {
  if (!token || token.length < 20 || token.length > 2000) return false;
  if ((cloudRejected.get(token) || 0) > Date.now()) return false;
  for (const base of cloudCandidates(req)) {
    try {
      const r = await fetch(`${base.replace(/\/$/, '')}/api/agency/admin/ig-cred/public-key`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(8000)
      });
      if (r.ok) {
        adminSessions.set(token, Date.now() + CLOUD_TRUST_TTL_MS);
        persistAdminSessions();
        return true;
      }
    } catch {}
  }
  // Cada token falso queda 1 min en memoria: se barren los vencidos para que el mapa no crezca con el puente corriendo días.
  if (cloudRejected.size > 500) {
    const now = Date.now();
    for (const [key, until] of cloudRejected) if (until <= now) cloudRejected.delete(key);
    if (cloudRejected.size > 2000) cloudRejected.clear();
  }
  cloudRejected.set(token, Date.now() + 60_000);
  return false;
}

async function requireAdmin(req, res, next) {
  // Login must remain reachable without a session.
  if (req.path === '/login') return next();
  const token = getClientTokenFromReq(req);
  if (!isAdminToken(token) && !(await verifyTokenWithCloud(token, req))) {
    return res.status(401).json({ success: false, error: 'Admin authentication required' });
  }
  next();
}

function resolveClientProfileDir(client) {
  const fallback = path.join(BROWSER_PROFILES_DIR, client.id);
  const raw = client?.browserProfileDir;
  if (!raw) return fallback;
  if (path.isAbsolute(raw)) return raw;
  const inSharedProfiles = path.join(BROWSER_PROFILES_DIR, path.basename(raw));
  if (fs.existsSync(inSharedProfiles)) return inSharedProfiles;
  const fromProject = path.resolve(path.dirname(DATA_DIR), raw);
  if (fs.existsSync(fromProject)) return fromProject;
  const fromLocal = path.resolve(__dirname, raw);
  if (fs.existsSync(fromLocal)) return fromLocal;
  return inSharedProfiles;
}

function resolveClientSessionFile(client) {
  const filename = client?.sessionFile || `instagram_auth_${client?.igHandle}.json`;
  const primary = path.join(DATA_DIR, filename);
  if (fs.existsSync(primary)) return primary;
  const alt = path.join(__dirname, '.agent', filename);
  if (fs.existsSync(alt)) return alt;
  return primary;
}

// El worker remoto vive en otro callback de rutas y no puede depender del
// helper local declarado dentro del bloque de VoxStudio.
async function findAvailableVoxstudioPort() {
  const candidates = [Number(process.env.VOXSTUDIO_PORT) || 0, 3000, 3001, 3002, 3003, 3004, 3005, 3006].filter(Boolean);
  for (const port of candidates) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1500) });
      if (response.ok) return port;
    } catch {}
  }
  return null;
}

export function recomputePublishedCount(client) {
  if (!client) return;
  client.metrics = client.metrics || {};
  client.metrics.postsPublished = (client.posts || []).filter(p => p.status === 'published').length;
}

export function revertPostToQueueOnError(client, post) {
  if (!post) return;
  if (post.status === 'published') {
    post.status = post.scheduledAt ? 'scheduled' : 'pending_publish';
    post.publishedAt = null;
    recomputePublishedCount(client);
  }
}

export function resetPostForRepublish(client, post, { scheduledAt, autoPublish } = {}) {
  if (!post) return;
  if (post.igPostUrl) {
    post.previousIgPostUrl = post.igPostUrl;
    post.igPostUrl = '';
  }
  if (scheduledAt !== undefined) {
    post.scheduledAt = scheduledAt || new Date().toISOString();
  }
  if (autoPublish !== undefined) {
    post.autoPublish = Boolean(autoPublish);
  }
  post.status = post.scheduledAt ? 'scheduled' : 'pending_publish';
  post.publishedAt = null;
  post.publishState = null;
  post.lastPublishError = '';
  post.nextPublishRetryAt = null;
  post.publishAttemptCount = 0;
  post.autoLaunchedAt = null;
  recomputePublishedCount(client);
}

// Se reprogramó sola (no salió a tiempo) y todavía no llegó su nuevo horario: no se reintenta antes.
export function isRescheduledForLater(post, now = Date.now()) {
  if (!post || post.autoLaunchedAt || !post.rescheduledAt) return false;
  const due = Date.parse(post.scheduledAt);
  return Number.isFinite(due) && due > now;
}

export function isMetaTokenInvalidError(message) {
  return /access token|session has been invalidated|session is invalid|OAuthException|\b190\b|token.*(expir|inválid|invalid)/i.test(String(message || ''));
}

export async function publishMetaWithCloudFallback({
  localAccessToken,
  publishLocal,
  publishCloud,
  hasCloudSecret,
  onFallback,
  onClearLocalToken
}) {
  if (!localAccessToken) return await publishCloud();
  try {
    return await publishLocal();
  } catch (localErr) {
    if (!isMetaTokenInvalidError(localErr?.message) || !hasCloudSecret) throw localErr;
    onFallback?.(localErr);
    const res = await publishCloud();
    try { await onClearLocalToken?.(localAccessToken); } catch {}
    return res;
  }
}

export async function callCloudMetaPublish({
  cloudUrl,
  secrets = [],
  cloudToken = '',
  clientId,
  payload,
  fetchImpl = fetch
}) {
  const list = [...new Set((secrets || []).map(v => String(v || '').trim()).filter(Boolean))];
  const token = String(cloudToken || '').trim();
  if (!list.length && !token) {
    throw new Error('Falta AGENCY_REMOTE_QUEUE_SECRET para publicar vía token de la nube.');
  }
  let lastAuthError = null;
  for (const s of list) {
    const r = await fetchImpl(`${cloudUrl}/api/agency/remote/meta-publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-agency-queue-secret': s },
      body: JSON.stringify({ clientId, ...payload })
    });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) {
      lastAuthError = new Error(d?.error || 'Unauthorized remote worker');
      continue;
    }
    if (!r.ok || !d?.success) throw new Error(d?.error || `HTTP ${r.status} en remote/meta-publish`);
    return d;
  }
  if (token) {
    const r = await fetchImpl(`${cloudUrl}/api/agency/admin/clients/${encodeURIComponent(clientId)}/meta/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload)
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d?.success) throw new Error(d?.error || `HTTP ${r.status} en meta/publish`);
    return d;
  }
  throw lastAuthError || new Error('Unauthorized remote worker');
}

export function mountAgencyRoutes(app, orchestrator) {
  const approvalStatus = (client, fallback = 'scheduled') => client?.requireApproval === true ? 'pending_approval' : fallback;
  // Fuente única del portal: la misma carpeta que publica Vercel (karen-agency-vercel/public).
  // Si no existe, se usa la copia antigua public/agency como respaldo.
  const vercelPublicDir = path.join(__dirname, 'karen-agency-vercel', 'public');
  const useVercelPublic = fs.existsSync(path.join(vercelPublicDir, 'admin.html'));
  const agencyPublicDir = useVercelPublic ? vercelPublicDir : path.join(__dirname, 'public', 'agency');
  const agencyAssetsDir = useVercelPublic ? path.join(vercelPublicDir, 'agency-assets') : agencyPublicDir;
  const fabricaReelsDir = path.join(__dirname, 'fabrica de reels');
  let publisherQueue;
  if (!fs.existsSync(agencyPublicDir)) fs.mkdirSync(agencyPublicDir, { recursive: true });

  // Permitir que la web en Vercel (HTTPS) se conecte directo al puente local (http://localhost:5680)
  app.use((req, res, next) => {
    const requestOrigin = String(req.headers.origin || '');
    const allowedOrigins = String(process.env.AGENCY_ALLOWED_ORIGINS || 'https://autredes.vercel.app,https://karen-agency-vercel.vercel.app,http://localhost:5680,http://127.0.0.1:5680')
      .split(',').map(origin => origin.trim()).filter(Boolean);
    if (requestOrigin && allowedOrigins.includes(requestOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', requestOrigin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Client-Token, X-Filename, X-Processing-Mode, X-Target-Format, X-Notes, X-Media-Type, X-Group-Id, X-Group-Name, X-Urgent, X-Requested-Date, X-Auto-Create-Reel, X-Hook, X-Reveal, X-Caption, X-Hashtags, X-Source-Upload-Id, X-Auto-Publish, X-Schedule-At, X-Publish-Now, X-Format, X-Avatar-Phrases, X-Duration-Sec');
    if (req.headers['access-control-request-private-network']) {
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  app.use('/api/agency/admin', requireAdmin);
  // Panel de control de la agencia: cobros, altas, comprobantes y avisos
  mountAgencyFinanceRoutes(app);

  // Historial de actividad de bots por cliente (se guarda en .agent/bot-activity.json)
  watchActiveProcesses(activeProcesses);
  setClientNameResolver(id => (readAgencyDB().clients || []).find(c => c.id === id)?.businessName || id);
  // Puente local: Cloudinary, reportes, actividad de bots, sync con la nube y archivos estáticos → routes/bridge-sync-routes.mjs
  mountBridgeSyncRoutes(app, {
    getClientTokenFromReq, isAdminToken, verifyTokenWithCloud, agencyPublicDir, activeBrowsers,
    activeProcesses, get publisherQueue() { return publisherQueue; }, findAvailableVoxstudioPort,
    collectRobustClientInstagramStats: (...args) => collectRobustClientInstagramStats(...args), resetPostForRepublish, spawnPublisherBotForPost: (...args) => spawnPublisherBotForPost(...args),
    isIgBrowserBotsSuspended: (...args) => isIgBrowserBotsSuspended(...args), isApiOnlyClient: (...args) => isApiOnlyClient(...args), launchDmMonitorForClient: (...args) => launchDmMonitorForClient(...args), __dirname, appendLog,
    avatarGenerateHandler: (...args) => avatarGenerateHandler(...args), cloneGenerateHandler: (...args) => cloneGenerateHandler(...args), spawnTikTokPublisherForPost: (...args) => spawnTikTokPublisherForPost(...args), agencyAssetsDir
  });
  // Fábrica de Reels: render HyperFrames/ffmpeg, voz y páginas del portal → routes/fabrica-render-routes.mjs
  mountFabricaRenderRoutes(app, {
    fabricaReelsDir, __dirname, agencyPublicDir
  });
  // Portal del cliente: tema, precios, presupuestos, login, Instagram y cuenta → routes/client-account-routes.mjs
  const { canClientPublishOrAutomate, normalizeCleanIgHandle, isValidIgHandleFormat, isValidInstagramOAuthUrl } = mountClientAccountRoutes(app, {
    getClientTokenFromReq, isIgBrowserBotsSuspended: (...args) => isIgBrowserBotsSuspended(...args), isAdminToken, verifyTokenWithCloud, runAutoMetaOnboarding: (...args) => runAutoMetaOnboarding(...args)
  });
  // Portal del cliente: extras, foto de perfil, proxy de media, pedidos y dossier → routes/client-profile-routes.mjs
  mountClientProfileRoutes(app, {
    getClientTokenFromReq, get MEDIA_PROXY_HOSTS() { return MEDIA_PROXY_HOSTS; }, isAdminToken, __dirname,
    geminiKey: (...args) => geminiKey(...args)
  });
  // Subidas del cliente: archivos, grupos y subida directa → routes/client-upload-routes.mjs
  mountClientUploadRoutes(app, {
    getClientTokenFromReq, contentQueueSettings: (...args) => contentQueueSettings(...args), learnedHoursFor: (...args) => learnedHoursFor(...args), isSeparateWorkMaterial: (...args) => isSeparateWorkMaterial(...args), approvalStatus,
    enqueueOrAutoReel: (...args) => enqueueOrAutoReel(...args)
  });
  // Importación y sincronización desde Google Drive → routes/drive-import-routes.mjs
  const { runDriveSyncForClient } = mountDriveImportRoutes(app, {
    getClientTokenFromReq, importGooglePhotosAlbum: (...args) => importGooglePhotosAlbum(...args)
  });
  // Importación y sincronización de álbumes de Google Fotos y limpieza de duplicados → routes/google-photos-routes.mjs
  const { importGooglePhotosAlbum, runGooglePhotosSyncForClient } = mountGooglePhotosRoutes(app, {
    getClientTokenFromReq
  });
  // Pagos, servicios únicos, objetivos, checkout de extras y edición de posts del cliente → routes/client-billing-routes.mjs
  mountClientBillingRoutes(app, {
    getClientTokenFromReq, isIgBrowserBotsSuspended: (...args) => isIgBrowserBotsSuspended(...args), activeBrowsers
  });
  // Admin: resumen, ajustes, autorización de pagos, paneles/bots, demo y login con Google → routes/admin-settings-auth-routes.mjs
  const { LOCAL_GOOGLE_CLIENT_ID } = mountAdminSettingsAuthRoutes(app, {
    activeBrowsers, activeProcesses, issueAdminToken
  });
  // Soporte (tickets) y tiendas TiendaCloud → routes/support-tiendacloud-routes.mjs
  mountSupportTiendaCloudRoutes(app, {
    getClientTokenFromReq, isAdminToken
  });
  // Admin: login, música, notas, análisis de imagen, scraping de Instagram, avisos y objetivos → routes/admin-clients-routes.mjs
  mountAdminClientsRoutes(app, {
    adminLoginAttempts, issueAdminToken, ADMIN_SESSION_TTL_MS, activeBrowsers, activeScrapes, activeProcesses,
    appendLog, isIgBrowserBotsSuspended: (...args) => isIgBrowserBotsSuspended(...args)
  });
  // Admin: grupos y subidas masivas de material, pedidos de contenido y Aurora → routes/admin-uploads-routes.mjs
  const { registerAdminClientUpload } = mountAdminUploadsRoutes(app, {
    isSeparateWorkMaterial: (...args) => isSeparateWorkMaterial(...args), contentQueueSettings: (...args) => contentQueueSettings(...args), approvalStatus, enqueueOrAutoReel: (...args) => enqueueOrAutoReel(...args)
  });
  // Admin: subida directa, proxy de media, álbum de Google Fotos, estado del personaje e inventario del avatar → routes/admin-media-routes.mjs
  const { MEDIA_PROXY_HOSTS, clientMediaPayload } = mountAdminMediaRoutes(app, {
    registerAdminClientUpload, __dirname, execFileAsync, activeBrowsers
  });
  // Admin: re-corte y pre-unión de clips, próximos turnos, estrategia, audios, subidas y recomendaciones → routes/admin-media-tools-routes.mjs
  mountAdminMediaToolsRoutes(app, {
    MEDIA_PROXY_HOSTS, registerAdminClientUpload, geminiKey: (...args) => geminiKey(...args), learnedHoursFor: (...args) => learnedHoursFor(...args)
  });
  // Publicación: música de historias, bots de TikTok, interruptores y elección API/navegador → routes/publishing-helpers.mjs
  const { isIgBrowserBotsSuspended, isApiOnlyClient, spawnTikTokPublisherForPost, ensurePublicMediaUrl, shouldPublishViaApi, pickStoryMusicByNiche, controlOn, tiktokSessionFileFor, markTikTokConnection, tiktokSessionFileHasLogin, spawnTikTokBot } = mountPublishingHelpers(app, {
    __dirname, activeProcesses, activeBrowsers, resolveLocalMediaFile: (...args) => resolveLocalMediaFile(...args), appendLog
  });
  // Publicación: por API de Meta, bot publicador por navegador y monitor de DMs → routes/publisher-bots.mjs
  const { spawnPublisherBotForPost, launchDmMonitorForClient } = mountPublisherBots(app, {
    activeProcesses, appendLog, ensurePublicMediaUrl, callCloudMetaPublish, publishMetaWithCloudFallback,
    recomputePublishedCount, isMetaTokenInvalidError, revertPostToQueueOnError, isRescheduledForLater,
    get publisherQueue() { return publisherQueue; }, __dirname, canClientPublishOrAutomate,
    shouldPublishViaApi, isIgBrowserBotsSuspended, activeBrowsers, pickStoryMusicByNiche, isApiOnlyClient,
    DM_ROUND_TIMEOUT_MS
  });
  // Posts del admin y del cliente: crear, editar, archivar, aprobar, borrar; subidas y DMs del portal → routes/posts-routes.mjs
  const { buildClientPost } = mountPostsRoutes(app, {
    spawnPublisherBotForPost, isIgBrowserBotsSuspended, __dirname, execFileAsync, getClientTokenFromReq
  });
  // Publicar con bot, republicar y rondas/envíos de DMs → routes/dm-routes.mjs
  const { dmRoundsPreparing } = mountDmRoutes(app, {
    resetPostForRepublish, spawnPublisherBotForPost, controlOn, isApiOnlyClient, isIgBrowserBotsSuspended,
    __dirname, activeProcesses, appendLog, DM_ROUND_TIMEOUT_MS
  });
  // Estadísticas de Instagram, Composio y conexión OAuth con Meta (callback, estado, testers, proveedor) → routes/meta-routes.mjs
  const { collectRobustClientInstagramStats, signMetaOAuthState, metaOAuthRedirectUri, inviteMetaTesterForClient, verifyMetaOAuthState } = mountMetaRoutes(app, {
    isIgBrowserBotsSuspended, activeBrowsers, LOCAL_GOOGLE_CLIENT_ID, normalizeCleanIgHandle, execFileAsync,
    __dirname
  });
  // Alta automática en Meta, cambio de cuenta, analíticas/publicación por Meta, Composio y perfiles de Chrome → routes/meta-onboarding-routes.mjs
  const { runAutoMetaOnboarding, startProvision, chromeLoginJobs } = mountMetaOnboardingRoutes(app, {
    signMetaOAuthState, metaOAuthRedirectUri, __dirname, normalizeCleanIgHandle, isValidIgHandleFormat,
    inviteMetaTesterForClient, isIgBrowserBotsSuspended, isValidInstagramOAuthUrl,
    collectRobustClientInstagramStats, shouldPublishViaApi
  });
  // Admin: alta/baja/edición de clientes, kit de marca y rondas de comentarios → routes/client-crud-comments-routes.mjs
  const { commentRoundsPreparing } = mountClientCrudCommentsRoutes(app, {
    collectRobustClientInstagramStats, activeProcesses, activeBrowsers, normalizeCleanIgHandle,
    runAutoMetaOnboarding, isIgBrowserBotsSuspended, isApiOnlyClient, __dirname, appendLog,
    DM_ROUND_TIMEOUT_MS, getClientTokenFromReq
  });
  // Perfiles de navegador por cliente (conectar, verificar, lanzar) y TikTok → routes/browser-profile-routes.mjs
  mountBrowserProfileRoutes(app, {
    activeBrowsers, activeProcesses, appendLog, startProvision, collectRobustClientInstagramStats,
    isIgBrowserBotsSuspended, tiktokSessionFileFor, __dirname, markTikTokConnection, tiktokSessionFileHasLogin,
    spawnTikTokBot, spawnTikTokPublisherForPost
  });
  // Prospectos de la agencia: plantillas, cuenta de la agencia, Meta Discovery y nichos → routes/prospects-routes.mjs
  const { agencyAccountClient, agencyProspectAutoSettings, AP_HOT_SCORE, agencyDmState, countSentToday, buildAgencyDm } = mountProspectsRoutes(app, {
    activeProcesses, signMetaOAuthState, verifyMetaOAuthState
  });
  // Caza de prospectos y DMs por API (sincronizar y responder sin leer) → routes/prospect-hunt-dms-api.mjs
  const { startAgencyProspectHunt, syncClientDmsViaApi, autoReplyUnreadDmsViaApi } = mountProspectHuntDmsApi(app, {
    agencyAccountClient, activeProcesses, activeBrowsers, agencyProspectAutoSettings, __dirname,
    BOT_PROCESS_TIMEOUT_MS, appendLog, controlOn
  });
  // Ronda automática de prospectos, aprobaciones, ronda de DMs, seguidores y arranque/parada de bots → routes/prospect-rounds-bots-routes.mjs
  const { runAgencyProspectAutoTick } = mountProspectRoundsBotsRoutes(app, {
    agencyProspectAutoSettings, slotAllowed, startAgencyProspectHunt, AP_HOT_SCORE, agencyDmState, controlOn,
    agencyAccountClient, activeBrowsers, countSentToday, activeProcesses, appendLog, buildAgencyDm, __dirname,
    dmRoundsPreparing, commentRoundsPreparing, DM_ROUND_TIMEOUT_MS, BOT_PROCESS_TIMEOUT_MS
  });
  // Fábrica de Reels: temas, textos sobre video, transcodificación a vertical, horarios e ideas → routes/factory-helpers.mjs
  const { learnedHoursFor, resolveLocalMediaFile, handleFactoryStatus, handleFactoryIdeas, nextReelPublishSlots, nextStoryPublishSlots, generateReelIdeasForFactory, transcodeToPortraitMp4, lowerThirdStyle } = mountFactoryHelpers(app, {
    __dirname, execFileAsync, clientMediaPayload
  });
  // Fábrica de Reels: búsqueda en Pixabay/Pexels, virales, audio de YouTube, dibujos, transcripción y biblioteca de guiones → routes/factory-stock-routes.mjs
  const { viralHunter } = mountFactoryStockRoutes(app, {
    contentQueue, isAvatarMaterial: (...args) => isAvatarMaterial(...args), isCloneMaterial: (...args) => isCloneMaterial(...args), buildClientPost, handleFactoryStatus, handleFactoryIdeas
  });
  // Cola de contenido: ajustes, clasificación de material, encolado y tick de la cola → routes/content-queue-helpers.mjs
  const { geminiKey, contentQueueSettings, isSeparateWorkMaterial, enqueueOrAutoReel, isAvatarMaterial, isCloneMaterial, localCopyOfMedia, probeDuration, queueKindFor, runContentQueueTick } = mountContentQueueHelpers(app, {
    __dirname, triggerAutoReelFromUploadedVideo: (...args) => triggerAutoReelFromUploadedVideo(...args), contentQueue, canClientPublishOrAutomate,
    get contentJobRunning() { return contentJobRunning; }, set contentJobRunning(v) { contentJobRunning = v; },
    activeBrowsers, productionOn, queueOrganizer, startContentJob: (...args) => startContentJob(...args), resolveLocalMediaFile, execFileAsync
  });
  // Cola de contenido: arranque y cierre de trabajos de la Fábrica oculta → routes/content-jobs.mjs
  const { startContentJob } = mountContentJobs(app, {
    __dirname, contentQueue,
    get contentJobRunning() { return contentJobRunning; }, set contentJobRunning(v) { contentJobRunning = v; },
    isAvatarMaterial, isSeparateWorkMaterial, geminiKey, localCopyOfMedia, probeDuration, nextReelPublishSlots,
    nextStoryPublishSlots, queueOrganizer, issueAdminToken, activeProcesses, appendLog, approvalStatus,
    contentQueueSettings, triggerAutoReelFromUploadedVideo: (...args) => triggerAutoReelFromUploadedVideo(...args)
  });
  // Cola de contenido: listado, producción en vivo, ajustes, correr y borrar → routes/content-queue-routes.mjs
  mountContentQueueRoutes(app, {
    contentQueue, get contentJobRunning() { return contentJobRunning; }, activeProcesses, contentQueueSettings,
    queueOrganizer, isSeparateWorkMaterial, queueKindFor, runContentQueueTick
  });

  // ═══════════════════════════════════════════════════════════════
  // 📈 Medición de cada publicación + aprendizaje semanal con Gemini
  // ═══════════════════════════════════════════════════════════════
  const METRICS_MIN_AGE_MS = 24 * 3600_000;   // antes de 24 h los números no dicen mucho
  const METRICS_MAX_AGE_MS = 21 * 86_400_000; // después de 3 semanas ya no cambian
  const METRICS_REFRESH_MS = 48 * 3600_000;   // cada reel se vuelve a medir cada 2 días mientras tanto
  const METRICS_ATTEMPT_COOLDOWN_MS = 12 * 3600_000; // si no hubo coincidencia o falló, no reintentar cada 20 min
  let metricsJobRunning = null;
  // Métricas de posts (API y navegador), insights de crecimiento y su tick → routes/growth-metrics-routes.mjs
  const { runGrowthTick } = mountGrowthMetricsRoutes(app, {
    METRICS_MIN_AGE_MS, METRICS_MAX_AGE_MS, METRICS_REFRESH_MS, METRICS_ATTEMPT_COOLDOWN_MS,
    get metricsJobRunning() { return metricsJobRunning; }, set metricsJobRunning(v) { metricsJobRunning = v; },
    activeProcesses, appendLog, isIgBrowserBotsSuspended, activeBrowsers, __dirname, resolveClientSessionFile,
    geminiKey, get contentJobRunning() { return contentJobRunning; }
  });

  // ═══════════════════════════════════════════════════════════════
  // 🎥 Ronda diaria de videos con Meta AI (cliente por cliente)
  // Cada cliente genera sus videos del día (por defecto 5) con SU sesión de Meta si la tiene,
  // o con la cuenta de la agencia. Los clips de una campaña se guardan agrupados y la cola de
  // creación los une en un reel. La ronda recorre los clientes activos, uno por vez, y al día
  // siguiente vuelve a empezar.
  // ═══════════════════════════════════════════════════════════════
  const META_ROUND_FILE = path.join(DATA_DIR, 'meta-ai-round.json');
  let metaJobRunning = null; // { clientId, startedAt, account, phase }
  // Meta AI: rondas de generación, regímenes de publicación y ajustes → routes/meta-ai-routes.mjs
  const { metaAccountFor, readMetaRound, saveMetaRound, startMetaJob, metaEligible, runMetaRoundTick, runRegimeTick } = mountMetaAiRoutes(app, {
    META_ROUND_FILE, canClientPublishOrAutomate, activeBrowsers,
    get metaJobRunning() { return metaJobRunning; }, set metaJobRunning(v) { metaJobRunning = v; },
    activeProcesses, geminiKey, appendLog, __dirname, registerAdminClientUpload,
    get contentJobRunning() { return contentJobRunning; },
    get metricsJobRunning() { return metricsJobRunning; }, contentQueueSettings
  });
  // Avatar: ganchos, configuración y generación de tomas del avatar → routes/avatar-routes.mjs
  const { avatarGenerateHandler } = mountAvatarRoutes(app, {
    getClientTokenFromReq, __dirname, activeBrowsers, activeProcesses, registerAdminClientUpload, appendLog
  });
  // Clon: frases, configuración y generación de tomas del clon → routes/clone-generation-routes.mjs
  const { cloneGenerateHandler, startCloneGeneration } = mountCloneGenerationRoutes(app, {
    activeBrowsers, __dirname, activeProcesses, appendLog, registerAdminClientUpload
  });
  // Clon: composición de subidas y clasificación de looks del avatar → routes/clone-compose-looks-routes.mjs
  const { cloneTalkRuns, composeCloneUploads } = mountCloneComposeLooksRoutes(app, {
    MEDIA_PROXY_HOSTS, geminiKey, registerAdminClientUpload
  });
  // Clon: charlas, plan de palabras, vestuario y charla diaria automática → routes/clone-talks-routes.mjs
  mountCloneTalksRoutes(app, {
    cloneTalkRuns, composeCloneUploads, startCloneGeneration, activeBrowsers
  });
  // Meta AI por cliente, regímenes del día, reel automático desde video subido y guardado de producciones → routes/reels-production-routes.mjs
  const { triggerAutoReelFromUploadedVideo } = mountReelsProductionRoutes(app, {
    metaAccountFor, readMetaRound, saveMetaRound, get metaJobRunning() { return metaJobRunning; },
    get contentJobRunning() { return contentJobRunning; },
    get metricsJobRunning() { return metricsJobRunning; }, activeBrowsers, startMetaJob, geminiKey,
    metaEligible, isSeparateWorkMaterial, resolveLocalMediaFile, probeDuration, generateReelIdeasForFactory,
    transcodeToPortraitMp4, lowerThirdStyle, nextReelPublishSlots, approvalStatus, execFileAsync,
    nextStoryPublishSlots, isAvatarMaterial, spawnPublisherBotForPost
  });
  // Fábrica de Reels: producción automática de reels → routes/reels-auto-produce-routes.mjs
  mountReelsAutoProduceRoutes(app, {
    isSeparateWorkMaterial, generateReelIdeasForFactory, nextReelPublishSlots, resolveLocalMediaFile,
    transcodeToPortraitMp4, spawnPublisherBotForPost
  });
  // Cola persistente de publicación (publicar posts, rondas de DMs, sync de Drive/Google Fotos) y su arranque → routes/publisher-queue.mjs
  mountPublisherQueue(app, {
    get publisherQueue() { return publisherQueue; }, set publisherQueue(v) { publisherQueue = v; },
    isIgBrowserBotsSuspended, isApiOnlyClient, activeProcesses, launchDmMonitorForClient,
    runDriveSyncForClient, runGooglePhotosSyncForClient, spawnPublisherBotForPost
  });
  // Automatizaciones en segundo plano: todos los ticks y temporizadores del puente (se arrancan una sola vez) → routes/automation-schedulers.mjs
  mountAutomationSchedulers(app, {
    canClientPublishOrAutomate, activeBrowsers, isIgBrowserBotsSuspended, shouldPublishViaApi, activeProcesses,
    spawnTikTokPublisherForPost, get publisherQueue() { return publisherQueue; }, controlOn,
    syncClientDmsViaApi, autoReplyUnreadDmsViaApi, isApiOnlyClient, contentQueue, runContentQueueTick,
    slotAllowed, startProvision, chromeLoginJobs, collectRobustClientInstagramStats, runMetaRoundTick,
    runRegimeTick, runAgencyProspectAutoTick, viralHunter, runGrowthTick, normalizeCleanIgHandle,
    isValidIgHandleFormat, runAutoMetaOnboarding, get autoCarouselBusy() { return autoCarouselBusy; },
    get insertNewCarouselsAtomic() { return insertNewCarouselsAtomic; }, registerAdminClientUpload,
    approvalStatus, get contentJobRunning() { return contentJobRunning; }, queueOrganizer,
    avatarGenerateHandler, getAiProviderBlockInfo: (...args) => getAiProviderBlockInfo(...args), launchChatgptCarouselForClient: (...args) => launchChatgptCarouselForClient(...args), contentQueueSettings,
    isAvatarMaterial, queueKindFor
  });
  // Interruptor de producción, agenda de automatizaciones, chat IA, crítica del director, evolución, stock, estudio de imágenes y pool de LLM local → routes/ai-tools-routes.mjs
  mountAiToolsRoutes(app, {
    productionOn, get contentJobRunning() { return contentJobRunning; }, activeBrowsers, contentQueue,
    get productionCache() { return productionCache; }, set productionCache(v) { productionCache = v; },
    runContentQueueTick
  });
  // Carruseles: fechas libres e inserción atómica, calendario, modo de producción, dibujos y bloqueos de proveedores de IA → routes/carousel-config-routes.mjs
  const { autoCarouselBusy, insertNewCarouselsAtomic, getAiProviderBlockInfo, markAiProviderBlocked } = mountCarouselConfigRoutes(app, {
    getClientTokenFromReq
  });
  // Carruseles con ChatGPT: lanzador del bot y rutas de generación → routes/chatgpt-carousel-routes.mjs
  const { launchChatgptCarouselForClient } = mountChatgptCarouselRoutes(app, {
    activeBrowsers, getAiProviderBlockInfo, activeProcesses, __dirname, appendLog, markAiProviderBlocked,
    registerAdminClientUpload, insertNewCarouselsAtomic, autoCarouselBusy
  });

  // ═══════════════════════════════════════════════════════════════
  // 🏢 Sala de Trabajo — Equipo visible, reportes diarios, cupos y revisión de jefes
  // ═══════════════════════════════════════════════════════════════
  const salaTrabajo = createSalaTrabajoService({
    historyPath: path.join(DATA_DIR, 'sala-trabajo-history.json')
  });

  app.get('/api/agency/admin/sala-trabajo', async (req, res) => {
    try {
      const db = readAgencyDB();
      const queueItems = contentQueue.list();
      const snapshot = await salaTrabajo.getSnapshot({ db, queueItems });
      return res.json({ success: true, ...snapshot });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/sala-trabajo/review', async (req, res) => {
    try {
      const bossId = String(req.body?.bossId || '').trim();
      const db = readAgencyDB();
      const queueItems = contentQueue.list();
      const review = await salaTrabajo.runBossReview({ bossId, db, queueItems, origin: 'manual' });
      return res.json({ success: true, review });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/sala-trabajo/idea-status', (req, res) => {
    const ideaId = String(req.body?.ideaId || '').trim();
    const status = String(req.body?.status || '').trim();
    if (!ideaId || !['aplicada', 'descartada', 'pendiente'].includes(status)) {
      return res.status(400).json({ success: false, error: 'Idea o estado inválido' });
    }
    const result = salaTrabajo.updateIdeaStatus(ideaId, status);
    return res.json({ success: result.ok, ...result });
  });

  app.put('/api/agency/admin/sala-trabajo/settings', (req, res) => {
    try {
      const body = req.body || {};
      const db = readAgencyDB();
      db.settings = db.settings || {};
      db.settings.contentQueue = { ...DEFAULT_QUEUE_SETTINGS, ...(db.settings.contentQueue || {}) };
      db.settings.metaRound = { ...(db.settings.metaRound || {}) };
      db.settings.salaTrabajo = { ...(db.settings.salaTrabajo || {}) };
      if (body.autoPublish !== undefined) db.settings.contentQueue.autoPublish = Boolean(body.autoPublish);
      if (body.autoApproveScore !== undefined) {
        const n = Number(body.autoApproveScore);
        if (Number.isFinite(n)) db.settings.contentQueue.autoApproveScore = Math.max(50, Math.min(100, Math.round(n)));
      }
      if (body.minScore !== undefined) {
        const n = Number(body.minScore);
        if (Number.isFinite(n)) db.settings.contentQueue.minScore = Math.max(0, Math.min(100, Math.round(n)));
      }
      if (body.metaRoundEnabled !== undefined) db.settings.metaRound.enabled = Boolean(body.metaRoundEnabled);
      if (['09:00', '18:00', 'manual'].includes(String(body.reviewSchedule || ''))) {
        db.settings.salaTrabajo.reviewSchedule = String(body.reviewSchedule);
      }
      if (body.sectors && typeof body.sectors === 'object') {
        const allowedSectors = new Set(['Contenido', 'Video', 'Diseño', 'Crecimiento', 'Estrategia', 'Relación', 'Técnica']);
        const nextSectors = { ...(db.settings.salaTrabajo.sectors || {}) };
        for (const [k, v] of Object.entries(body.sectors)) {
          if (!allowedSectors.has(k) || !v || typeof v !== 'object') continue;
          nextSectors[k] = {
            active: v.active !== undefined ? Boolean(v.active) : true,
            engine: String(v.engine || '').slice(0, 80)
          };
        }
        db.settings.salaTrabajo.sectors = nextSectors;
      }
      saveAgencyDB(db);
      return res.json({
        success: true,
        settings: {
          autoPublish: Boolean(db.settings.contentQueue.autoPublish),
          autoApproveScore: Number(db.settings.contentQueue.autoApproveScore) || 85,
          minScore: Number(db.settings.contentQueue.minScore) || 80,
          metaRoundEnabled: Boolean(db.settings.metaRound.enabled),
          reviewSchedule: String(db.settings.salaTrabajo.reviewSchedule || '09:00'),
          sectors: db.settings.salaTrabajo.sectors || {}
        }
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/sala-trabajo/test-opencode', async (req, res) => {
    try {
      const out = await callOpenCodeCli({
        systemPrompt: 'Sos Lucas Cabrera, auditor de Studio KS Marketing. Respondé en una frase corta y simple en español sin tecnicismos.',
        userPrompt: 'Confirmá que estás activo y listo para auditar la agencia.',
        timeoutMs: 25_000
      });
      if (!out?.text) return res.status(503).json({ success: false, error: 'OpenCode no respondió en este momento.' });
      return res.json({ success: true, model: out.model, reply: out.text.slice(0, 260) });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // ═══════════════════════════════════════════════════════════════
  // 💬 Sala General del Equipo IA (Círculo de Crecimiento · chat flotante)
  // ═══════════════════════════════════════════════════════════════
  const teamChatPath = path.join(DATA_DIR, 'team-chat-history.json');
  let roundtableBusy = false;

  app.get('/api/agency/admin/team-chat', (req, res) => {
    try {
      const limit = Number(req.query?.limit) || 60;
      const room = String(req.query?.room || 'all').trim().toLowerCase();
      return res.json({ success: true, ...readTeamChat({ room, limit, filePath: teamChatPath }) });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/agency/admin/team-chat/brain', (req, res) => {
    try {
      const snap = readTeamChat({ room: 'cerebro', limit: 40, filePath: teamChatPath });
      return res.json({ success: true, brainRules: snap.brainRules || [], messages: snap.messages || [], lastSupervisionAt: snap.lastSupervisionAt });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/team-chat/message', (req, res) => {
    try {
      const { from, text, tag, room, engine } = req.body || {};
      const entry = postTeamMessage({ from, text, tag, room, engine, filePath: teamChatPath });
      if (!entry) return res.status(400).json({ success: false, error: 'Mensaje vacío.' });
      return res.json({ success: true, message: entry });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/team-chat/post-production', async (req, res) => {
    if (roundtableBusy) return res.json({ success: true, queued: false, busy: true });
    roundtableBusy = true;
    try {
      const body = req.body || {};
      const out = await runPostProductionDebrief({
        niche: String(body.niche || '').trim().slice(0, 80) || 'general',
        okCount: Math.max(0, Math.trunc(Number(body.okCount) || 0)),
        failCount: Math.max(0, Math.trunc(Number(body.failCount) || 0)),
        avgScore: body.avgScore != null && Number.isFinite(Number(body.avgScore)) ? Number(body.avgScore) : null,
        issues: Array.isArray(body.issues) ? body.issues.slice(0, 5) : [],
        filePath: teamChatPath
      });
      return res.json({ success: true, ...out });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    } finally {
      roundtableBusy = false;
    }
  });

  app.post('/api/agency/admin/team-chat/roundtable', async (req, res) => {
    if (roundtableBusy) return res.status(429).json({ success: false, error: 'Ya hay una ronda de aprendizaje en curso.' });
    roundtableBusy = true;
    try {
      const db = readAgencyDB();
      const queueItems = contentQueue.list();
      const niche = String(req.body?.niche || '').trim().slice(0, 80);
      const topic = String(req.body?.topic || '').trim().slice(0, 160);
      const out = await runGrowthRoundtable({ niche, topic, db, queueItems, filePath: teamChatPath });
      return res.json({ success: true, ...out });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    } finally {
      roundtableBusy = false;
    }
  });

  app.post('/api/agency/admin/team-chat/send', async (req, res) => {
    try {
      const text = String(req.body?.text || '').trim();
      if (!text) return res.status(400).json({ success: false, error: 'Escribí un mensaje para el equipo.' });
      const db = readAgencyDB();
      const queueItems = contentQueue.list();
      const out = await replyToOwnerMessage({ text, db, queueItems, filePath: teamChatPath });
      return res.json({ success: true, ...out });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // ═══════════════════════════════════════════════════════════════
  // 🎬 Banco Vivo de Ideas y Guiones por Perfil (listos para el Director)
  // ═══════════════════════════════════════════════════════════════
  const ideaBankPath = path.join(DATA_DIR, 'video-idea-bank.json');
  let ideaBankBusy = false;

  app.get('/api/agency/admin/idea-bank', (req, res) => {
    try {
      const clientId = String(req.query?.clientId || '').trim();
      const niche = String(req.query?.niche || '').trim();
      const status = String(req.query?.status || '').trim();
      const limit = Number(req.query?.limit) || 100;
      return res.json({ success: true, ...listVideoIdeas({ clientId, niche, status, limit, filePath: ideaBankPath }) });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/idea-bank', (req, res) => {
    try {
      const body = req.body || {};
      const entry = addVideoIdea(body, { filePath: ideaBankPath });
      if (!entry) return res.status(400).json({ success: false, error: 'Falta título o gancho (o ya existe un guion con ese gancho en el perfil).' });
      return res.json({ success: true, idea: entry });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.patch('/api/agency/admin/idea-bank/:id', (req, res) => {
    try {
      const updated = updateVideoIdea(req.params.id, req.body || {}, { filePath: ideaBankPath });
      if (!updated) return res.status(404).json({ success: false, error: 'Idea o guion no encontrado.' });
      return res.json({ success: true, idea: updated });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.delete('/api/agency/admin/idea-bank/:id', (req, res) => {
    try {
      const ok = deleteVideoIdea(req.params.id, { filePath: ideaBankPath });
      if (!ok) return res.status(404).json({ success: false, error: 'Idea o guion no encontrado.' });
      return res.json({ success: true, removed: true });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/idea-bank/generate', async (req, res) => {
    if (ideaBankBusy) return res.status(429).json({ success: false, error: 'El equipo ya está generando ideas en este momento.' });
    ideaBankBusy = true;
    try {
      const db = readAgencyDB();
      const clients = Array.isArray(db?.clients) ? db.clients : [];
      const targetId = String(req.body?.clientId || '').trim();
      const count = Math.max(1, Math.min(5, Number(req.body?.count) || 3));
      const targets = targetId ? clients.filter(c => c.id === targetId) : clients;
      if (!targets.length) return res.status(404).json({ success: false, error: 'No se encontró el perfil.' });
      const results = [];
      for (const client of targets) {
        try {
          const out = await generateIdeasForProfile({ client, count, filePath: ideaBankPath });
          results.push({ clientId: client.id, clientName: client.name || client.businessName, added: out.added.length, model: out.model });
        } catch (clientErr) {
          results.push({ clientId: client.id, clientName: client.name || client.businessName, added: 0, error: clientErr.message });
        }
      }
      return res.json({ success: true, results });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    } finally {
      ideaBankBusy = false;
    }
  });

  app.post('/api/agency/admin/idea-bank/review', async (req, res) => {
    if (ideaBankBusy) return res.status(429).json({ success: false, error: 'El equipo ya está revisando guiones en este momento.' });
    ideaBankBusy = true;
    try {
      const clientId = String(req.body?.clientId || '').trim();
      const limit = Math.max(1, Math.min(15, Number(req.body?.limit) || 10));
      const out = await reviewIdeasWithAI({ clientId, limit, filePath: ideaBankPath });
      return res.json({ success: true, ...out });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    } finally {
      ideaBankBusy = false;
    }
  });

  app.post('/api/agency/admin/idea-bank/:id/send-to-director', (req, res) => {
    try {
      const list = listVideoIdeas({ limit: 250, filePath: ideaBankPath });
      const idea = list.ideas.find(i => i.id === req.params.id);
      if (!idea) return res.status(404).json({ success: false, error: 'Idea no encontrada.' });
      if (idea.status === 'descartada') return res.status(400).json({ success: false, error: 'Esta idea está descartada. Cambiale el estado antes de enviarla.' });
      if (!idea.hook && !(idea.beats || []).length) return res.status(400).json({ success: false, error: 'La idea no tiene gancho ni bloques de guion cargados.' });
      const targetFormat = String(req.body?.format || idea.format || 'reel').trim();
      const blueprint = buildDirectorBlueprint(idea, targetFormat);
      updateVideoIdea(idea.id, { status: 'aprobada', format: blueprint.format }, { filePath: ideaBankPath });
      return res.json({ success: true, blueprint });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/idea-bank/:id/produce', (req, res) => {
    try {
      const list = listVideoIdeas({ limit: 250, filePath: ideaBankPath });
      const idea = list.ideas.find(i => i.id === req.params.id);
      if (!idea) return res.status(404).json({ success: false, error: 'Idea no encontrada.' });
      if (idea.status === 'descartada') return res.status(400).json({ success: false, error: 'Esta idea está descartada.' });
      if (!idea.hook && !(idea.beats || []).length) return res.status(400).json({ success: false, error: 'La idea no tiene gancho ni guion.' });
      const target = String(req.body?.target || idea.format || 'reel').toLowerCase() === 'carrusel' ? 'carrusel' : 'reel';
      const blueprint = buildDirectorBlueprint(idea, target);
      updateVideoIdea(idea.id, { status: 'aprobada', format: target }, { filePath: ideaBankPath });
      return res.json({ success: true, target, sector: blueprint.targetSector, blueprint });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/idea-bank/from-prompt', async (req, res) => {
    try {
      const prompt = String(req.body?.prompt || '').trim();
      if (!prompt || prompt.length < 5) return res.status(400).json({ success: false, error: 'Contame de qué querés el reel o carrusel.' });
      const format = String(req.body?.format || 'reel').toLowerCase() === 'carrusel' ? 'carrusel' : 'reel';
      const db = readAgencyDB();
      const client = (db?.clients || []).find(c => c.id === String(req.body?.clientId || '').trim()) || { id: '', name: 'Estudio', niche: String(req.body?.niche || 'general') };

      if (format === 'carrusel') {
        const nicheLabel = String(client.niche || req.body?.niche || 'general').trim();
        const sysPrompt = [
          `Sos el estratega editorial de carruseles para Instagram de una agencia profesional.`,
          `Tu objetivo es crear carruseles ESTÁTICOS de feed (5 a 6 láminas) que generen RETENCIÓN REAL: que la gente deslice hasta el final, aprenda algo concreto, lo guarde y lo comparta.`,
          `Estructura obligatoria:`,
          `- Lámina 1 (Portada): título claro y potente que plantee un problema real, un mito común o una promesa concreta que invite a deslizar.`,
          `- Láminas 2 a 4 (Desarrollo): explicá los puntos importantes del tema. Contá la problemática real, por qué pasa y cómo solucionarlo paso a paso con consejos accionables.`,
          `- Última lámina (Resumen): síntesis breve + invitación natural a guardar el carrusel o contar su experiencia en comentarios.`,
          `Reglas estrictas:`,
          `- PROHIBIDO usar palabras internas de guion como "Gancho", "Hook", "Giro", "Prueba", "Costo", "Agitación", "CTA", "Cierre" como título o etiqueta visible.`,
          `- PROHIBIDO decir "reel" o "video": esto es un carrusel estático de imágenes para feed.`,
          `- PROHIBIDO inventar cifras, ganancias o porcentajes falsos (ej: "+150%", "perdiste $2.000").`,
          `- Español rioplatense claro, directo, humano y fácil de leer en celular.`,
          `- PROHIBIDO usar emojis, símbolos raros o números en cajita (como 1⃣, 2⃣, 3⃣). Para enumerar usá solo "1.", "2.", "3." o texto limpio.`,
          `- Cada lámina lleva una frase principal corta (máx. 10-12 palabras), una bajada clara (1 línea opcional que explique el punto) y una búsqueda breve en inglés (imageQuery) para una foto limpia SIN TEXTO en Pixabay/Pexels (o "" si queda mejor sin foto).`,
          `Respondé SOLO JSON válido con esta forma exacta:`,
          `{"title":"...","hook":"...","cta":"...","caption":"...","slides":[{"slide":1,"role":"Portada","headline":"...","sub":"...","imageQuery":"..."}]}`
        ].join('\n');
        const userPrompt = `Rubro: ${nicheLabel}\nCliente: ${client.name || 'Marca'}\nPedido: ${prompt}\nArmá un carrusel de 5 láminas de alto valor y retención.`;
        const tryGenCarousel = async (profileName, timeoutMs) => {
          const llmRes = await callFreeLlmApi({
            systemPrompt: sysPrompt,
            userPrompt,
            profile: profileName,
            maxTokens: 1300,
            temperature: 0.65,
            timeoutMs
          }).catch(() => null);
          const rawText = String(llmRes?.text || llmRes?.content || '').trim();
          let parsed = null;
          try {
            const m = rawText.match(/\{[\s\S]*\}/);
            if (m) parsed = JSON.parse(m[0]);
          } catch {}
          return { parsed, llmRes };
        };
        let { parsed, llmRes } = await tryGenCarousel('fast', 25_000);
        if (!parsed || !Array.isArray(parsed.slides) || parsed.slides.length < 4) {
          ({ parsed, llmRes } = await tryGenCarousel('quality', 32_000));
        }
        if (parsed && Array.isArray(parsed.slides) && parsed.slides.length >= 4) {
          const forbiddenRole = /\b(gancho|hook|giro|prueba|costo|agitaci[oó]n|desarrollo|cta|cierre)\b/i;
          const cleanSlides = parsed.slides.slice(0, 6).map((s, idx) => {
            const rawRole = String(s.role || '').trim();
            const safeRole = rawRole && !forbiddenRole.test(rawRole)
              ? rawRole
              : (idx === 0 ? 'Portada' : idx === parsed.slides.length - 1 ? 'Resumen' : `Punto ${idx}`);
            return {
              slide: idx + 1,
              role: stripBrokenGlyphs(safeRole),
              headline: stripBrokenGlyphs(String(s.headline || s.title || '').replace(/\b(gancho|hook)\b[:\s-]*/gi, '').replace(/\breel\b/gi, 'carrusel')),
              sub: stripBrokenGlyphs(String(s.sub || s.body || '').replace(/\b(gancho|hook)\b[:\s-]*/gi, '').replace(/\breel\b/gi, 'carrusel')),
              imageQuery: String(s.imageQuery || '').trim()
            };
          }).filter(s => s.headline);
          if (cleanSlides.length >= 2) {
            const hookTitle = String(parsed.hook || parsed.title || cleanSlides[0].headline).trim();
            const draftBlueprint = {
              format: 'carrusel',
              targetSector: 'carruseles',
              title: String(parsed.title || hookTitle).slice(0, 90),
              hook: hookTitle,
              script: cleanSlides.map(s => `${s.headline}${s.sub ? ` — ${s.sub}` : ''}`).join('\n'),
              slides: cleanSlides,
              beats: cleanSlides.map((s, idx) => ({
                role: s.role,
                text: s.headline,
                sub: s.sub,
                visual: s.imageQuery
              })),
              cta: String(parsed.cta || 'Guardá este carrusel para tenerlo a mano cuando lo necesites.').replace(/\breel\b/gi, 'carrusel'),
              caption: String(parsed.caption || '').replace(/\breel\b/gi, 'carrusel'),
              niche: nicheLabel
            };
            const audited = await auditAndUpgradeBlueprintWithAgents({ blueprint: draftBlueprint, format: 'carrusel', client, prompt });
            const blueprint = audited.blueprint;
            try {
              postTeamMessage({ room: 'fabrica', from: 'valentina-rios', tag: 'guiones', text: `Carrusel armado para ${client.name || 'la cuenta'}: «${blueprint.title}» (${(blueprint.slides || []).length} láminas).`, engine: llmRes?.model || '' });
              postTeamMessage({ room: 'fabrica', from: 'bruno-acosta', tag: 'calidad', text: `Revisión editorial carrusel (${audited.audit.score}/100): ${audited.audit.notes}`, engine: audited.audit.model || '' });
            } catch {}
            return res.json({ success: true, idea: { title: blueprint.title, format: 'carrusel' }, blueprint, audit: audited.audit, model: llmRes?.model || 'equipo IA' });
          }
        }
      }

      let out = await generateIdeasForProfile({
        client: { ...client, niche: `${client.niche || 'general'} — Pedido puntual: ${prompt}` },
        count: 1,
        filePath: ideaBankPath
      });
      if (!out?.added?.[0]) {
        await new Promise(r => setTimeout(r, 800));
        out = await generateIdeasForProfile({
          client: { ...client, niche: `${client.niche || 'general'} — Pedido puntual: ${prompt}` },
          count: 1,
          filePath: ideaBankPath
        });
      }
      const idea = out?.added?.[0];
      if (!idea) return res.status(500).json({ success: false, error: 'El equipo no pudo armar el guion en este momento. Probá de nuevo.' });
      const draftBlueprint = buildDirectorBlueprint({ ...idea, format }, format);
      const audited = await auditAndUpgradeBlueprintWithAgents({ blueprint: draftBlueprint, format, client, prompt });
      const blueprint = audited.blueprint;
      updateVideoIdea(idea.id, {
        format,
        title: blueprint.title.slice(0, 90),
        hook: blueprint.hook,
        cta: blueprint.cta,
        beats: blueprint.beats,
        score: audited.audit.score,
        reviewNotes: audited.audit.notes,
        status: audited.audit.score >= 75 ? 'aprobada' : 'en_revision',
        source: 'pedido_fabrica'
      }, { filePath: ideaBankPath });
      try {
        postTeamMessage({ room: 'fabrica', from: 'valentina-rios', tag: 'guiones', text: `Guion ${format} listo para ${client.name || 'la cuenta'}: «${blueprint.hook}».`, engine: out.model || '' });
        postTeamMessage({ room: 'fabrica', from: 'bruno-acosta', tag: 'calidad', text: `Revisión guion (${audited.audit.score}/100): ${audited.audit.notes}`, engine: audited.audit.model || '' });
      } catch {}
      return res.json({ success: true, idea: { ...idea, format, title: blueprint.title, hook: blueprint.hook }, blueprint, audit: audited.audit, model: out.model });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // ═══════════════════════════════════════════════════════════════
  // 💬 WhatsApp Business Cloud API (Meta) + Agente Julieta Morales
  // ═══════════════════════════════════════════════════════════════
  const whatsappSetupInfo = (req, db) => {
    const meta = resolveMetaConfig(db?.settings);
    const proto = String(req.get('x-forwarded-proto') || req.protocol || 'http').split(',')[0].trim();
    return {
      appId: meta.appId || process.env.WHATSAPP_APP_ID || '774728925442791',
      configId: String(process.env.WHATSAPP_EMBEDDED_CONFIG_ID || '1019039360858666'),
      canUseQr: Boolean(meta.appId && meta.appSecret),
      // Meta exige una URL pública: en local hay que publicar el puente (túnel) o usar el dominio de producción
      webhookUrl: String(process.env.WHATSAPP_WEBHOOK_URL || `${proto}://${req.get('host')}/api/agency/whatsapp/webhook`),
      verifyToken: defaultVerifyToken()
    };
  };

  app.get('/api/agency/admin/clients/:id/whatsapp', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
    return res.json({
      success: true,
      whatsapp: publicWhatsappConfig(client.whatsappConfig),
      recentLog: Array.isArray(client.whatsappLog) ? client.whatsappLog.slice(0, 20) : [],
      setup: whatsappSetupInfo(req, db)
    });
  });

  // Alta por QR (Embedded Signup de Meta): canje del código, registro del número y suscripción del webhook
  app.post('/api/agency/admin/clients/:id/whatsapp/connect-code', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = (db.clients || []).find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
      const meta = resolveMetaConfig(db?.settings);
      if (!meta.appId || !meta.appSecret) {
        return res.status(400).json({ success: false, error: 'Falta configurar META_APP_ID y META_APP_SECRET para conectar por QR.' });
      }
      const code = String(req.body?.code || '').trim();
      if (!code) return res.status(400).json({ success: false, error: 'Meta no devolvió el código de autorización.' });
      const out = await connectWhatsappFromSignup({
        code,
        wabaId: req.body?.wabaId || '',
        phoneNumberId: req.body?.phoneNumberId || '',
        appId: meta.appId,
        appSecret: meta.appSecret,
        pin: req.body?.pin || ''
      });
      client.whatsappConfig = normalizeWhatsappConfig(out.patch, client.whatsappConfig);
      saveAgencyDB(db);
      const failed = out.steps.filter(s => !s.ok);
      return res.json({
        success: true,
        whatsapp: publicWhatsappConfig(client.whatsappConfig),
        steps: out.steps,
        warning: failed.length
          ? `Quedó guardado, pero revisá: ${failed.map(s => `${s.step}${s.detail ? ` (${s.detail})` : ''}`).join(', ')}.`
          : ''
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/agency/admin/clients/:id/whatsapp/numbers', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = (db.clients || []).find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
      const cfg = normalizeWhatsappConfig(client.whatsappConfig);
      if (!cfg.wabaId || !cfg.accessToken) {
        return res.status(400).json({ success: false, error: 'Primero conectá la cuenta (falta WABA ID o token).' });
      }
      const numbers = await listWabaPhoneNumbers({ wabaId: cfg.wabaId, accessToken: cfg.accessToken });
      return res.json({ success: true, numbers });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/clients/:id/whatsapp/disconnect', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
    client.whatsappConfig = {
      ...normalizeWhatsappConfig({}, client.whatsappConfig),
      enabled: false,
      accessToken: '',
      phoneNumberId: '',
      wabaId: '',
      displayPhone: '',
      verifiedName: '',
      connectedAt: ''
    };
    saveAgencyDB(db);
    return res.json({ success: true, whatsapp: publicWhatsappConfig(client.whatsappConfig) });
  });

  app.put('/api/agency/admin/clients/:id/whatsapp', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
    client.whatsappConfig = normalizeWhatsappConfig(req.body || {}, client.whatsappConfig);
    saveAgencyDB(db);
    return res.json({ success: true, whatsapp: publicWhatsappConfig(client.whatsappConfig) });
  });

  app.post('/api/agency/admin/clients/:id/whatsapp/test-reply', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = (db.clients || []).find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
      const message = String(req.body?.message || '').trim();
      if (!message) return res.status(400).json({ success: false, error: 'Escribí un mensaje de prueba.' });
      const out = await generateWhatsappReply({ client, incomingText: message, history: req.body?.history || [] });
      return res.json({ success: true, ...out });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // Guía interactiva paso a paso con Lucas Cabrera para conectar WhatsApp real
  app.post('/api/agency/admin/clients/:id/whatsapp/guide', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = (db.clients || []).find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
      const question = String(req.body?.question || 'Guiame paso a paso para conectar WhatsApp real.').trim();
      const pub = publicWhatsappConfig(client.whatsappConfig);
      const setup = whatsappSetupInfo(req, db);
      const missing = whatsappMissingSteps(pub);
      const systemPrompt = buildTrainedSystemPrompt('system_auditor', {
        extraRules: 'Sos Lucas Cabrera acompañando al dueño paso a paso para conectar un número REAL de WhatsApp Business (API Oficial de Meta) en este panel. Hablá en español rioplatense claro, cálido, práctico, SIN jerga complicada. Respondé en 3 a 5 líneas cortas concretas indicando exactamente el próximo clic o dato que falta.'
      });
      const userPrompt = [
        `Cliente: ${client.businessName || client.name}.`,
        `Estado actual: ${pub.connected ? 'CONECTADO' : 'Faltan datos'}.`,
        missing.length ? `Pendiente: ${missing.join(', ')}.` : 'Todo cargado, falta solo verificar el webhook en Meta Developers y mandar un mensaje de prueba.',
        `El botón "Conectar WhatsApp con QR" hace todo solo (token, registro del número y webhook).${setup.canUseQr ? '' : ' OJO: falta META_APP_ID/META_APP_SECRET, así que el QR no va a poder completar la conexión.'}`,
        `Si lo hace a mano: Webhook URL ${setup.webhookUrl}. Verify token: ${pub.verifyToken}.`,
        `Pregunta del dueño: "${question}"`
      ].join('\n');
      const ai = await callFreeLlmApi({ systemPrompt, userPrompt, profile: 'fast', temperature: 0.45, maxTokens: 320, timeoutMs: 20_000 });
      const reply = String(ai?.text || '').trim()
        || (missing.length
          ? `Vamos paso a paso 😊 Ahora mismo te falta cargar: ${missing.join(', ')}. Entrá a developers.facebook.com → tu App → WhatsApp → Configuración de la API, copiá esos datos, pegalos a la izquierda y tocá "Guardar configuración".`
          : '¡Ya tenés todo cargado! Solo falta pegar la URL del webhook y el token de verificación en developers.facebook.com y mandarte un mensaje de prueba.');
      return res.json({ success: true, reply, missing, connected: pub.connected });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // Verificación de webhook oficial de Meta WhatsApp
  app.get('/api/agency/whatsapp/webhook', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    const db = readAgencyDB();
    const matches = (db.clients || []).some(c => c.whatsappConfig?.verifyToken && c.whatsappConfig.verifyToken === token)
      || token === (process.env.WHATSAPP_VERIFY_TOKEN || 'ks_whatsapp_verify');
    if (mode === 'subscribe' && matches) return res.status(200).send(String(challenge || ''));
    return res.sendStatus(403);
  });

  // Recepción de mensajes reales de WhatsApp → respuesta automática con Julieta si el cliente lo tiene habilitado
  app.post('/api/agency/whatsapp/webhook', async (req, res) => {
    res.sendStatus(200);
    try {
      const entry = req.body?.entry?.[0]?.changes?.[0]?.value;
      const phoneNumberId = String(entry?.metadata?.phone_number_id || '');
      const msg = entry?.messages?.[0];
      if (!phoneNumberId || !msg || msg.type !== 'text') return;
      const from = String(msg.from || '');
      const incomingText = String(msg.text?.body || '').trim();
      if (!from || !incomingText) return;
      const db = readAgencyDB();
      const client = (db.clients || []).find(c => c.whatsappConfig?.enabled && c.whatsappConfig?.phoneNumberId === phoneNumberId);
      if (!client || !client.whatsappConfig?.autoReply) return;
      const out = await generateWhatsappReply({ client, incomingText });
      if (out.reply && client.whatsappConfig.accessToken) {
        await sendWhatsappCloudText({
          phoneNumberId,
          accessToken: client.whatsappConfig.accessToken,
          to: from,
          text: out.reply
        });
      }
      client.whatsappLog = [
        { at: new Date().toISOString(), from, incoming: incomingText, reply: out.reply, handoff: out.handoff },
        ...(Array.isArray(client.whatsappLog) ? client.whatsappLog : [])
      ].slice(0, 60);
      saveAgencyDB(db);
    } catch {}
  });

  // ═══════════════════════════════════════════════════════════════
  // 📊 Asesor Diario de Métricas Reales y Plan de Publicación
  // ═══════════════════════════════════════════════════════════════
  const growthHistoryPath = path.join(DATA_DIR, 'growth-metrics-history.json');

  app.get('/api/agency/admin/growth-advisor', (req, res) => {
    try {
      const db = readAgencyDB();
      const clients = Array.isArray(db?.clients) ? db.clients : [];
      const clientId = String(req.query?.clientId || '').trim();
      if (clientId) {
        const client = clients.find(c => c.id === clientId);
        if (!client) return res.status(404).json({ success: false, error: 'Perfil no encontrado.' });
        return res.json({ success: true, ...getClientGrowthSnapshot(clientId, { client, filePath: growthHistoryPath }) });
      }
      const all = clients.map(c => ({
        clientId: c.id,
        clientName: c.name || c.businessName,
        ...getClientGrowthSnapshot(c.id, { client: c, filePath: growthHistoryPath })
      }));
      return res.json({ success: true, clients: all });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/growth-advisor/analyze', async (req, res) => {
    try {
      const db = readAgencyDB();
      const clients = Array.isArray(db?.clients) ? db.clients : [];
      const targetId = String(req.body?.clientId || '').trim();
      const targets = targetId ? clients.filter(c => c.id === targetId) : clients;
      if (!targets.length) return res.status(404).json({ success: false, error: 'Perfil no encontrado.' });
      const results = [];
      for (const client of targets) {
        const entry = await analyzeClientGrowth({ client, filePath: growthHistoryPath, useAI: req.body?.useAI !== false });
        results.push({ clientId: client.id, clientName: client.name || client.businessName, entry });
      }
      return res.json({ success: true, results });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  const checkContinuousRoundtable = () => {
    if (roundtableBusy) return;
    try {
      // Charla y mejora automática constante (cada 2 hs entre las 8:00 y 23:00 AR) sin que nadie apriete botones
      if (!shouldRunContinuousRoundtable(new Date(), teamChatPath, 120)) return;
      roundtableBusy = true;
      const db = readAgencyDB();
      const queueItems = contentQueue.list();
      const clients = Array.isArray(db?.clients) ? db.clients : [];
      const hourSlot = new Date().getHours();
      const pickClient = clients.length ? clients[hourSlot % clients.length] : null;
      const niche = String(pickClient?.niche || 'trading').trim();
      runGrowthRoundtable({ niche, db, queueItems, filePath: teamChatPath })
        .then(async () => {
          if (pickClient && !ideaBankBusy) {
            ideaBankBusy = true;
            try {
              const snap = listVideoIdeas({ clientId: pickClient.id, filePath: ideaBankPath });
              const readyCount = (snap.counts?.lista || 0) + (snap.counts?.aprobada || 0);
              if (readyCount < 3) {
                await generateIdeasForProfile({ client: pickClient, count: 2, filePath: ideaBankPath });
              }
              // Auto-revisión y auto-aprobación (80+ aprobada y rutada a su sector; <65 en revisión)
              await reviewIdeasWithAI({ clientId: pickClient.id, limit: 8, filePath: ideaBankPath });
              // Estudio diario de métricas reales guardado en el historial de aprendizaje
              await analyzeClientGrowth({ client: pickClient, filePath: growthHistoryPath, useAI: true });
            } finally {
              ideaBankBusy = false;
            }
          }
        })
        .catch(() => {})
        .finally(() => { roundtableBusy = false; });
    } catch {
      roundtableBusy = false;
    }
  };
  setTimeout(checkContinuousRoundtable, 90_000).unref();
  setInterval(checkContinuousRoundtable, 20 * 60_000).unref();

  // Revisión automática 1 vez por día (después de las 9:00 AR, alternando Gemini y Claude)
  let salaReviewBusy = false;
  const checkDailySalaReview = () => {
    if (salaReviewBusy) return;
    try {
      if (!salaTrabajo.shouldRunAutoDailyReview()) return;
      salaReviewBusy = true;
      const db = readAgencyDB();
      const queueItems = contentQueue.list();
      salaTrabajo.runBossReview({ db, queueItems, origin: 'auto_daily' })
        .catch(() => {})
        .finally(() => { salaReviewBusy = false; });
    } catch {
      salaReviewBusy = false;
    }
  };
  setTimeout(checkDailySalaReview, 90_000).unref();
  setInterval(checkDailySalaReview, 30 * 60_000).unref();
}
