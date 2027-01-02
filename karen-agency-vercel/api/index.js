import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import zlib from 'zlib';
import { AsyncLocalStorage } from 'async_hooks';
import { createSplitStore } from './_shared/split-db-store.mjs';
import { applyRetention } from './_shared/db-retention.mjs';
import { mergePcFleet, normalizePcFleet, PRINCIPAL_PC, SECOND_PC } from './_shared/pc-fleet.mjs';
import { computeSyncHash, stripDbForSync } from './_shared/sync-hash.mjs';
import { driveFileIdFor, driveViewUrl, fetchDriveThumbnail } from './_shared/drive-media.mjs';
import { neon } from '@neondatabase/serverless';
import {
  resolveComposioApiKey,
  getClientInstagramConnection,
  createInstagramAuthLink,
  fetchComposioInstagramAnalytics
} from './composio-instagram.mjs';
import {
  resolveMetaConfig,
  createInstagramOAuthUrl,
  connectWithAuthCode,
  refreshLongLivedToken,
  checkInstagramAppSecret,
  publishToInstagram,
  getInstagramAnalytics,
  getInstagramPublishingLimit,
  applyMetaAnalyticsToClient
} from './meta-instagram-api.mjs';
import {
  normalizeWhatsappConfig,
  publicWhatsappConfig,
  whatsappMissingSteps,
  defaultVerifyToken,
  verifyMetaSignature,
  connectWhatsappFromSignup,
  listWabaPhoneNumbers,
  generateWhatsappReply,
  sendWhatsappCloudText
} from './_shared/whatsapp-agent.mjs';
import { buildTodayInbox, recordLeadContact, applyClientFeedback, buildMonthlyReport } from './_shared/agency-insights.mjs';
import {
  buildSignedUploadParams,
  deleteCloudinaryAssetIfConfigured,
  deleteUnreferencedCloudinaryAssets,
  getCloudinaryAccounts,
  getOrderedCloudinaryAccounts,
  getPublicCloudinaryConfig,
  hasAnyCloudinaryDestroyCredentials,
  uploadBase64ToCloudinaryShared,
  isCloudinaryDisabled
} from './_shared/cloudinary.mjs';
import { searchStock, pixabayKey, pexelsKey, isAllowedPixabayFile } from './_shared/pixabay.mjs';
import { parseGooglePhotosAlbum, parseGooglePhotosAlbumTitle, googlePhotosAlbumFolderId, googlePhotosMediaUrl, repairGooglePhotosItems, readGooglePhotosAlbum, mediaDedupeKey, collectUsedMediaRefs, findSafeDuplicateUploadIds } from './_shared/google-photos-media.mjs';
import { resolveReelTopic, REEL_TOPICS, buildReelScriptPrompt, parseReelScripts, fallbackReelScripts, callChatGPTForIdeas, polishReelScripts } from './_shared/reel-scripts.mjs';
import { buildClientStrategySnapshot } from './_shared/client-strategy.mjs';
import {
  DEFAULT_RETENTION_DAYS,
  EXPECTED_PRO_EMAIL,
  clampRetentionDays,
  sanitizeAgencyDriveSettings,
  fetchGoogleAccountInfo,
  ensureAgencyDriveStructure,
  ensureAgencyDriveClientFolders,
  resolveTargetFolderKey,
  createResumableDriveUploadSession,
  cleanupExpiredAgencyDriveFiles,
  ensurePublicPublishFolder,
  ensureMirrorFolder,
  cleanupPublicPublishFolder,
  uploadBufferToDriveFolder,
  drivePublicFileUrl
} from './_shared/agency-drive.mjs';
import { parseAvatarPhrasesHeader, cleanAvatarPhrases } from './_shared/content-performance.mjs';
import { mergeFactoryLibraries, appendScriptsToLibrary, deleteListFromLibrary, extractExistingHooks, libraryStats } from './_shared/factory-library-store.mjs';
import {
  BIBLE_VERSION,
  CONTENT_TYPES_KS,
  NARRATIVE_STEPS_KS,
  NICHE_ADAPTATION_QUESTIONS,
  PREPRODUCTION_SHEET_FIELDS,
  QUALITY_SELF_CHECK_10,
  normalizeNicheDossier,
  mergeClientSelfProfileIntoDossier,
  computeContentTypeBalance,
  callStudioAiJson,
  buildDossierResearchPrompt,
  fallbackResearchDossier
} from './_shared/studio-ks-bible.mjs';
import { normalizeContentPurpose } from './_shared/business-info.mjs';
import { notifyAdmin, mergeNotificationLists, sendTelegramAlert } from './_shared/agency-alerts.mjs';
import { computeAgencyControl, registerManualPayment, markMonthlyPaid, mergeBilling, mergeQuotes, prepayQuote, firstPaymentTerms, approveMonthlyPayment } from './_shared/agency-finance.mjs';
import { CONTENT_PRODUCTION_MODES, normalizeProductionMode, applyProductionMode } from './_shared/content-production-modes.mjs';
import { mergeAds } from './_shared/agency-ads.mjs';
import { mountAdsRoutes } from './_shared/agency-ads-routes.mjs';
import { mountReferralRoutes, referredByFor, referralNotification } from './_shared/referrals.mjs';
import { isServiceVisible, applyCatalogUpdate, pricingCoherence, TYPICAL_PLAN, PLAN_ACCOUNTS } from './_shared/agency-catalog.mjs';
import { nextSlots as regimeNextSlots } from './_shared/publishing-regimes.mjs';
import { applyPostTombstones, recordPostTombstone } from './_shared/post-tombstones.mjs';
import { applyUploadTombstones, recordUploadTombstones, isUploadSourceKeyDeleted } from './_shared/upload-tombstones.mjs';

const app = express();

// Aviso en el admin + Telegram. Devuelve la promesa del Telegram: se espera DESPUÉS de saveDB
// (primero se guarda; después se avisa) y antes de responder, porque Vercel congela la función.
function notifyAdminCloud(db, input) {
  const { phone } = notifyAdmin(db, input, { max: 80, timeoutMs: 5000 });
  return phone.catch(() => null);
}
// Express 4 no captura promesas rechazadas en rutas async; las enviamos al manejador de errores.
for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
  const orig = app[method].bind(app);
  app[method] = (pathArg, ...handlers) => orig(pathArg, ...handlers.map(h => (
    typeof h === 'function' && h.length < 4
      ? (req, res, next) => Promise.resolve(h(req, res, next)).catch(next)
      : h
  )));
}
const approvalStatus = (client, fallback = 'scheduled') => client?.requireApproval === true ? 'pending_approval' : fallback;
const adminLoginAttempts = new Map();
const ipRateBuckets = new Map();
function getClientIp(req) {
  return String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || 'unknown';
}
function checkIpRateLimit(req, res, bucketKey, maxHits = 10, windowMs = 10 * 60 * 1000) {
  const now = Date.now();
  const key = `${bucketKey}:${getClientIp(req)}`;
  if (ipRateBuckets.size > 5000) {
    for (const [k, v] of ipRateBuckets) if (v.resetAt <= now) ipRateBuckets.delete(k);
  }
  const cur = ipRateBuckets.get(key);
  const entry = cur && cur.resetAt > now ? cur : { count: 0, resetAt: now + windowMs };
  if (entry.count >= maxHits) {
    res.status(429).json({ success: false, error: 'Demasiadas solicitudes seguidas. Esperá unos minutos e intentá de nuevo.' });
    return false;
  }
  entry.count += 1;
  ipRateBuckets.set(key, entry);
  return true;
}
const allowedOrigins = String(process.env.AGENCY_ALLOWED_ORIGINS || 'https://autredes.vercel.app,https://karen-agency-vercel.vercel.app,http://localhost:3000,http://localhost:5680,http://127.0.0.1:5680')
  .split(',').map(origin => origin.trim()).filter(Boolean);
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error('Origin not allowed by agency CORS policy'));
  }
}));
app.use((err, req, res, next) => {
  if (err?.message === 'Origin not allowed by agency CORS policy') {
    return res.status(403).json({ success: false, error: 'Origen no autorizado para esta agencia.' });
  }
  next(err);
});
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=(), payment=()');
  res.setHeader('Content-Security-Policy', "object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'");
  next();
});
app.use(express.json({
  limit: '25mb',
  // Copia cruda del cuerpo: Meta firma el webhook de WhatsApp y hay que verificar la firma sobre el texto original
  verify: (req, _res, buf) => {
    if (buf?.length && String(req.originalUrl || req.url || '').includes('/whatsapp/webhook')) req.rawBody = Buffer.from(buf);
  }
}));

const DB_FILE = process.env.KAREN_AGENCY_DB_FILE || '/tmp/karen-agency-db.json';
const CLOUDINARY_CLOUD_NAME = process.env.CLOUDINARY_CLOUD_NAME || 'dpm4bnral';
const CLOUDINARY_UPLOAD_PRESET = process.env.CLOUDINARY_UPLOAD_PRESET || 'tradeshare_uploads';

function getPostgresUrl() {
  return String(process.env.DATABASE_URL || process.env.POSTGRES_URL || '').trim();
}

function getSupabaseConfig() {
  const url = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '').trim();
  const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return (url && key) ? { url, key } : null;
}

function hasPersistentStorage() {
  return Boolean(
    getSupabaseConfig() ||
    getPostgresUrl() ||
    ((process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL) &&
     (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN))
  );
}

app.use('/api/agency', (req, res, next) => {
  const pathOnly = req.originalUrl.split('?')[0];
  const readOnlyPosts = new Set([
    '/api/agency/quotes/calculate',
    '/api/agency/auth/login',
    '/api/agency/admin/login'
  ]);
  const isMutation = !['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !readOnlyPosts.has(pathOnly);
  // Nunca escribir sobre una copia en caché de otra instancia: se perderían altas/comprobantes recientes
  if (isMutation || ['/api/agency/sync/export', '/api/agency/admin/finance', '/api/agency/admin/notifications', '/api/agency/admin/overview'].includes(pathOnly)) dbCacheAt = 0;
  const requirePersistentKv = process.env.REQUIRE_PERSISTENT_KV !== 'false' && process.env.NODE_ENV === 'production';
  if (isMutation && requirePersistentKv && !hasPersistentStorage()) {
    return res.status(503).json({
      success: false,
      error: 'El gestor todavía no tiene almacenamiento persistente configurado.'
    });
  }
  // Las lecturas pueden usar la última copia buena si la base tarda; las escrituras nunca (pisarían datos).
  dbRequestCtx.run({ isMutation }, next);
});

export const EXTRAS_CATALOG = [
  {
    id: 'extra_reels_4',
    title: 'Pack +4 Reels Editados',
    titlePt: 'Pacote +4 Reels Editados',
    titleEn: 'Pack +4 Edited Reels',
    description: 'Guión, edición dinámica, subtítulos y portada personalizada.',
    priceUSD: 52
  },
  {
    id: 'extra_stories_pack',
    title: 'Refuerzo +2 Historias Diarias',
    titlePt: 'Reforço +2 Stories Diários',
    titleEn: 'Boost +2 Daily Stories',
    description: 'Mayor presencia diaria con encuestas, stickers y CTA a DM.',
    priceUSD: 45
  },
  {
    id: 'extra_ads_meta',
    title: 'Configuración Meta Ads / Pauta',
    titlePt: 'Gestão de Tráfego Meta Ads',
    titleEn: 'Meta Ads Campaign Setup',
    description: 'Segmentación en Argentina/Brasil para acelerar consultas.',
    priceUSD: 90
  },
  {
    id: 'extra_ai_shoot',
    title: 'Estudio Visual (10 Creativos)',
    titlePt: 'Estúdio Visual (10 Criativos)',
    titleEn: 'Visual Studio (10 Assets)',
    description: 'Sesión visual de 10 piezas diseñadas para tu marca, sin necesidad de producción de fotos.',
    priceUSD: 65
  },
  {
    id: 'extra_growth_outreach',
    title: 'Prospección & Alcance Orgánico',
    titlePt: 'Prospecção & Alcance Orgânico',
    titleEn: 'Organic Outreach & Growth',
    description: 'Interacción diaria con cuentas afines para atraer seguidores reales.',
    priceUSD: 60
  }
];

const MIME_BY_EXT_CLOUD = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', pdf: 'application/pdf' };

/**
 * Cloudinary apagado (CLOUDINARY_DISABLED=1): las dos cuentas aceptaban subidas y devolvían links muertos (401).
 * Lo que sube la nube va a la carpeta del espejo del Drive de la agencia (compartida con link, no se borra sola).
 */
async function storeBufferInAgencyDrive(buffer, filename = 'archivo', mimeType = '') {
  const db = await readDB();
  const accessToken = await getAgencyDriveAccessToken(db);
  if (!accessToken) return { url: null, error: 'Cloudinary está apagado y todavía no conectaste el Google Drive de la agencia.' };
  const before = `${db.settings?.agencyDrive?.mirrorFolderId || ''}|${db.settings?.agencyDrive?.mirrorFolderShared || ''}`;
  const folderId = await ensureMirrorFolder(accessToken, db);
  if (`${folderId}|true` !== before) await saveDB(db);
  const ext = String(filename || '').split('.').pop().toLowerCase();
  const mime = mimeType || MIME_BY_EXT_CLOUD[ext] || 'application/octet-stream';
  const name = `${Date.now()}_${String(filename || 'archivo').replace(/[\\/]+/g, '_').slice(0, 160)}`;
  const { id } = await uploadBufferToDriveFolder(accessToken, { folderId, name, mimeType: mime, buffer });
  return { url: drivePublicFileUrl(id, name, /^video\//.test(mime)), driveFileId: id, provider: 'google-drive', publicId: '' };
}

async function uploadBase64ToCloudinary(base64Data, filename = 'asset.jpg', explicitType = '') {
  if (isCloudinaryDisabled(process.env)) {
    try {
      const raw = String(base64Data || '');
      const mime = raw.match(/^data:([^;,]+)[;,]/)?.[1] || (explicitType === 'video' ? 'video/mp4' : '');
      return await storeBufferInAgencyDrive(Buffer.from(raw.replace(/^data:[^,]*,/, ''), 'base64'), filename, mime);
    } catch (err) {
      return { url: null, error: `No se pudo guardar en Google Drive: ${err?.message || err}` };
    }
  }
  try {
    const result = await uploadBase64ToCloudinaryShared(base64Data, filename, explicitType, { folder: 'karen-studio' });
    if (result?.url) {
      return {
        url: result.url,
        publicId: result.publicId,
        cloudName: result.cloudName,
        accountId: result.accountId,
        usedBackup: Boolean(result.usedBackup),
        provider: 'cloudinary'
      };
    }
    if (result?.error) {
      return { url: null, error: result.error };
    }
  } catch (err) {
    return { url: null, error: err?.message || 'Error conectando con Cloudinary' };
  }
  return null;
}

export const PRICING_CONFIG = {
  currencies: {
    USD: { symbol: 'US$', rate: 1 },
    ARS: { symbol: 'ARS $', rate: 1180 },
    BRL: { symbol: 'R$', rate: 5.75 }
  },
  baseManagementUSD: 95,
  perFeedPostUSD: 7,
  perReelUSD: 14,
  perDailyStorySlotUSD: 25,
  contentCreationMultiplier: {
    client_raw: 0,
    hybrid: 45,
    full_studio: 110
  },
  addons: {
    communityManagement: 65,
    dmAutomation: 75,
    growthOutreach: 60
  },
  extraPlatformUSD: 40,
  // Planes armados de la portada: el doble de contenido a precio fijo (mismos valores en agency-manager.mjs).
  // Se aplican solo si el pedido coincide exacto con el paquete; cualquier ajuste vuelve a la fórmula.
  packages: {
    esencial: { label: 'Esencial', postsPerMonth: 16, reelsPerMonth: 8, storiesPerDay: 0, communityManagement: false, dmAutomation: false, priceUSD: 252 },
    crecimiento: { label: 'Crecimiento', postsPerMonth: 24, reelsPerMonth: 16, storiesPerDay: 2, communityManagement: true, dmAutomation: false, priceUSD: 426 },
    full: { label: 'Marca completa', postsPerMonth: 40, reelsPerMonth: 24, storiesPerDay: 4, communityManagement: true, dmAutomation: true, priceUSD: 597 }
  }
};

// Devuelve el paquete armado si el pedido coincide exacto con uno (cantidades, extras, 1 red, creación híbrida).
export function matchPlanPackage(params = {}, packages = PRICING_CONFIG.packages) {
  if (params.growthOutreach || params.includeWebBundle) return null;
  if ((params.contentCreation ?? 'hybrid') !== 'hybrid') return null;
  if (Array.isArray(params.platforms) && params.platforms.length > 1) return null;
  for (const [id, p] of Object.entries(packages || {})) {
    if (Number(params.postsPerMonth) === p.postsPerMonth && Number(params.reelsPerMonth) === p.reelsPerMonth
      && Number(params.storiesPerDay) === p.storiesPerDay
      && Boolean(params.communityManagement) === p.communityManagement && Boolean(params.dmAutomation) === p.dmAutomation) {
      return { id, ...p };
    }
  }
  return null;
}

export function getEffectivePricingConfig(db = null) {
  const overrides = db?.settings?.pricingConfig || {};
  return {
    ...PRICING_CONFIG,
    ...overrides,
    currencies: {
      USD: { symbol: 'US$', rate: 1 },
      ARS: { symbol: 'ARS $', rate: Number(overrides?.currencies?.ARS?.rate) || PRICING_CONFIG.currencies.ARS.rate },
      BRL: { symbol: 'R$', rate: Number(overrides?.currencies?.BRL?.rate) || PRICING_CONFIG.currencies.BRL.rate }
    },
    contentCreationMultiplier: {
      ...PRICING_CONFIG.contentCreationMultiplier,
      ...(overrides.contentCreationMultiplier || {})
    },
    addons: {
      ...PRICING_CONFIG.addons,
      ...(overrides.addons || {})
    }
  };
}

export function getEffectiveServicesCatalog(db = null) {
  const priceOverrides = db?.settings?.servicePrices || {};
  const serviceOverrides = db?.settings?.serviceOverrides || {};
  return VERCEL_ONE_TIME_SERVICES.map(s => {
    const customPrice = priceOverrides[s.id];
    return {
      ...s,
      ...(serviceOverrides[s.id] && typeof serviceOverrides[s.id] === 'object' ? serviceOverrides[s.id] : {}),
      priceUSD: Number.isFinite(Number(serviceOverrides[s.id]?.priceUSD)) && Number(serviceOverrides[s.id].priceUSD) >= 0
        ? Number(serviceOverrides[s.id].priceUSD)
        : (Number.isFinite(Number(customPrice)) && Number(customPrice) >= 0 ? Number(customPrice) : s.priceUSD),
      // Se muestra en la web (lo controla el panel de Agencia; los planes de panel arrancan ocultos)
      visible: isServiceVisible(s.id, db?.settings)
    };
  });
}

export const SERVICE_PANELS_MAP = {
  srv_tiendacloud: ['tienda'],
  srv_store_management: ['tienda'],
  srv_landingpage: ['landing'],
  srv_meta_google_ads: ['ads'],
  srv_custom_automation: ['automation'],
  srv_comments_bot: ['comments'],
  saas_solo: ['redes', 'automation'],
  saas_creator: ['redes', 'dms', 'comments', 'automation'],
  saas_studio: ['redes', 'dms', 'comments', 'automation'],
  saas_agency: ['redes', 'dms', 'comments', 'automation']
};

export function computeClientBotConfig(client = {}) {
  const bc = client.botConfig || {};
  const explicit = client.enabledPanels || {};
  const isPaid = client.billing?.paymentStatus === 'paid';
  const plan = client.plan || {};
  const commentsDefault = explicit.comments !== undefined
    ? Boolean(explicit.comments)
    : Boolean(isPaid && plan.communityManagement);
  const tiktokDefault = bc.tiktokPublisher !== undefined
    ? Boolean(bc.tiktokPublisher)
    : Boolean(client.socialAccounts?.tiktok?.connected);
  return {
    autoPublisher: bc.autoPublisher !== undefined ? Boolean(bc.autoPublisher) : true,
    dmRound: bc.dmRound !== undefined ? Boolean(bc.dmRound) : (client.dmAutoSchedule !== false),
    commentsRound: bc.commentsRound !== undefined ? Boolean(bc.commentsRound) : commentsDefault,
    tiktokPublisher: tiktokDefault
  };
}

export function computeClientEnabledPanels(client = {}) {
  const explicit = client.enabledPanels || {};
  const isPaid = client.billing?.paymentStatus === 'paid';
  const plan = client.plan || {};
  const extras = Array.isArray(client.extras) ? client.extras : [];

  const panels = {
    redes: Boolean(explicit.redes),
    dms: Boolean(explicit.dms),
    comments: Boolean(explicit.comments),
    tienda: Boolean(explicit.tienda),
    landing: Boolean(explicit.landing),
    ads: Boolean(explicit.ads),
    automation: Boolean(explicit.automation),
    // Bot de seguir: EN PRUEBA, no se vende. Solo se prende a mano.
    follow: explicit.follow === true
  };

  if (isPaid) {
    if (explicit.redes === undefined) panels.redes = true;
    if (explicit.dms === undefined && (plan.dmAutomation || plan.communityManagement || client.id === 'cli_palermo_ba')) {
      panels.dms = true;
    }
    if (explicit.comments === undefined && plan.communityManagement) {
      panels.comments = true;
    }
    if (explicit.tienda === undefined && plan.includeWebBundle) {
      panels.tienda = true;
    }
  }

  for (const ex of extras) {
    const st = ex?.status || '';
    if (st === 'approved' || st === 'active' || st === 'paid_in_progress') {
      const unlocked = SERVICE_PANELS_MAP[ex.serviceId] || [];
      for (const p of unlocked) {
        if (explicit[p] === undefined || explicit[p] === true) panels[p] = true;
      }
    }
  }

  return panels;
}

export function unlockPanelsForService(client, serviceId) {
  if (!client) return;
  client.enabledPanels = { ...(client.enabledPanels || {}) };
  if (!serviceId || serviceId === 'monthly_plan') {
    client.enabledPanels.redes = true;
    if (client.plan?.dmAutomation || client.plan?.communityManagement) client.enabledPanels.dms = true;
    if (client.plan?.communityManagement) client.enabledPanels.comments = true;
    if (client.plan?.includeWebBundle) client.enabledPanels.tienda = true;
    return;
  }
  const toUnlock = SERVICE_PANELS_MAP[serviceId] || [];
  for (const p of toUnlock) {
    client.enabledPanels[p] = true;
  }
  if (serviceId.startsWith('saas_')) {
    const slotsMap = PLAN_ACCOUNTS;
    client.serviceConfigs = client.serviceConfigs || {};
    client.serviceConfigs.automation = {
      ...(client.serviceConfigs.automation || {}),
      planId: serviceId,
      maxAccounts: slotsMap[serviceId] || 1,
      active: true
    };
  }
}

// Cantidad del plan: respeta el 0 (0 reels o 0 historias es una elección válida); solo usa el valor por defecto si no vino.
export function planCount(value, fallback) {
  const n = Number(value);
  return value === undefined || value === null || value === '' || !Number.isFinite(n) || n < 0 ? fallback : Math.trunc(n);
}

export function calculateQuotePrice(params = {}, pricingOverride = null) {
  const cfg = pricingOverride || PRICING_CONFIG;
  const postsPerMonth = Math.max(4, Math.min(60, planCount(params.postsPerMonth, 12)));
  const reelsPerMonth = Math.max(0, Math.min(30, planCount(params.reelsPerMonth, 4)));
  const storiesPerDay = Math.max(0, Math.min(5, planCount(params.storiesPerDay, 2)));
  const contentCreation = cfg.contentCreationMultiplier[params.contentCreation] !== undefined
    ? params.contentCreation
    : 'hybrid';
  const platforms = Array.isArray(params.platforms) && params.platforms.length > 0
    ? params.platforms
    : ['instagram'];

  const breakdown = {
    baseManagement: Number(cfg.baseManagementUSD ?? 95),
    postsCost: postsPerMonth * Number(cfg.perFeedPostUSD ?? 7),
    reelsCost: reelsPerMonth * Number(cfg.perReelUSD ?? 14),
    storiesCost: storiesPerDay * Number(cfg.perDailyStorySlotUSD ?? 25),
    creationCost: Number(cfg.contentCreationMultiplier[contentCreation] ?? 45),
    communityCost: params.communityManagement ? Number(cfg.addons.communityManagement ?? 65) : 0,
    dmAutomationCost: params.dmAutomation ? Number(cfg.addons.dmAutomation ?? 75) : 0,
    growthOutreachCost: params.growthOutreach ? Number(cfg.addons.growthOutreach ?? 60) : 0,
    extraPlatformsCost: Math.max(0, platforms.length - 1) * Number(cfg.extraPlatformUSD ?? 40)
  };

  const subtotalUSD = Object.values(breakdown).reduce((sum, v) => sum + v, 0);
  const activeServicesCount = [params.communityManagement, params.dmAutomation, params.growthOutreach, params.includeWebBundle].filter(Boolean).length;
  const pkg = matchPlanPackage(params, cfg.packages || PRICING_CONFIG.packages);
  const bundleDiscountUSD = !pkg && activeServicesCount >= 2 ? Math.round(subtotalUSD * 0.1) : 0;
  const totalUSD = pkg ? Math.min(subtotalUSD, Number(pkg.priceUSD)) : Math.max(0, subtotalUSD - bundleDiscountUSD);
  return {
    subtotalUSD,
    bundleDiscountUSD,
    ...(pkg ? { packageId: pkg.id, packageLabel: pkg.label, packageSavingsUSD: subtotalUSD - totalUSD } : {}),
    totalUSD,
    totalARS: Math.round(totalUSD * Number(cfg.currencies?.ARS?.rate || 1180)),
    totalBRL: Math.round(totalUSD * Number(cfg.currencies?.BRL?.rate || 5.75)),
    breakdown,
    // Pago adelantado elegido en la web (1, 3, 6 o 12 meses) con su descuento
    prepay: prepayQuote(totalUSD, params.billingMonths)
  };
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password || ''), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password, stored) {
  const raw = String(stored || '');
  if (raw.startsWith('scrypt$')) {
    const [, salt, expectedHex] = raw.split('$');
    if (!salt || !expectedHex) return false;
    const actual = crypto.scryptSync(String(password || ''), salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  }
  const legacy = crypto.createHash('sha256').update(String(password || '')).digest('hex');
  return raw === legacy;
}

function generateId(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
}

function createInitialSeed() {
  if (process.env.KAREN_DEMO_MODE === 'false') {
    return { clients: [], quotes: [], notifications: [] };
  }
  const now = new Date().toISOString();
  const c1Id = 'cli_palermo_ba';
  const c2Id = 'cli_brisa_rj';
  return {
    clients: [
      {
        id: c1Id,
        name: 'Lucía Fernández',
        businessName: 'Estudio Palermo Aesthetics',
        email: 'lucia@estudiopalermo.com.ar',
        passwordHash: hashPassword('cliente123'),
        token: 'tok_palermo_demo',
        country: 'AR',
        language: 'es',
        igHandle: 'estudio.palermo.ba',
        igConnected: true,
        browserProfileDir: `.agent/browser-profiles/${c1Id}`,
        sessionFile: 'instagram_auth_estudio.palermo.ba.json',
        brandTone: 'Elegante, cercano, femenino y profesional',
        targetAudience: 'Mujeres 25-45 años en CABA y GBA interesadas en estética facial',
        niche: 'Estética & Bienestar',
        accessNotes: 'Cuenta principal verificada. Priorizar turnos por DM.',
        status: 'active',
        createdAt: now,
        plan: {
          postsPerMonth: 16,
          reelsPerMonth: 8,
          storiesPerDay: 2,
          contentCreation: 'hybrid',
          communityManagement: true,
          dmAutomation: true,
          growthOutreach: false,
          platforms: ['instagram', 'threads'],
          monthlyPriceUSD: 549,
          currency: 'ARS',
          acceptedAt: now
        },
        objectives: [
          { id: 'obj_1', title: 'Publicaciones mensuales (Feed + Reels)', target: 24, current: 14, unit: 'posts', status: 'on_track' },
          { id: 'obj_2', title: 'Consultas de turnos por DM', target: 60, current: 43, unit: 'DMs', status: 'on_track' },
          { id: 'obj_3', title: 'Crecimiento de seguidores orgánicos', target: 800, current: 520, unit: 'seguidores', status: 'on_track' }
        ],
        metrics: {
          followers: 14820,
          followersStart: 14300,
          reachMonthly: 48600,
          engagementRate: 4.8,
          postsPublished: 14,
          dmsReceived: 67,
          dmsSent: 64,
          commentsReplied: 112
        },
        uploads: [
          {
            id: 'up_demo_1',
            filename: 'tratamiento_facial_crudo.jpg',
            url: 'https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?w=600&q=80',
            type: 'image',
            notes: 'Foto del nuevo equipo láser, armar carrusel con beneficios y promo mayo.',
            status: 'pending',
            uploadedAt: now
          }
        ],
        posts: [
          {
            id: 'post_c1_1',
            type: 'reel',
            title: '3 secretos para una piel luminosa en otoño',
            caption: '¿Sentís la piel más seca con el cambio de clima? Guardá estos 3 pasos que aplicamos en Estudio Palermo ✨ Agenda tu diagnóstico por DM.',
            mediaUrl: 'https://images.unsplash.com/photo-1512290923902-8a9f81dc236c?w=600&q=80',
            scheduledAt: now,
            publishedAt: now,
            status: 'published',
            likes: 342,
            comments: 29
          }
        ],
        dms: [
          { id: 'dm_1', direction: 'received', username: 'sofia.mendez', message: 'Hola! Precio de la limpieza facial profunda?', timestamp: now, status: 'auto_replied' },
          { id: 'dm_2', direction: 'sent', username: 'sofia.mendez', message: '¡Hola Sofía! 💖 Te paso info y horarios disponibles para esta semana...', timestamp: now, status: 'sent' }
        ],
        comments: [
          { id: 'com_1', postTitle: '3 secretos para una piel luminosa', username: 'martu_g', text: 'Info por favor!', reply: '', timestamp: now, status: 'pending' }
        ]
      },
      {
        id: c2Id,
        name: 'Rafael Costa',
        businessName: 'Brisa Carioca Fitness',
        email: 'rafael@brisacarioca.com.br',
        passwordHash: hashPassword('cliente123'),
        token: 'tok_brisa_demo',
        country: 'BR',
        language: 'pt',
        igHandle: 'brisa.carioca.fit',
        igConnected: false,
        browserProfileDir: `.agent/browser-profiles/${c2Id}`,
        sessionFile: 'instagram_auth_brisa.carioca.fit.json',
        brandTone: 'Energético, motivador, lifestyle solar do Rio',
        targetAudience: 'Público 20-38 anos no Rio de Janeiro e São Paulo',
        niche: 'Fitness & Sportswear',
        accessNotes: 'Aguardando conexão do perfil no navegador do admin.',
        status: 'pending_setup',
        createdAt: now,
        plan: {
          postsPerMonth: 20,
          reelsPerMonth: 12,
          storiesPerDay: 3,
          contentCreation: 'full_studio',
          communityManagement: true,
          dmAutomation: true,
          growthOutreach: true,
          platforms: ['instagram', 'tiktok'],
          monthlyPriceUSD: 828,
          currency: 'BRL',
          acceptedAt: now
        },
        objectives: [
          { id: 'obj_b1', title: 'Reels virais de treino e lifestyle', target: 12, current: 5, unit: 'reels', status: 'on_track' },
          { id: 'obj_b2', title: 'Leads para consultoria online', target: 100, current: 38, unit: 'leads', status: 'on_track' }
        ],
        metrics: {
          followers: 8450,
          followersStart: 8100,
          reachMonthly: 31200,
          engagementRate: 5.4,
          postsPublished: 9,
          dmsReceived: 41,
          dmsSent: 39,
          commentsReplied: 74
        },
        uploads: [],
        posts: [],
        dms: [
          { id: 'dm_b1', direction: 'received', username: 'lucas_rj_fit', message: 'Oi! Como funciona a consultoria?', timestamp: now, status: 'unread' }
        ],
        comments: []
      }
    ],
    quotes: [],
    notifications: [
      {
        id: 'notif_seed_1',
        clientId: c1Id,
        clientName: 'Estudio Palermo Aesthetics',
        type: 'new_upload',
        message: 'Lucía Fernández subió "tratamiento_facial_crudo.jpg" para trabajar.',
        read: false,
        createdAt: now
      },
      {
        id: 'notif_seed_2',
        clientId: c2Id,
        clientName: 'Brisa Carioca Fitness',
        type: 'new_client',
        message: 'Nuevo cliente desde Brasil aceptó presupuesto (US$ 828/mes). Pendiente conectar perfil IG.',
        read: false,
        createdAt: now
      }
    ]
  };
}

let memoryDB = null;

function formatMonthLabelEs(monthKey) {
  const [y, m] = String(monthKey || '').split('-').map(Number);
  if (!y || !m) return String(monthKey || '');
  const d = new Date(y, m - 1, 1);
  const label = d.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function upsertClientMonthlyStats(client, overrides = {}) {
  if (!client) return null;
  const now = new Date();
  const month = String(overrides.month || now.toISOString().slice(0, 7));
  client.monthlyStats = Array.isArray(client.monthlyStats) ? client.monthlyStats : [];
  const existingIdx = client.monthlyStats.findIndex(x => x.month === month);
  const prevEntry = existingIdx >= 0 ? client.monthlyStats[existingIdx] : null;
  const priorMonths = client.monthlyStats
    .filter(x => x.month && x.month < month)
    .sort((a, b) => String(b.month).localeCompare(String(a.month)));
  const fallbackStart = priorMonths[0]?.followersEnd ?? client.metrics?.followersStart ?? client.metrics?.followers ?? 0;

  const followersEnd = overrides.followersEnd !== undefined ? Number(overrides.followersEnd) : Number(prevEntry?.followersEnd ?? client.metrics?.followers ?? fallbackStart);
  const followersStart = overrides.followersStart !== undefined ? Number(overrides.followersStart) : Number(prevEntry?.followersStart ?? fallbackStart);
  const followersGain = Number.isFinite(overrides.followersGain) ? Number(overrides.followersGain) : (followersStart > 0 ? followersEnd - followersStart : 0);
  const followersGoal = overrides.followersGoal !== undefined
    ? Math.max(1, Number(overrides.followersGoal))
    : Math.max(100, Number(prevEntry?.followersGoal || client.metrics?.monthlyFollowersGoal || Math.round(Math.max(followersStart, 500) * 0.12)));

  const monthPosts = (client.posts || []).filter(p => p.status === 'published' && String(p.publishedAt || p.scheduledAt || '').slice(0, 7) === month);
  const entry = {
    month,
    label: overrides.label || prevEntry?.label || formatMonthLabelEs(month),
    followersStart,
    followersEnd,
    followersGain,
    followersGoal,
    postsPublished: overrides.postsPublished !== undefined ? Number(overrides.postsPublished) : Math.max(monthPosts.length, Number(prevEntry?.postsPublished ?? client.metrics?.postsPublished ?? 0)),
    reelsPublished: overrides.reelsPublished !== undefined ? Number(overrides.reelsPublished) : Math.max(monthPosts.filter(p => p.type === 'reel').length, Number(prevEntry?.reelsPublished ?? 0)),
    storiesPublished: overrides.storiesPublished !== undefined ? Number(overrides.storiesPublished) : Math.max(monthPosts.filter(p => p.type === 'story').length, Number(prevEntry?.storiesPublished ?? 0)),
    reachMonthly: overrides.reachMonthly !== undefined ? Number(overrides.reachMonthly) : Number(prevEntry?.reachMonthly ?? client.metrics?.reachMonthly ?? 0),
    engagementRate: overrides.engagementRate !== undefined ? Number(overrides.engagementRate) : Number(prevEntry?.engagementRate ?? client.metrics?.engagementRate ?? 0),
    dmSalesCount: overrides.dmSalesCount !== undefined ? Number(overrides.dmSalesCount) : Number(prevEntry?.dmSalesCount ?? client.metrics?.dmSalesCount ?? 0),
    notes: overrides.notes !== undefined ? String(overrides.notes) : (prevEntry?.notes || ''),
    updatedAt: now.toISOString()
  };
  if (existingIdx >= 0) client.monthlyStats[existingIdx] = entry;
  else client.monthlyStats.push(entry);
  client.monthlyStats.sort((a, b) => String(b.month || '').localeCompare(String(a.month || '')));
  client.monthlyStats = client.monthlyStats.slice(0, 36);
  return entry;
}

function normalizeDbClients(db) {
  if (!db || !Array.isArray(db.clients)) return db;
  // Un cliente por id: una sincronización vieja dejó el mismo cliente dos veces (ocupa espacio y confunde al panel).
  const seenClientIds = new Set();
  db.clients = db.clients.filter((c) => {
    if (!c?.id) return true;
    if (seenClientIds.has(c.id)) { console.warn(`[normalizeDbClients] cliente duplicado descartado: ${c.id}`); return false; }
    seenClientIds.add(c.id);
    return true;
  });
  const now = new Date();
  const nowIso = now.toISOString();
  for (const c of db.clients) {
    c.monthlyStats = Array.isArray(c.monthlyStats) ? c.monthlyStats : [];
    c.calendarAuditLog = Array.isArray(c.calendarAuditLog) ? c.calendarAuditLog : [];
    c.producedReels = Array.isArray(c.producedReels) ? c.producedReels : [];
    if (c.id === 'cli_palermo_ba' && c.monthlyStats.length < 3) {
      const mkMonth = (offset) => {
        const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      };
      const m0 = mkMonth(0), m1 = mkMonth(-1), m2 = mkMonth(-2);
      c.metrics = c.metrics || {};
      c.metrics.monthlyFollowersGoal = c.metrics.monthlyFollowersGoal || 800;
      c.monthlyStats = [
        { month: m0, label: formatMonthLabelEs(m0), followersStart: 17810, followersEnd: 18420, followersGain: 610, followersGoal: 800, postsPublished: 22, reelsPublished: 8, storiesPublished: 38, reachMonthly: 64800, engagementRate: 5.6, dmSalesCount: 19, updatedAt: nowIso },
        { month: m1, label: formatMonthLabelEs(m1), followersStart: 17320, followersEnd: 17810, followersGain: 490, followersGoal: 500, postsPublished: 20, reelsPublished: 7, storiesPublished: 42, reachMonthly: 54200, engagementRate: 5.1, dmSalesCount: 14, updatedAt: nowIso },
        { month: m2, label: formatMonthLabelEs(m2), followersStart: 16950, followersEnd: 17320, followersGain: 370, followersGoal: 400, postsPublished: 16, reelsPublished: 5, storiesPublished: 30, reachMonthly: 41900, engagementRate: 4.4, dmSalesCount: 9, updatedAt: nowIso }
      ];
    } else if (!c.monthlyStats.length) {
      upsertClientMonthlyStats(c);
    }
  }
  return db;
}

let pgSchemaReady = false;
let dbCache = null;
let dbCacheAt = 0;
const DB_CACHE_TTL_MS = 15000;
const dbRequestCtx = new AsyncLocalStorage();
let dbReadInFlight = null;
let splitStore = null;

function getSplitStore(sb) {
  if (splitStore && splitStore.__url === sb.url) return splitStore;
  splitStore = createSplitStore({
    url: sb.url,
    key: sb.key,
    // Lecturas con reintento; escrituras con un solo intento largo (reintentar un POST puede duplicar trabajo).
    request: (u, init = {}) => (!init.method || init.method === 'GET')
      ? fetchDbWithRetry(u, init)
      : fetch(u, { ...init, signal: AbortSignal.timeout(25_000) }),
    encode: encodeDbValue,
    decode: decodeDbValue
  });
  splitStore.__url = sb.url;
  return splitStore;
}

/** fetch con reintento: reintenta ante timeouts, errores de red y 5xx transitorios de Supabase/KV. */
async function fetchDbWithRetry(url, init, timeouts = [12_000, 20_000]) {
  let lastErr = null;
  let lastResp = null;
  for (let i = 0; i < timeouts.length; i++) {
    const ms = timeouts[i];
    try {
      const resp = await fetch(url, { ...init, signal: AbortSignal.timeout(ms) });
      if (resp.status >= 500 && resp.status < 600 && i < timeouts.length - 1) {
        console.warn(`[readDB] HTTP ${resp.status} transitorio; reintentando…`);
        lastResp = resp;
        await new Promise(r => setTimeout(r, 500));
        continue;
      }
      return resp;
    } catch (err) {
      lastErr = err;
      console.warn(`[readDB] sin respuesta en ${ms} ms: ${err?.message}`);
    }
  }
  if (lastResp) return lastResp;
  throw lastErr;
}

async function ensurePgSchema(sql) {
  if (pgSchemaReady) return;
  await sql`
    CREATE TABLE IF NOT EXISTS agency_kv (
      key TEXT PRIMARY KEY,
      value JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  pgSchemaReady = true;
}

function cloudinaryVideoThumb(url) {
  const s = String(url || '').trim();
  if (!/^https:\/\/res\.cloudinary\.com\/.+\/video\/upload\//i.test(s)) return '';
  let out = s.replace(/\.(mp4|mov|webm|m4v|mkv|avi)(\?.*)?$/i, '.jpg');
  if (!out.endsWith('.jpg')) out += '.jpg';
  if (!/\/video\/upload\/[^/]*so_/.test(out)) {
    out = out.replace('/video/upload/', '/video/upload/so_1,w_480,q_auto/');
  }
  return out;
}

function compactAgencyDb(db) {
  if (!db || typeof db !== 'object') return db;
  // Mismas reglas por fecha que la PC: lo viejo sale y una copia vieja no lo trae de vuelta (la PC lo archiva)
  try { applyRetention(db); } catch (e) { console.warn('[RETENCION]', e.message); }
  if (Array.isArray(db.notifications) && db.notifications.length > 80) {
    db.notifications = db.notifications.slice(0, 80);
  }
  // Evitar que remoteAutomationQueue infle karen_agency_db (p. ej. audios/clientes en job.result).
  if (Array.isArray(db.remoteAutomationQueue)) {
    const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
    if (db.remoteAutomationQueue.length > 80) {
      db.remoteAutomationQueue = db.remoteAutomationQueue.slice(-80);
    }
    for (const job of db.remoteAutomationQueue) {
      if (!job || typeof job !== 'object') continue;
      if (job.result && typeof job.result === 'object' && job.result.client) {
        delete job.result.client;
      }
      if (job.status === 'completed' || job.status === 'failed') {
        const ts = Date.parse(job.updatedAt || job.createdAt || '') || 0;
        const keepVoiceResult = job.kind === 'voiceover_generate' && ts >= twoHoursAgo;
        if (!keepVoiceResult && job.result !== undefined && job.result !== null) {
          job.result = null;
        }
      }
    }
  }
  for (const c of db.clients || []) {
    if (!c || typeof c !== 'object') continue;
    for (const p of c.posts || []) {
      if (!p || typeof p !== 'object') continue;
      if (typeof p.thumbnailUrl === 'string' && /^data:/i.test(p.thumbnailUrl)) {
        const mediaStr = String(p.mediaUrl || '');
        const thumb = cloudinaryVideoThumb(mediaStr) || (/^https?:\/\//i.test(mediaStr) && !/\.(mp4|mov|webm)$/i.test(mediaStr) ? mediaStr : '');
        p.thumbnailUrl = thumb;
      }
      if (typeof p.mediaUrl === 'string' && /^data:/i.test(p.mediaUrl) && p.mediaUrl.length > 20000) {
        const httpsAlt = Array.isArray(p.mediaUrls) ? p.mediaUrls.find(u => /^https?:\/\//i.test(String(u || ''))) : '';
        if (httpsAlt) p.mediaUrl = httpsAlt;
      }
    }
    // Limpiar ítems basura de Google Fotos (avatares/íconos sin /pw/) que no estén usados en posts, y miniaturas base64 pesadas con URL https
    if (Array.isArray(c.uploads)) {
      c.uploads = c.uploads.filter(u => !(
        u && u.provider === 'google-photos' &&
        (!Array.isArray(u.usedInPostIds) || u.usedInPostIds.length === 0) &&
        /^https:\/\/lh[3-6]\.googleusercontent\.com\//i.test(String(u.url || '')) &&
        !/\/pw\//i.test(String(u.url || ''))
      ));
      for (const u of c.uploads) {
        if (u && typeof u.thumbnailUrl === 'string' && /^data:/i.test(u.thumbnailUrl) && u.thumbnailUrl.length > 20000 && /^https:\/\//i.test(String(u.url || ''))) {
          u.thumbnailUrl = '';
        }
      }
    }
    // Lo más nuevo va adelante (unshift): antes slice(-150) guardaba los 150 más viejos y borraba cada DM nuevo.
    if (Array.isArray(c.dms) && c.dms.length > 150) c.dms = c.dms.filter((d, i) => i < 150 || d?.status === 'queued_reply');
    if (Array.isArray(c.comments) && c.comments.length > 150) c.comments = c.comments.filter((d, i) => i < 150 || d?.status === 'queued_reply');
    if (Array.isArray(c.calendarAuditLog) && c.calendarAuditLog.length > 60) c.calendarAuditLog = c.calendarAuditLog.slice(0, 60);
    if (Array.isArray(c.statsHistory) && c.statsHistory.length > 90) c.statsHistory = c.statsHistory.slice(-90);
    if (Array.isArray(c.monthlyStats) && c.monthlyStats.length > 36) c.monthlyStats = c.monthlyStats.slice(0, 36);
  }
  return db;
}

function encodeDbValue(db) {
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(db), 'utf8')).toString('base64');
  return { __encoding: 'gzip+base64', data: gz };
}

function decodeDbValue(val) {
  if (val && val.__encoding === 'gzip+base64' && typeof val.data === 'string') {
    return JSON.parse(zlib.gunzipSync(Buffer.from(val.data, 'base64')).toString('utf8'));
  }
  return typeof val === 'string' ? JSON.parse(val) : val;
}

async function readDB() {
  if (dbCache && (Date.now() - dbCacheAt) < DB_CACHE_TTL_MS) return dbCache;
  // Varios pedidos a la vez (overview + sync + notificaciones) comparten UNA descarga de la base.
  // Las escrituras leen siempre su propia copia fresca (no se suman a una descarga que empezó antes).
  const isMutation = Boolean(dbRequestCtx.getStore()?.isMutation);
  if (!isMutation && !dbReadInFlight) dbReadInFlight = readDBFresh().finally(() => { dbReadInFlight = null; });
  try {
    return await (isMutation ? readDBFresh() : dbReadInFlight);
  } catch (err) {
    const msg = String(err?.message || err);
    const slow = /abort|timeout|fetch failed|ECONNRESET|ETIMEDOUT|\((5\d\d)\)/i.test(msg);
    if (slow && dbCache && !isMutation) {
      console.warn(`[readDB] base lenta (${msg}); uso la última copia en memoria.`);
      return dbCache;
    }
    if (slow) throw new Error(`La base de datos de la nube no respondió a tiempo (${msg}). Probá de nuevo en un minuto.`);
    throw err;
  }
}

async function readDBFresh() {

  const sb = getSupabaseConfig();
  const pgUrl = getPostgresUrl();
  const kvUrl = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const kvToken = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  const production = process.env.NODE_ENV === 'production';

  if (sb) {
    // Por partes: solo baja las filas (clientes) que cambiaron desde la última lectura de esta instancia.
    const parsed = await getSplitStore(sb).read();
    if (parsed) {
      const normalized = normalizeDbClients(compactAgencyDb(parsed));
      dbCache = normalized;
      dbCacheAt = Date.now();
      return normalized;
    }
    if (production) {
      const seed = normalizeDbClients(createInitialSeed());
      await saveDB(seed);
      return seed;
    }
  }

  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgSchema(sql);
    const rows = await sql`SELECT value FROM agency_kv WHERE key = 'karen_agency_db' LIMIT 1`;
    if (rows?.[0]?.value) {
      const parsed = decodeDbValue(rows[0].value);
      const normalized = normalizeDbClients(compactAgencyDb(parsed));
      dbCache = normalized;
      dbCacheAt = Date.now();
      return normalized;
    }
    if (production) {
      const seed = normalizeDbClients(createInitialSeed());
      await saveDB(seed);
      return seed;
    }
  }

  if (production && (!kvUrl || !kvToken)) {
    throw new Error('Persistencia no disponible: configurá SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en Vercel.');
  }
  if (kvUrl && kvToken) {
    const resp = await fetchDbWithRetry(`${kvUrl}/get/karen_agency_db`, {
      headers: { Authorization: `Bearer ${kvToken}` }
    });
    if (!resp.ok) throw new Error(`Error leyendo KV (${resp.status}).`);
    const data = await resp.json();
    if (data?.error) throw new Error(`Error leyendo KV: ${data.error}`);
    if (data && data.result) {
      const parsed = decodeDbValue(data.result);
      const normalized = normalizeDbClients(compactAgencyDb(parsed));
      dbCache = normalized;
      dbCacheAt = Date.now();
      return normalized;
    }
    if (production) {
      const seed = normalizeDbClients(createInitialSeed());
      await saveDB(seed);
      return seed;
    }
  }

  if (memoryDB) return normalizeDbClients(memoryDB);
  if (fs.existsSync(DB_FILE)) {
    try {
      memoryDB = normalizeDbClients(JSON.parse(fs.readFileSync(DB_FILE, 'utf-8')));
      return memoryDB;
    } catch {}
  }
  memoryDB = normalizeDbClients(createInitialSeed());
  try { fs.writeFileSync(DB_FILE, JSON.stringify(memoryDB, null, 2)); } catch {}
  return memoryDB;
}

async function saveDB(db) {
  compactAgencyDb(db);
  memoryDB = db;
  dbCache = db;
  dbCacheAt = Date.now();
  try { fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2)); } catch {}

  const sb = getSupabaseConfig();
  if (sb) {
    // Solo sube los clientes (filas) que cambiaron.
    try {
      await getSplitStore(sb).save(db);
    } catch (err) {
      dbCacheAt = 0; // no servir desde memoria algo que no quedó guardado: la próxima lectura va a Supabase
      throw err;
    }
    return;
  }

  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgSchema(sql);
    const payload = JSON.stringify(encodeDbValue(db));
    await sql`
      INSERT INTO agency_kv (key, value, updated_at)
      VALUES ('karen_agency_db', ${payload}::jsonb, NOW())
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
    `;
    return;
  }

  const kvUrl = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const kvToken = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (process.env.NODE_ENV === 'production' && (!kvUrl || !kvToken)) {
    throw new Error('Persistencia no disponible: no se guardó el cambio.');
  }
  if (kvUrl && kvToken) {
    const resp = await fetch(`${kvUrl}/set/karen_agency_db`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${kvToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(db),
      signal: AbortSignal.timeout(8_000)
    });
    if (!resp.ok) throw new Error(`Error guardando en KV (${resp.status}); el cambio no se confirmó.`);
    const result = await resp.json().catch(() => ({}));
    if (result?.error) throw new Error(`Error guardando en KV: ${result.error}`);
  }
}

function sanitizeClient(c) {
  if (!c) return null;
  const { passwordHash, driveRefreshToken, igCredential, metaInstagram, ...safe } = c;
  safe.igCredentialSaved = Boolean(igCredential?.data);
  safe.igCredentialSavedAt = igCredential?.savedAt || null;
  safe.metaInstagramConnected = Boolean(metaInstagram?.accessToken);
  safe.metaInstagramUsername = metaInstagram?.username || null;
  safe.metaInstagramId = metaInstagram?.igUserId || null;
  safe.metaInstagramExpiresAt = metaInstagram?.expiresAt || null;
  safe.igApiProvider = c.igApiProvider || 'auto';
  safe.metaTesterStatus = c.metaTester?.status || null;
  safe.metaTesterInvitedAt = c.metaTester?.invitedAt || null;
  safe.metaTesterHandle = c.metaTester?.handle ? String(c.metaTester.handle).replace(/^@+/, '').trim() : null;
  safe.enabledPanels = computeClientEnabledPanels(c);
  safe.botConfig = computeClientBotConfig(c);
  safe.driveConnected = Boolean(driveRefreshToken);
  return safe;
}
const sanitizeClientForPublic = sanitizeClient;

function getClientTokenFromReq(req) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return req.headers['x-client-token'] || '';
}

const ADMIN_PASS = () => String(process.env.ADMIN_PASSWORD || '');
const ADMIN_SECRET = () => String(process.env.ADMIN_SESSION_SECRET || '');
const GOOGLE_CLIENT_ID = (db = null) => {
  const settingsId = db?.settings?.googleClientId;
  const configured = String(settingsId || process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || '').trim();
  const legacyClientIds = new Set([
    '482874510943-sdkeab49ci0g8frs65npb6l4g1bfeih4.apps.googleusercontent.com'
  ]);
  if (!configured || legacyClientIds.has(configured)) return '952566161541-qeuesvhhrgn13us4av1fi7dbov8gjita.apps.googleusercontent.com';
  return configured;
};
const GOOGLE_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const GOOGLE_DRIVE_CLIENT_SECRET = () => String(process.env.GOOGLE_DRIVE_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET || '').trim();
const GOOGLE_DRIVE_REDIRECT_URI = (req) => {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  return String(process.env.GOOGLE_DRIVE_REDIRECT_URI || `${forwardedProto}://${req.get('host')}/api/agency/client/drive/callback`).trim();
};

function driveCryptoKey() {
  return crypto.createHash('sha256').update(ADMIN_SECRET() || 'karen-drive-local-key').digest();
}

function encryptDriveSecret(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', driveCryptoKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
  return `v1.${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${encrypted.toString('base64url')}`;
}

function decryptDriveSecret(value) {
  const [version, ivRaw, tagRaw, dataRaw] = String(value || '').split('.');
  if (version !== 'v1' || !ivRaw || !tagRaw || !dataRaw) return '';
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', driveCryptoKey(), Buffer.from(ivRaw, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagRaw, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(dataRaw, 'base64url')), decipher.final()]).toString('utf8');
  } catch { return ''; }
}

const ALLOWED_DRIVE_OPENER_ORIGINS = new Set([
  'https://autredes.vercel.app',
  'https://karen-agency-vercel.vercel.app',
  'http://localhost:5680',
  'http://127.0.0.1:5680'
]);
function safeDriveOpenerOrigin(raw) {
  try {
    const origin = new URL(String(raw || '')).origin;
    return ALLOWED_DRIVE_OPENER_ORIGINS.has(origin) ? origin : '';
  } catch { return ''; }
}

function createDriveOAuthState(clientToken, kind = 'client', openerOrigin = '') {
  const safeOrigin = safeDriveOpenerOrigin(openerOrigin);
  const payload = Buffer.from(JSON.stringify({ kind, clientToken, ...(safeOrigin ? { openerOrigin: safeOrigin } : {}), exp: Date.now() + 10 * 60 * 1000, nonce: crypto.randomBytes(12).toString('hex') })).toString('base64url');
  const signature = crypto.createHmac('sha256', ADMIN_SECRET() || 'karen-drive-local-key').update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function readDriveOAuthState(state) {
  const [payload, signature, extra] = String(state || '').split('.');
  if (!payload || !signature || extra) throw new Error('Estado de conexión de Drive inválido.');
  const expected = crypto.createHmac('sha256', ADMIN_SECRET() || 'karen-drive-local-key').update(payload).digest();
  const actual = Buffer.from(signature, 'base64url');
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) throw new Error('Estado de conexión de Drive no válido.');
  const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  if ((!data.clientToken && data.kind !== 'agency_admin') || Number(data.exp) < Date.now()) throw new Error('La conexión de Drive expiró. Volvé a intentarlo.');
  return data;
}

function sanitizeAdminSettings(settings, clients = []) {
  const base = settings && typeof settings === 'object' ? { ...settings } : { botStaggerMinutes: 5, fontPreset: 'classic' };
  if (base.agencyDrive) base.agencyDrive = sanitizeAgencyDriveSettings(base.agencyDrive, clients);
  return base;
}

async function getAgencyDriveAccessToken(db) {
  const refreshToken = decryptDriveSecret(db?.settings?.agencyDrive?.refreshToken);
  if (!refreshToken) return null;
  return driveAccessTokenFromRefresh(refreshToken);
}

async function exchangeDriveCode(code, redirectUri) {
  const secret = GOOGLE_DRIVE_CLIENT_SECRET();
  if (!secret) throw new Error('Falta configurar el secreto OAuth de Google Drive en el servidor.');
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: GOOGLE_CLIENT_ID(), client_secret: secret, redirect_uri: redirectUri, grant_type: 'authorization_code' })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) throw new Error(data.error_description || 'Google no pudo completar la conexión de Drive.');
  return data;
}

async function driveAccessTokenFromRefresh(refreshToken) {
  const secret = GOOGLE_DRIVE_CLIENT_SECRET();
  if (!secret) throw new Error('Falta configurar el secreto OAuth de Google Drive en el servidor.');
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ refresh_token: refreshToken, client_id: GOOGLE_CLIENT_ID(), client_secret: secret, grant_type: 'refresh_token' })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) throw new Error(data.error_description || 'La autorización de Drive ya no es válida.');
  return data.access_token;
}

async function createDriveFolderForClient(accessToken, client) {
  if (client.driveFolderId) return { id: client.driveFolderId, name: client.driveFolderName || 'Fábrica de Reels' };
  const folderName = `Fábrica de Reels - ${client.businessName || client.igHandle || 'Mi contenido'}`;
  const folderResponse = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
    method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: folderName, mimeType: 'application/vnd.google-apps.folder' })
  });
  const folder = await folderResponse.json().catch(() => ({}));
  if (!folderResponse.ok || !folder.id) throw new Error(folder.error?.message || 'No se pudo crear la carpeta de Drive.');
  const shareResponse = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folder.id)}/permissions?sendNotificationEmail=false`, {
    method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'user', role: 'writer', emailAddress: 'iuratobraian@gmail.com' })
  });
  if (!shareResponse.ok && shareResponse.status !== 409) throw new Error('La carpeta se creó, pero no pudo compartirse con la agencia.');
  client.driveFolderId = folder.id;
  client.driveFolderName = folder.name || folderName;
  return { id: client.driveFolderId, name: client.driveFolderName };
}
const ADMIN_GOOGLE_EMAILS = () => {
  const envList = String(process.env.ADMIN_GOOGLE_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  return new Set([
    'iuratobraian@gmail.com',
    'karen84074070@gmail.com',
    'karen8407407080@gmail.com',
    'braiurato@gmail.com',
    'karen@karenstudio.com',
    'admin@karenstudio.com',
    ...envList
  ]);
};

async function verifyGoogleIdToken(idToken, db = null) {
  if (!idToken || typeof idToken !== 'string') throw new Error('Token de Google inválido.');
  const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`, { signal: AbortSignal.timeout(10_000) });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const reason = payload?.error_description || payload?.error || `HTTP ${res.status}`;
    throw new Error(`No se pudo verificar el token de Google (${reason}).`);
  }
  const expectedAud = GOOGLE_CLIENT_ID(db);
  if (expectedAud && payload.aud !== expectedAud) {
    throw new Error(`Google Client ID no coincide (esperado ${expectedAud.slice(0, 16)}…, recibido ${String(payload.aud || '').slice(0, 16)}…).`);
  }
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(payload.iss)) {
    throw new Error('Emisor de Google inválido.');
  }
  if (!payload.email) throw new Error('Cuenta de Google sin email.');
  // Las cuentas (y la lista de admins) se buscan por email: solo vale un email que Google verificó.
  if (payload.email_verified !== true && payload.email_verified !== 'true') throw new Error('El email de la cuenta de Google no está verificado.');
  return {
    sub: String(payload.sub || ''),
    email: String(payload.email || '').trim().toLowerCase(),
    name: String(payload.name || payload.given_name || payload.email.split('@')[0]).trim(),
    picture: String(payload.picture || '').trim()
  };
}

function createAdminToken() {
  if (!ADMIN_SECRET()) throw new Error('ADMIN_SESSION_SECRET no está configurado.');
  const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000;
  const payload = Buffer.from(JSON.stringify({ exp: expiresAt })).toString('base64url');
  const signature = crypto.createHmac('sha256', ADMIN_SECRET()).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function isValidAdminToken(token) {
  if (!ADMIN_SECRET()) return false;
  const [payload, signature, extra] = String(token || '').split('.');
  if (!payload || !signature || extra) return false;
  const expected = crypto.createHmac('sha256', ADMIN_SECRET()).update(payload).digest();
  let actual;
  try { actual = Buffer.from(signature, 'base64url'); } catch { return false; }
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return false;
  try { return JSON.parse(Buffer.from(payload, 'base64url').toString()).exp > Date.now(); } catch { return false; }
}

const REMOTE_QUEUE_SECRET = () => String(process.env.AGENCY_REMOTE_QUEUE_SECRET || process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_PASSWORD || '').trim();
function remoteQueueSecrets() {
  return [...new Set([
    process.env.AGENCY_REMOTE_QUEUE_SECRET,
    process.env.ADMIN_SESSION_SECRET,
    process.env.ADMIN_PASSWORD
  ].map(value => String(value || '').trim()).filter(Boolean))];
}
function isValidRemoteQueueRequest(req) {
  const provided = String(req.headers['x-agency-queue-secret'] || '');
  if (!provided) return false;
  // Comparación en tiempo constante (sobre el hash, para que el largo no importe): con includes() se podía
  // adivinar el secreto midiendo cuánto tarda la respuesta.
  const digest = value => crypto.createHash('sha256').update(String(value)).digest();
  const given = digest(provided);
  return remoteQueueSecrets().reduce((ok, secret) => crypto.timingSafeEqual(given, digest(secret)) || ok, false);
}
function isAuthorizedQueueWorker(req) {
  return isValidRemoteQueueRequest(req) || isValidAdminToken(getClientTokenFromReq(req));
}

const DEFAULT_LANDING_CONTENT = {
  heroBadge: '01 · ESTRATEGIA Y DEDICACIÓN HUMANA',
  heroTitle: 'Construimos el crecimiento de tu marca con un equipo real enfocado en tus objetivos',
  heroDescription: 'Karen y su equipo cuidan tu Instagram como si fuera propio: estrategia, contenido y una atención cercana, con la tecnología justa para que todo fluya y vos te dediques a tu negocio.',
  heroPrimaryCta: 'Ver transformación ↓',
  heroSecondaryCta: 'Diseñar mi plan',
  heroPortraitUrl: '/agency-assets/karen-portrait.webp',
  heroPortraitAlt: 'Karen · Directora Creativa',
  heroCaptionTitle: 'Karen · Dirección Creativa',
  heroCaptionText: 'Estrategia, estética y acompañamiento real para tu marca',
  heroMetric: '+184% Alcance',
  teamEyebrow: '02 · EQUIPO EN ESTUDIO & TU TIEMPO LIBRE',
  teamTitle: 'Recuperá tus horas mientras nuestro equipo cuida tus redes en oficina',
  teamDescription: 'Sabemos lo agotador que es dirigir un negocio y además pensar qué subir cada día. Por una inversión mensual mínima frente al valor de tu tiempo, delegás toda la producción, orden y seguimiento en un equipo creativo completo.',
  comparisonEyebrow: '03 · ORDEN VISUAL & RESULTADOS',
  comparisonTitle: 'La diferencia entre improvisar y tener un equipo dedicado',
  comparisonDescription: 'Así se ve un perfil real dentro de Instagram cuando pasa de publicarse sin rumbo a tener dirección profesional.',
  workspaceEyebrow: '04 · TU PANEL PRIVADO DE CLIENTE',
  workspaceTitle: 'Todo tu contenido, objetivos y aprobaciones en un solo lugar',
  workspaceDescription: 'Dejá de perseguir archivos por WhatsApp. Tu equipo trabaja con un panel claro, calendario visible y comunicación ordenada.',
  solutionsEyebrow: '05 · ECOSISTEMA DIGITAL · TU TIENDA VENDIENDO TODO EL DÍA',
  solutionsTitle: 'Convertimos tu presencia digital en un sistema que trabaja por vos',
  solutionsLead: 'Muchos negocios pierden ventas todos los días porque cada consulta requiere pasar precios, talles y alias a mano. Por eso diseñamos tu tienda online personalizada o administramos tu web actual para que cada persona que llega desde tus redes compre en tres toques.',
  solutionsDetail: 'Ejemplo real: marcas de cosmética e indumentaria que acompañamos pasaron de responder mensajes manuales a recibir órdenes pagas mientras nuestro equipo mantiene al día productos, precios, banners y SEO técnico.',
  webEyebrow: '06 · PRESENCIA WEB & PUBLICIDAD INTELIGENTE',
  webTitle: 'Tu marca primera cuando alguien busca tu servicio en Google',
  webLead: 'Cuando un potencial cliente te busca en Google o hace clic en un anuncio de Instagram, tenés cinco segundos para transmitir autoridad.',
  webDetail: 'Creamos páginas web y landing pages a medida conectadas con campañas segmentadas en Meta Ads y Google Ads para que cada dólar invertido llegue a personas con intención real de compra.',
  systemsEyebrow: '07 · DESARROLLO & SISTEMAS A MEDIDA',
  systemsTitle: 'Lo que hoy te quita horas, lo resolvemos con herramientas pensadas para tu negocio',
  systemsLead: 'Nuestro equipo diseña integraciones y paneles que te sacan tareas repetitivas de encima y hacen visible cada oportunidad de venta.',
  systemsDetail: 'Desde la atención de consultas hasta el stock y los reportes, construimos el sistema que tu operación necesita.',
  plansEyebrow: '08 · PLANES MENSUALES',
  plansTitle: 'Un equipo que publica, responde y mide por vos',
  plansLead: 'Elegí el nivel de acompañamiento que necesita tu marca y escalá sin sumar tareas a tu día.',
  plansDetail: 'Cada plan lo lleva adelante nuestro equipo, con criterio y atención personal en cada publicación.',
  quoteTitle: 'Diseñemos juntos el plan para tu marca',
  quoteDescription: 'Deslizá las barras según la intensidad que buscás y armemos una propuesta pensada exactamente para tu etapa actual.',
  testimonialsEyebrow: '09 · VOCES QUE CRECEN CON NOSOTROS',
  testimonialsTitle: 'No prometemos magia: construimos procesos que se sostienen',
  footerDescription: 'Dirección creativa, contenido y sistemas digitales para marcas que quieren crecer con orden.'
};

// La web no habla de bots ni automatización (decisión del dueño, 2026-12-17): un texto guardado
// que los mencione se reemplaza por el texto por defecto, que habla del equipo.
const MACHINE_WORDS_RE = /\bbots?\b|robot|automatiz|piloto autom|24\s*\/\s*7|\bIA\b|inteligencia artificial/i;
function getEffectiveLandingContent(db = null) {
  const overrides = { ...(db?.settings?.landingContent || {}) };
  for (const [k, v] of Object.entries(overrides)) {
    if (typeof v === 'string' && MACHINE_WORDS_RE.test(v) && DEFAULT_LANDING_CONTENT[k] !== undefined) delete overrides[k];
  }
  return { ...DEFAULT_LANDING_CONTENT, ...overrides };
}

// ── ROUTES ────────────────────────────────────────────────────────────────
// Archivos que solo están en el disco de una PC (/agency-uploads/…, /media/…): la nube manda a su copia liviana
// en Cloudinary (cada puente la sube y la anota en mediaMirror; ver cloud-media-mirror.mjs). Un <img> no manda
// token y las copias ya son públicas, así que no pide sesión.
app.get('/api/agency/media-mirror', async (req, res) => {
  let key = String(req.query.p || '').split('?')[0].split('#')[0];
  try { key = decodeURIComponent(key); } catch {}
  if (!/^\/(agency-uploads|media)\//.test(key) || key.includes('..')) return res.status(400).end();
  const db = await readDB();
  const url = db?.mediaMirror?.[key]?.url;
  // Cloudinary o, con Cloudinary apagado, la carpeta pública «Espejo del panel» de Google Drive
  if (!url || !/^https:\/\/(res\.cloudinary\.com|lh3\.googleusercontent\.com|drive\.usercontent\.google\.com)\//i.test(url)) return res.status(404).end();
  res.set('Cache-Control', 'public, max-age=600');
  return res.redirect(302, url);
});

// Respaldo en Google Drive (drive-backup.mjs en cada PC): cuando Cloudinary o la copia de la PC no cargan, el panel pide
// acá la miniatura del mismo archivo; con v=view se abre el archivo en Google Drive (si no tiene respaldo, el original).
// Igual que media-mirror no pide sesión (un <img> no manda token): solo entrega la miniatura de un link que ya se conoce.
let driveThumbToken = { value: '', exp: 0 };
app.get('/api/agency/media-drive', async (req, res) => {
  const u = String(req.query.u || '').slice(0, 2000);
  if (!u) return res.status(400).end();
  const db = await readDB();
  const fileId = driveFileIdFor(db, u);
  if (req.query.v === 'view') {
    if (fileId) return res.redirect(302, driveViewUrl(fileId));
    return /^https:\/\//i.test(u) ? res.redirect(302, u) : res.status(404).send('Este archivo todavía no tiene respaldo en Google Drive.');
  }
  if (!fileId) return res.status(404).end();
  try {
    if (!driveThumbToken.value || Date.now() > driveThumbToken.exp) {
      const value = await getAgencyDriveAccessToken(db);
      if (!value) return res.status(404).end();
      driveThumbToken = { value, exp: Date.now() + 45 * 60_000 };
    }
    const size = Math.max(120, Math.min(1600, Number(req.query.s) || 480));
    const img = await fetchDriveThumbnail(driveThumbToken.value, fileId, size);
    if (!img) return res.status(404).end();
    res.set('Content-Type', img.type);
    res.set('Cache-Control', 'public, max-age=86400, s-maxage=604800');
    return res.end(img.buf);
  } catch {
    driveThumbToken = { value: '', exp: 0 };
    return res.status(502).end();
  }
});

app.get('/api/health', (req, res) => {
  const persistentStorageConfigured = hasPersistentStorage();
  const storageProvider = getSupabaseConfig()
    ? 'supabase'
    : (getPostgresUrl()
      ? 'postgres'
      : ((process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL) ? 'kv' : 'memory'));
  res.json({
    ok: true,
    service: 'karen-studio-vercel',
    timestamp: new Date().toISOString(),
    storageProvider,
    capabilities: {
      persistentStorage: persistentStorageConfigured,
      adminLogin: Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_SESSION_SECRET),
      instagramApi: Boolean(process.env.META_APP_ID && process.env.META_APP_SECRET),
      demoData: process.env.KAREN_DEMO_MODE === 'true'
    }
  });
});

app.get('/api/agency/pricing-config', async (req, res) => {
  const db = await readDB();
  res.json({
    success: true,
    config: getEffectivePricingConfig(db),
    services: getEffectiveServicesCatalog(db).filter(s => s.visible)
  });
});

app.get('/api/agency/site-config', async (req, res) => {
  const db = await readDB();
  res.json({
    success: true,
    landingContent: getEffectiveLandingContent(db),
    services: getEffectiveServicesCatalog(db).filter(s => s.visible),
    hiddenServiceIds: getEffectiveServicesCatalog(db).filter(s => !s.visible).map(s => s.id)
  });
});

app.post('/api/agency/quotes/calculate', async (req, res) => {
  const db = await readDB();
  res.json({ success: true, pricing: calculateQuotePrice(req.body || {}, getEffectivePricingConfig(db)) });
});

app.post('/api/agency/quotes', async (req, res) => {
  if (!checkIpRateLimit(req, res, 'quotes', 8)) return;
  const payload = req.body || {};
  if (!payload.email || !payload.businessName || String(payload.password || '').length < 12) {
    return res.status(400).json({ success: false, error: 'Email, businessName y una contraseña de al menos 12 caracteres son requeridos.' });
  }
  const db = await readDB();
  // Un email = una cuenta. Antes se creaba otra cuenta con el mismo email: quedaba primera en la lista, el login
  // por email entraba a la nueva y el dueño real quedaba afuera (y sus tickets de soporte, visibles para el otro).
  const requestedEmail = String(payload.email).trim().toLowerCase();
  if ((db.clients || []).some(c => String(c.email || '').trim().toLowerCase() === requestedEmail)) {
    return res.status(409).json({ success: false, error: 'Ya existe una cuenta con ese email. Iniciá sesión para cambiar tu plan o escribinos para recuperarla.' });
  }
  const pricing = calculateQuotePrice(payload.plan || {}, getEffectivePricingConfig(db));
  const clientId = generateId('cli');
  const cleanHandle = String(payload.igHandle || payload.businessName || 'cliente')
    .replace(/^@/, '')
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .toLowerCase() || clientId;
  const token = `tok_${crypto.randomBytes(16).toString('hex')}`;
  const now = new Date().toISOString();

  const objectives = [
    {
      id: generateId('obj'),
      title: payload.language === 'pt' ? 'Publicações mensais contratadas' : 'Publicaciones mensuales contratadas',
      target: planCount(payload.plan?.postsPerMonth, 12) + planCount(payload.plan?.reelsPerMonth, 4),
      current: 0,
      unit: 'posts',
      status: 'on_track'
    }
  ];
  if (Array.isArray(payload.objectives)) {
    for (const o of payload.objectives) {
      if (o && o.title) {
        objectives.push({
          id: generateId('obj'),
          title: String(o.title).slice(0, 120),
          target: Number(o.target) || 100,
          current: 0,
          unit: String(o.unit || '%'),
          status: 'on_track'
        });
      }
    }
  }

  const newClient = {
    id: clientId,
    name: String(payload.name || 'Cliente').trim(),
    businessName: String(payload.businessName).trim(),
    email: String(payload.email).trim().toLowerCase(),
    passwordHash: hashPassword(payload.password),
    token,
    country: payload.country || 'AR',
    language: payload.language || 'es',
    igHandle: cleanHandle,
    igConnected: false,
    browserProfileDir: `.agent/browser-profiles/${clientId}`,
    sessionFile: `instagram_auth_${cleanHandle}.json`,
    brandTone: payload.brandTone || '',
    targetAudience: payload.targetAudience || '',
    category: payload.category || '',
    accountType: payload.accountType === 'personal' ? 'personal' : (payload.accountType === 'business' ? 'business' : (String(payload.category || '').trim().toLowerCase() === 'marca personal' ? 'personal' : '')),
    niche: payload.niche || '',
    nicheDossier: payload.nicheDossier ? normalizeNicheDossier(payload.nicheDossier, { niche: payload.niche || '' }) : null,
    referredBy: referredByFor(db.clients, payload.referralCode, { exceptEmail: requestedEmail }),
    accessNotes: payload.accessNotes || '',
    status: 'pending_setup',
    createdAt: now,
    plan: {
      postsPerMonth: planCount(payload.plan?.postsPerMonth, 12),
      reelsPerMonth: planCount(payload.plan?.reelsPerMonth, 4),
      storiesPerDay: planCount(payload.plan?.storiesPerDay, 2),
      contentCreation: payload.plan?.contentCreation || 'hybrid',
      communityManagement: Boolean(payload.plan?.communityManagement),
      dmAutomation: Boolean(payload.plan?.dmAutomation),
      growthOutreach: Boolean(payload.plan?.growthOutreach),
      includeWebBundle: Boolean(payload.plan?.includeWebBundle),
      platforms: Array.isArray(payload.plan?.platforms) ? payload.plan.platforms : ['instagram'],
      monthlyPriceUSD: pricing.totalUSD,
      billingMonths: pricing.prepay?.months || 1,
      currency: payload.currency || (payload.country === 'BR' ? 'BRL' : 'ARS'),
      acceptedAt: now
    },
    billing: {
      startDate: now.slice(0, 10),
      dueDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
      nextBillingDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
      amountDueUSD: pricing.totalUSD,
      // Primer pago: cubre `prepaidMonths` meses con el descuento de pago adelantado
      prepaidMonths: pricing.prepay?.months || 1,
      firstPaymentUSD: pricing.prepay?.totalUSD ?? pricing.totalUSD,
      firstPaymentPending: true,
      currency: payload.currency || 'USD',
      paymentStatus: 'pending',
      paymentMethod: 'transfer',
      contractedSummary: `${planCount(payload.plan?.postsPerMonth, 12)} Feed · ${planCount(payload.plan?.reelsPerMonth, 4)} Reels · ${planCount(payload.plan?.storiesPerDay, 2)} Historias/día`,
      lastPaymentAt: null,
      payments: []
    },
    enabledPanels: { redes: false, dms: false, tienda: false, landing: false, ads: false, automation: false },
    extras: [],
    objectives,
    metrics: { followers: 0, followersStart: 0, reachMonthly: 0, engagementRate: 0, postsPublished: 0, dmsReceived: 0, dmsSent: 0, commentsReplied: 0 },
    uploads: [],
    posts: [],
    dms: [],
    comments: []
  };

  db.clients.unshift(newClient);
  db.quotes = Array.isArray(db.quotes) ? db.quotes : [];
  db.quotes.unshift({ id: generateId('quo'), clientId, businessName: newClient.businessName, pricing, status: 'accepted', createdAt: now });
  const notif = notifyAdmin(db, {
    clientId,
    clientName: newClient.businessName,
    type: 'new_client',
    message: `${newClient.name} (${newClient.businessName}) aceptó presupuesto de US$ ${pricing.totalUSD}/mes para @${cleanHandle}. Falta el pago.`,
    createdAt: now
  }, { max: 80 });
  const refNotice = referralNotification(newClient);
  if (refNotice) notifyAdmin(db, { ...refNotice, createdAt: now }, { max: 80 });

  await saveDB(db);
  try { await notif.phone; } catch {}
  res.json({ success: true, client: sanitizeClient(newClient), token, pricing });
});

app.post('/api/agency/auth/login', async (req, res) => {
  if (!checkIpRateLimit(req, res, 'client_login', 10)) return;
  try {
    const { email, password } = req.body || {};
    const db = await readDB();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const client = db.clients.find(c => c.email === cleanEmail);
    if (!client || !verifyPassword(password, client.passwordHash)) {
      return res.status(401).json({ success: false, error: 'Credenciales inválidas / Credenciais inválidas' });
    }
    if (!String(client.passwordHash || '').startsWith('scrypt$')) {
      client.passwordHash = hashPassword(password);
      await saveDB(db);
    }
    if (!client.token) {
      client.token = `tok_${crypto.randomBytes(16).toString('hex')}`;
      await saveDB(db);
    }
    res.json({ success: true, client: sanitizeClient(client), token: client.token });
  } catch (err) {
    console.error('[AUTH] Error en login por email:', err);
    res.status(503).json({ success: false, error: 'No se pudo completar el inicio de sesión. Intentá nuevamente en unos segundos.' });
  }
});

app.get('/api/agency/client/me', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const client = db.clients.find(c => c.token === token);
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
  res.json({ success: true, client: sanitizeClient(client) });
});

app.put('/api/agency/client/account', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const client = db.clients.find(c => c.token === token);
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

  const { igHandle, niche, category, accountType, brandTone, targetAudience, aiContentBrief, accessNotes, storyAutoOverlays } = req.body || {};
  if (igHandle) {
    const prevHandle = String(client.igHandle || '').replace(/^@+/, '').trim();
    const cleanHandle = String(igHandle).replace(/^@/, '').replace(/[^a-zA-Z0-9._-]/g, '').toLowerCase();
    if (cleanHandle) {
      client.igHandle = cleanHandle;
      client.sessionFile = `instagram_auth_${cleanHandle}.json`;
      if (client.socialAccounts?.instagram) {
        client.socialAccounts.instagram = { ...client.socialAccounts.instagram, handle: cleanHandle };
      }
      if (prevHandle.toLowerCase() !== cleanHandle.toLowerCase()) {
        const testerHandle = String(client.metaTester?.handle || '').replace(/^@+/, '').trim().toLowerCase();
        if (client.metaTester && (!testerHandle || testerHandle !== cleanHandle.toLowerCase())) {
          delete client.metaTester;
        }
        const metaUser = String(client.metaInstagram?.username || client.metaInstagramUsername || '').replace(/^@+/, '').trim().toLowerCase();
        if ((client.metaInstagram || client.metaInstagramConnected) && metaUser && metaUser !== cleanHandle.toLowerCase()) {
          delete client.metaInstagram;
          delete client.metaInstagramUsername;
          delete client.metaInstagramId;
          delete client.metaInstagramExpiresAt;
          client.metaInstagramConnected = false;
          client.metaInstagramDisconnectedAt = new Date().toISOString();
        }
      }
      client.socialAccountsUpdatedAt = new Date().toISOString();
    }
  }
  if (accountType === 'personal' || accountType === 'business') client.accountType = accountType;
  if (category !== undefined) client.category = String(category).trim().slice(0, 80);
  if (niche !== undefined) client.niche = String(niche).trim().slice(0, 120);
  if (brandTone !== undefined) client.brandTone = String(brandTone).trim().slice(0, 240);
  if (targetAudience !== undefined) client.targetAudience = String(targetAudience).trim().slice(0, 240);
  if (aiContentBrief !== undefined) client.aiContentBrief = String(aiContentBrief).trim().slice(0, 1000);
  if (accessNotes !== undefined) client.accessNotes = String(accessNotes);
  if (typeof storyAutoOverlays === 'boolean') {
    client.storyAutoOverlays = storyAutoOverlays;
    client.socialAccountsUpdatedAt = new Date().toISOString();
  }

  db.notifications.unshift({
    id: generateId('notif'),
    clientId: client.id,
    clientName: client.businessName,
    type: 'credentials_updated',
    message: `${client.businessName} (@${client.igHandle}) actualizó los datos de su cuenta.`,
    read: false,
    createdAt: new Date().toISOString()
  });

  await saveDB(db);
  res.json({ success: true, client: sanitizeClient(client) });
});

app.post('/api/agency/client/drive-folder', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const client = db.clients.find(c => c.token === token);
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
  const folderId = String(req.body?.folderId || '').trim();
  if (!folderId) return res.status(400).json({ success: false, error: 'Carpeta de Drive requerida.' });
  client.driveFolderId = folderId.slice(0, 160);
  client.driveFolderName = String(req.body?.folderName || 'Fábrica de Reels').slice(0, 160);
  client.driveConnectedAt = new Date().toISOString();
  await saveDB(db);
  res.json({ success: true, client: sanitizeClient(client) });
});

function metaOAuthRedirectUri(req) {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  return String(process.env.META_REDIRECT_URI || `${forwardedProto}://${req.get('host')}/api/agency/meta/callback`).trim();
}

function signMetaOAuthState(payload) {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', ADMIN_SECRET() || 'karen-meta-state').update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyMetaOAuthState(stateStr) {
  const [data, sig] = String(stateStr || '').split('.');
  if (!data || !sig) return null;
  const expected = crypto.createHmac('sha256', ADMIN_SECRET() || 'karen-meta-state').update(data).digest('base64url');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!parsed?.clientId || (parsed.exp && Date.now() > Number(parsed.exp))) return null;
    return parsed;
  } catch {
    return null;
  }
}

// Si META_APP_SECRET no es la clave de la App de Instagram, Meta rechaza el canje del código con un engañoso
// "redirect_uri is identical". Se comprueba con el token de una cuenta ya conectada (resultado cacheado 10 min).
const META_SECRET_HELP = 'La clave META_APP_SECRET cargada en Vercel no es la de la App de Instagram. En developers.facebook.com → tu app → Instagram → «Configuración de la API con inicio de sesión con Instagram», copiá la «Clave secreta de la app de Instagram» (no la de Configuración básica), pegala en Vercel como META_APP_SECRET y volvé a desplegar.';
let metaSecretCheckCache = { key: '', at: 0, result: null };
async function metaAppSecretProblem(db, meta) {
  if (!meta.appSecret) return 'Falta META_APP_SECRET en Vercel.';
  const key = crypto.createHash('sha256').update(`${meta.appId}:${meta.appSecret}`).digest('hex');
  if (metaSecretCheckCache.key === key && Date.now() - metaSecretCheckCache.at < 10 * 60_000) return metaSecretCheckCache.result;
  const token = (db.clients || []).map(c => c.metaInstagram?.accessToken).find(Boolean);
  const check = await checkInstagramAppSecret({ appSecret: meta.appSecret, accessToken: token }).catch(() => ({ ok: null }));
  const result = check.ok === false ? META_SECRET_HELP : null;
  metaSecretCheckCache = { key, at: Date.now(), result };
  return result;
}

// ── El cliente conecta su Instagram solo (soporta API propia de Meta y Composio en paralelo) ──
app.get('/api/agency/client/instagram/status', async (req, res) => {
  try {
    const db = await readDB();
    const client = db.clients.find(c => c.token === getClientTokenFromReq(req));
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const meta = resolveMetaConfig(db.settings);
    const metaAvailable = Boolean(meta.appId && meta.appSecret);
    const metaConnected = Boolean(client.metaInstagram?.accessToken);

    const apiKey = resolveComposioApiKey(db.settings);
    let composioConnected = Boolean(client.composioConnected);
    if (apiKey) {
      try {
        const st = await getClientInstagramConnection({ apiKey, userId: client.composioUserId || client.id });
        if (client.composioConnected !== st.connected) {
          client.composioConnected = st.connected;
          if (st.connectionId) client.composioConnectionId = st.connectionId;
          if (st.connected) client.composioConnectedAt = new Date().toISOString();
          await saveDB(db);
        }
        composioConnected = Boolean(st.connected);
      } catch { /* fallback to cached composioConnected */ }
    }

    const apiProvider = client.igApiProvider || 'auto';
    const connected = Boolean(metaConnected || composioConnected);
    const activeProvider = metaConnected && apiProvider !== 'composio'
      ? 'meta'
      : (composioConnected ? 'composio' : ((metaAvailable && apiProvider !== 'composio') ? 'meta' : 'composio'));

    res.json({
      success: true,
      provider: activeProvider,
      apiProvider,
      available: Boolean(metaAvailable || apiKey),
      connected,
      username: client.metaInstagram?.username || null,
      expiresAt: client.metaInstagram?.expiresAt || null,
      meta: {
        available: metaAvailable,
        connected: metaConnected,
        username: client.metaInstagram?.username || null,
        expiresAt: client.metaInstagram?.expiresAt || null
      },
      composio: {
        available: Boolean(apiKey),
        connected: composioConnected
      },
      metaTester: {
        status: client.metaTester?.status || null,
        invitedAt: client.metaTester?.invitedAt || null
      },
      publishMode: client.igPublishMode || 'auto'
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/agency/client/instagram/connect', async (req, res) => {
  try {
    const db = await readDB();
    const client = db.clients.find(c => c.token === getClientTokenFromReq(req));
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const requested = String(req.body?.provider || '').toLowerCase();
    const pref = requested || (client.igApiProvider || 'auto');
    const meta = resolveMetaConfig(db.settings);
    const metaAvailable = Boolean(meta.appId && meta.appSecret);

    if (metaAvailable && pref !== 'composio') {
      const secretProblem = await metaAppSecretProblem(db, meta);
      if (secretProblem) return res.status(503).json({ success: false, error: 'La conexión con Instagram está en mantenimiento: avisale a la agencia.' });
      const returnUrl = String(req.body?.callbackUrl || '/').slice(0, 500);
      const redirectUri = metaOAuthRedirectUri(req);
      const state = signMetaOAuthState({ clientId: client.id, returnUrl, redirectUri, exp: Date.now() + 15 * 60_000 });
      const redirectUrl = createInstagramOAuthUrl({
        appId: meta.appId,
        redirectUri,
        state
      });
      return res.json({ success: true, provider: 'meta', redirectUrl });
    }

    const apiKey = resolveComposioApiKey(db.settings);
    if (!apiKey) return res.status(503).json({ success: false, error: 'La conexión todavía no está habilitada por la agencia.' });
    const userId = client.composioUserId || client.id;
    const callbackUrl = String(req.body?.callbackUrl || `${req.protocol}://${req.get('host')}/`).slice(0, 500);
    const auth = await createInstagramAuthLink({ apiKey, userId, callbackUrl, authConfigId: db.settings?.composioAuthConfigId || undefined });
    client.composioUserId = userId;
    await saveDB(db);
    res.json({ success: true, provider: 'composio', redirectUrl: auth.redirectUrl });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 💬 Verificación oficial del Webhook de WhatsApp Business (Meta Cloud API)
app.get('/api/agency/whatsapp/webhook', async (req, res) => {
  const mode = String(req.query['hub.mode'] || '');
  const token = String(req.query['hub.verify_token'] || '');
  const challenge = String(req.query['hub.challenge'] || '');
  let matches = Boolean(token) && token === defaultVerifyToken();
  if (!matches && token) {
    try {
      const db = await readDB();
      matches = (db?.clients || []).some(c => c.whatsappConfig?.verifyToken && c.whatsappConfig.verifyToken === token);
    } catch {}
  }
  if (mode === 'subscribe' && matches) {
    return res.status(200).type('text/plain; charset=utf-8').send(challenge);
  }
  return res.sendStatus(403);
});

// Recepción de eventos de WhatsApp Business (ACK inmediato 200 requerido por Meta)
app.post('/api/agency/whatsapp/webhook', async (req, res) => {
  // Firma de Meta: sin esto cualquiera que conozca la URL podría inyectar mensajes falsos
  const appSecret = String(process.env.META_APP_SECRET || process.env.INSTAGRAM_APP_SECRET || '').trim();
  const signature = verifyMetaSignature(req.rawBody, req.get('x-hub-signature-256'), appSecret);
  if (!signature.ok) return res.sendStatus(403);
  res.sendStatus(200); // Meta exige el ACK inmediato; el resto sigue en segundo plano
  try {
    const entry = req.body?.entry?.[0]?.changes?.[0]?.value;
    const phoneNumberId = String(entry?.metadata?.phone_number_id || '');
    const msg = entry?.messages?.[0];
    if (!phoneNumberId || !msg || msg.type !== 'text') return;
    const db = await readDB();
    const client = (db?.clients || []).find(c => c.whatsappConfig?.enabled && c.whatsappConfig?.phoneNumberId === phoneNumberId);
    if (!client) return;
    const from = String(msg.from || '');
    const incomingText = String(msg.text?.body || '').trim();
    if (!from || !incomingText) return;

    const history = (Array.isArray(client.whatsappLog) ? client.whatsappLog : [])
      .filter(l => l.from === from)
      .slice(0, 3)
      .reverse()
      .flatMap(l => [
        { role: 'user', text: l.incoming || '' },
        ...(l.reply ? [{ role: 'assistant', text: l.reply }] : [])
      ]);

    let reply = '';
    let handoff = false;
    let sendError = '';
    if (client.whatsappConfig?.autoReply !== false) {
      const out = await generateWhatsappReply({ client, incomingText, history, aiFn: callGeminiAI });
      reply = out.reply || '';
      handoff = Boolean(out.handoff);
      if (reply && client.whatsappConfig?.accessToken) {
        try {
          await sendWhatsappCloudText({
            phoneNumberId,
            accessToken: client.whatsappConfig.accessToken,
            to: from,
            text: reply
          });
        } catch (err) {
          sendError = err.message;
        }
      } else if (reply) {
        sendError = 'Sin token de acceso guardado: no se pudo enviar la respuesta.';
      }
    }

    client.whatsappLog = [
      { at: new Date().toISOString(), from, incoming: incomingText, reply, handoff, ...(sendError ? { error: sendError } : {}) },
      ...(Array.isArray(client.whatsappLog) ? client.whatsappLog : [])
    ].slice(0, 60);
    await saveDB(db);
  } catch {}
});

app.get('/api/agency/meta/callback', async (req, res) => {
  try {
    const { code, state, error, error_description } = req.query;
    // Texto plano, no HTML: el mensaje viene en la URL y como HTML permitía inyectar <script> en el dominio del panel
    // (con acceso a los tokens guardados en el navegador).
    res.type('text/plain; charset=utf-8');
    if (error) {
      return res.status(400).send(`Error de autorización en Meta: ${String(error_description || error).slice(0, 300)}`);
    }
    const parsedState = verifyMetaOAuthState(state);
    if (!parsedState || !code) {
      return res.status(400).send('Falta el código OAuth o el estado es inválido/expirado.');
    }

    const db = await readDBFresh();
    const client = db.clients.find(c => c.id === parsedState.clientId);
    if (!client) return res.status(404).send('Cliente no encontrado.');

    const meta = resolveMetaConfig(db.settings);
    const redirectUri = String(parsedState.redirectUri || metaOAuthRedirectUri(req)).trim();
    let conn;
    try {
      conn = await connectWithAuthCode({
        appId: meta.appId,
        appSecret: meta.appSecret,
        redirectUri,
        code: String(code),
        apiVersion: meta.apiVersion
      });
    } catch (tokErr) {
      console.error('[META-CALLBACK] token exchange failed', JSON.stringify({
        clientId: parsedState.clientId,
        appId: meta.appId,
        redirectUri,
        fromState: Boolean(parsedState.redirectUri),
        host: req.get('host'),
        proto: String(req.headers['x-forwarded-proto'] || req.protocol || ''),
        codeLen: String(code).length,
        hasHash: /#_/.test(String(code)),
        error: String(tokErr?.message || tokErr).slice(0, 300)
      }));
      const secretProblem = /verification code|client secret/i.test(String(tokErr?.message || ''))
        ? await metaAppSecretProblem(db, meta)
        : null;
      if (secretProblem) {
        console.error('[META-CALLBACK] META_APP_SECRET no corresponde a la App de Instagram');
        return res.status(500).send(`No se pudo completar la conexión con Instagram: ${secretProblem}`);
      }
      throw tokErr;
    }

    const nowIso = new Date().toISOString();
    client.metaInstagram = {
      ...conn,
      connectedAt: nowIso
    };
    client.metaInstagramConnected = true;
    delete client.metaInstagramDisconnectedAt;
    client.igPublishMode = 'api';
    client.igPublishModeUpdatedAt = nowIso;
    client.igApiProvider = 'meta';
    client.igApiProviderUpdatedAt = nowIso;
    if (!client.igHandle && conn.username) client.igHandle = `@${conn.username}`;
    await saveDB(db);

    // "//otro-sitio" o "/\otro-sitio" el navegador los toma como otro dominio: solo rutas propias o URLs completas.
    const target = /^https?:\/\/|^\/(?![\/\\])/i.test(parsedState.returnUrl || '') ? parsedState.returnUrl : '/';
    const sep = target.includes('?') ? '&' : '?';
    return res.redirect(`${target}${sep}meta_ig=connected`);
  } catch (err) {
    return res.status(500).send(`No se pudo completar la conexión con Instagram: ${err.message}`);
  }
});

// Toda ruta /api/agency/admin/* exige sesión de admin (salvo el login). Va ANTES de la primera ruta de admin:
// Express solo protege las rutas registradas después del middleware.
app.use('/api/agency/admin', (req, res, next) => {
  if (req.path === '/login') return next();
  if (!isValidAdminToken(getClientTokenFromReq(req))) return res.status(401).json({ success: false, error: 'Admin authentication required' });
  next();
});

// ═══════════════════════════════════════════════════════════════
// 💬 WhatsApp Business Cloud API (Meta) — configuración por cliente
// ═══════════════════════════════════════════════════════════════
const WA_DEFAULT_APP_ID = '774728925442791';
const WA_DEFAULT_CONFIG_ID = '1019039360858666';

function whatsappPublicSetup(req, db) {
  const meta = resolveMetaConfig(db?.settings);
  const proto = String(req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim();
  return {
    appId: meta.appId || process.env.WHATSAPP_APP_ID || WA_DEFAULT_APP_ID,
    configId: String(process.env.WHATSAPP_EMBEDDED_CONFIG_ID || WA_DEFAULT_CONFIG_ID),
    // Sin app secret no se puede canjear el código del QR ni validar la firma del webhook
    canUseQr: Boolean(meta.appId && meta.appSecret),
    webhookUrl: `${proto}://${req.get('host')}/api/agency/whatsapp/webhook`,
    verifyToken: defaultVerifyToken()
  };
}

function findWhatsappClient(db, id, res) {
  const client = (db?.clients || []).find(c => c.id === id);
  if (!client) {
    res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
    return null;
  }
  return client;
}

app.get('/api/agency/admin/clients/:id/whatsapp', async (req, res) => {
  try {
    const db = await readDB();
    const client = findWhatsappClient(db, req.params.id, res);
    if (!client) return;
    res.json({
      success: true,
      whatsapp: publicWhatsappConfig(client.whatsappConfig),
      recentLog: Array.isArray(client.whatsappLog) ? client.whatsappLog.slice(0, 20) : [],
      setup: whatsappPublicSetup(req, db)
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.put('/api/agency/admin/clients/:id/whatsapp', async (req, res) => {
  try {
    const db = await readDB();
    const client = findWhatsappClient(db, req.params.id, res);
    if (!client) return;
    client.whatsappConfig = normalizeWhatsappConfig(req.body || {}, client.whatsappConfig);
    await saveDB(db);
    res.json({ success: true, whatsapp: publicWhatsappConfig(client.whatsappConfig) });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Alta por QR (Embedded Signup de Meta): el navegador trae el código y acá se completa la conexión real
app.post('/api/agency/admin/clients/:id/whatsapp/connect-code', async (req, res) => {
  try {
    const db = await readDB();
    const client = findWhatsappClient(db, req.params.id, res);
    if (!client) return;
    const meta = resolveMetaConfig(db?.settings);
    if (!meta.appId || !meta.appSecret) {
      return res.status(400).json({ success: false, error: 'Falta configurar META_APP_ID y META_APP_SECRET en el servidor para poder conectar por QR.' });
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
    await saveDB(db);

    const failed = out.steps.filter(s => !s.ok);
    res.json({
      success: true,
      whatsapp: publicWhatsappConfig(client.whatsappConfig),
      steps: out.steps,
      warning: failed.length
        ? `Quedó guardado, pero revisá: ${failed.map(s => `${s.step}${s.detail ? ` (${s.detail})` : ''}`).join(', ')}.`
        : ''
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Números del WABA, para elegir cuál usar cuando la cuenta tiene más de uno
app.get('/api/agency/admin/clients/:id/whatsapp/numbers', async (req, res) => {
  try {
    const db = await readDB();
    const client = findWhatsappClient(db, req.params.id, res);
    if (!client) return;
    const cfg = normalizeWhatsappConfig(client.whatsappConfig);
    if (!cfg.wabaId || !cfg.accessToken) {
      return res.status(400).json({ success: false, error: 'Primero conectá la cuenta (falta WABA ID o token).' });
    }
    const numbers = await listWabaPhoneNumbers({ wabaId: cfg.wabaId, accessToken: cfg.accessToken });
    res.json({ success: true, numbers });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/agency/admin/clients/:id/whatsapp/disconnect', async (req, res) => {
  try {
    const db = await readDB();
    const client = findWhatsappClient(db, req.params.id, res);
    if (!client) return;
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
    await saveDB(db);
    res.json({ success: true, whatsapp: publicWhatsappConfig(client.whatsappConfig) });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/agency/admin/clients/:id/whatsapp/test-reply', async (req, res) => {
  try {
    const db = await readDB();
    const client = findWhatsappClient(db, req.params.id, res);
    if (!client) return;
    const message = String(req.body?.message || '').trim();
    if (!message) return res.status(400).json({ success: false, error: 'Escribí un mensaje de prueba.' });
    const out = await generateWhatsappReply({
      client,
      incomingText: message,
      history: Array.isArray(req.body?.history) ? req.body.history : [],
      aiFn: callGeminiAI
    });
    res.json({ success: true, ...out });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Guía paso a paso (Lucas Cabrera) mientras se conecta el número real
app.post('/api/agency/admin/clients/:id/whatsapp/guide', async (req, res) => {
  try {
    const db = await readDB();
    const client = findWhatsappClient(db, req.params.id, res);
    if (!client) return;
    const pub = publicWhatsappConfig(client.whatsappConfig);
    const setup = whatsappPublicSetup(req, db);
    const missing = whatsappMissingSteps(pub);
    const question = String(req.body?.question || 'Guiame paso a paso para conectar WhatsApp real.').trim().slice(0, 500);
    const promptText = [
      'Sos Lucas Cabrera y acompañás al dueño de la agencia a conectar un número REAL de WhatsApp Business (API oficial de Meta) desde este panel.',
      'Hablá en español rioplatense claro, cálido y práctico, SIN jerga técnica. Respondé en 3 a 5 líneas cortas diciendo exactamente el próximo clic o dato que falta.',
      `Cliente: ${client.businessName || client.name || 'sin nombre'}.`,
      `Estado: ${pub.connected ? 'CONECTADO' : 'faltan datos'}.`,
      missing.length ? `Pendiente: ${missing.join(', ')}.` : 'Está todo cargado: solo falta mandar un mensaje de prueba al número.',
      `El botón "Conectar WhatsApp con QR" hace todo solo (token, registro del número y webhook).${setup.canUseQr ? '' : ' OJO: hoy el servidor no tiene META_APP_ID/META_APP_SECRET, así que el QR no va a funcionar hasta cargarlos.'}`,
      `Si lo hace a mano: Webhook URL ${setup.webhookUrl} y token de verificación ${setup.verifyToken}.`,
      `Pregunta del dueño: "${question}"`
    ].filter(Boolean).join('\n');
    let reply = '';
    try { reply = String(await callGeminiAI({ promptText }) || '').trim(); } catch {}
    if (!reply) {
      reply = missing.length
        ? `Vamos paso a paso 😊 Te falta: ${missing.join(', ')}. Lo más rápido es tocar "Conectar WhatsApp con QR" e iniciar sesión con Meta; si preferís a mano, los datos están en developers.facebook.com → tu App → WhatsApp → Configuración de la API.`
        : '¡Ya está todo cargado! Mandate un mensaje al número desde otro celular y fijate que Julieta conteste.';
    }
    res.json({ success: true, reply, missing, connected: pub.connected, setup });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/agency/admin/clients/:id/meta/status', async (req, res) => {
  try {
    const db = req.query.fresh === '1' ? await readDBFresh() : await readDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const meta = resolveMetaConfig(db.settings);
    const hasAccessToken = Boolean(client.metaInstagram?.accessToken);
    res.json({
      success: true,
      configured: Boolean(meta.appId && meta.appSecret),
      appId: meta.appId || null,
      connected: Boolean(hasAccessToken || client.metaInstagramConnected),
      hasAccessToken,
      username: client.metaInstagram?.username || client.metaInstagramUsername || null,
      igUserId: client.metaInstagram?.igUserId || client.metaInstagramId || null,
      accountType: client.metaInstagram?.accountType || null,
      expiresAt: client.metaInstagram?.expiresAt || client.metaInstagramExpiresAt || null,
      connectedAt: client.metaInstagram?.connectedAt || null,
      apiProvider: client.igApiProvider || 'auto',
      disconnectedAt: client.metaInstagramDisconnectedAt || null,
      metaTester: client.metaTester || null
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.put('/api/agency/admin/clients/:id/meta/tester-status', async (req, res) => {
  try {
    const db = await readDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const status = String(req.body?.status || 'invited').trim();
    const handle = String(req.body?.handle || client.igHandle || '').replace(/^@+/, '').trim();
    client.metaTester = {
      status,
      handle,
      invitedAt: req.body?.invitedAt || new Date().toISOString()
    };
    await saveDB(db);
    res.json({ success: true, metaTester: client.metaTester });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/agency/admin/clients/:id/meta/disconnect', async (req, res) => {
  try {
    const db = await readDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    delete client.metaInstagram;
    delete client.metaInstagramUsername;
    delete client.metaInstagramId;
    delete client.metaInstagramExpiresAt;
    client.metaInstagramConnected = false;
    client.metaInstagramDisconnectedAt = new Date().toISOString();
    await saveDB(db);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.put('/api/agency/admin/clients/:id/ig-api-provider', async (req, res) => {
  try {
    const provider = String(req.body?.provider || 'auto').toLowerCase();
    if (!['auto', 'meta', 'composio'].includes(provider)) {
      return res.status(400).json({ success: false, error: 'Proveedor inválido (auto | meta | composio).' });
    }
    const db = await readDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    client.igApiProvider = provider;
    client.igApiProviderUpdatedAt = new Date().toISOString();
    await saveDB(db);
    res.json({ success: true, provider });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/agency/remote/meta-publish', async (req, res) => {
  try {
    if (!isAuthorizedQueueWorker(req)) {
      return res.status(401).json({ success: false, error: 'Unauthorized remote worker' });
    }
    const { clientId, kind = 'feed', caption = '', imageUrl = '', videoUrl = '', items = [], shareToFeed = true, coverUrl = '', thumbOffset } = req.body || {};
    const db = await readDB();
    const client = db.clients.find(c => c.id === clientId);
    if (!client?.metaInstagram?.accessToken) {
      return res.status(400).json({ success: false, error: 'El cliente no tiene Meta API Propia conectada en la nube.' });
    }
    const meta = resolveMetaConfig(db.settings);
    const result = await publishToInstagram({
      accessToken: client.metaInstagram.accessToken,
      igUserId: client.metaInstagram.igUserId || 'me',
      kind,
      caption,
      imageUrl,
      videoUrl,
      items,
      shareToFeed,
      coverUrl,
      thumbOffset,
      apiVersion: meta.apiVersion
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/agency/admin/meta/switch-all-to-api', async (req, res) => {
  try {
    const db = await readDB();
    const nowIso = new Date().toISOString();
    let updated = 0;
    for (const c of db.clients || []) {
      c.igPublishMode = 'api';
      c.igPublishModeUpdatedAt = nowIso;
      c.igApiProvider = 'meta';
      c.igApiProviderUpdatedAt = nowIso;
      updated++;
    }
    await saveDB(db);
    res.json({ success: true, updated });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/agency/admin/clients/:id/meta/connect', async (req, res) => {
  try {
    const db = await readDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const meta = resolveMetaConfig(db.settings);
    if (!meta.appId || !meta.appSecret) {
      return res.status(503).json({ success: false, error: 'Faltan META_APP_ID y META_APP_SECRET en el entorno.' });
    }
    const secretProblem = await metaAppSecretProblem(db, meta);
    if (secretProblem) return res.status(503).json({ success: false, error: secretProblem });
    const returnUrl = String(req.body?.returnUrl || '/').slice(0, 500);
    const redirectUri = metaOAuthRedirectUri(req);
    const state = signMetaOAuthState({ clientId: client.id, returnUrl, redirectUri, exp: Date.now() + 15 * 60_000 });
    const redirectUrl = createInstagramOAuthUrl({
      appId: meta.appId,
      redirectUri,
      state
    });
    res.json({ success: true, redirectUrl });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/agency/admin/clients/:id/meta/refresh', async (req, res) => {
  try {
    const db = await readDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client?.metaInstagram?.accessToken) {
      return res.status(400).json({ success: false, error: 'El cliente no tiene Instagram conectado por API directa de Meta.' });
    }
    const renewed = await refreshLongLivedToken({ accessToken: client.metaInstagram.accessToken });
    client.metaInstagram.accessToken = renewed.accessToken;
    client.metaInstagram.expiresAt = renewed.expiresAt;
    client.metaInstagram.refreshedAt = new Date().toISOString();
    await saveDB(db);
    res.json({ success: true, expiresAt: renewed.expiresAt });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/agency/admin/clients/:id/meta/analytics', async (req, res) => {
  try {
    const db = await readDBFresh();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client?.metaInstagram?.accessToken) {
      return res.status(400).json({ success: false, error: 'El cliente no tiene Instagram conectado por API directa de Meta.' });
    }
    const meta = resolveMetaConfig(db.settings);
    const [analytics, limit] = await Promise.all([
      getInstagramAnalytics({
        accessToken: client.metaInstagram.accessToken,
        igUserId: client.metaInstagram.igUserId || 'me',
        mediaLimit: 25,
        apiVersion: meta.apiVersion
      }),
      getInstagramPublishingLimit({
        accessToken: client.metaInstagram.accessToken,
        igUserId: client.metaInstagram.igUserId || 'me',
        apiVersion: meta.apiVersion
      }).catch(() => null)
    ]);
    applyMetaAnalyticsToClient(client, analytics);
    await saveDB(db);
    res.json({ success: true, analytics, limit, client: sanitizeClientForPublic(client) });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/agency/admin/clients/:id/meta/publish', async (req, res) => {
  try {
    if (!isValidAdminToken(getClientTokenFromReq(req))) {
      return res.status(401).json({ success: false, error: 'Admin authentication required' });
    }
    const db = await readDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client?.metaInstagram?.accessToken) {
      return res.status(400).json({ success: false, error: 'El cliente no tiene Instagram conectado por API directa de Meta.' });
    }
    const meta = resolveMetaConfig(db.settings);
    const { kind = 'feed', caption = '', imageUrl = '', videoUrl = '', items = [], shareToFeed = true, coverUrl = '', thumbOffset } = req.body || {};
    const result = await publishToInstagram({
      accessToken: client.metaInstagram.accessToken,
      igUserId: client.metaInstagram.igUserId || 'me',
      kind,
      caption,
      imageUrl,
      videoUrl,
      items,
      shareToFeed,
      coverUrl,
      thumbOffset,
      apiVersion: meta.apiVersion
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ── Clave de Instagram del cliente: llega YA cifrada desde su navegador. Acá no se puede leer. ──
app.get('/api/agency/client/instagram/credential-key', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.token === getClientTokenFromReq(req));
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
  const k = db.settings?.igCredKey;
  res.json({
    success: true,
    available: Boolean(k?.spki),
    spki: k?.spki || '',
    keyId: k?.keyId || '',
    saved: Boolean(client.igCredential?.data),
    savedAt: client.igCredential?.savedAt || null,
    crossPost: client.crossPost || null
  });
});

const igHandleVerifyCache = new Map();
const IG_HANDLE_CACHE_TTL_MS = 10 * 60_000;

function normalizeCleanIgHandle(raw) {
  return String(raw || '').trim().replace(/^@+/, '').trim();
}

function isValidIgHandleFormat(raw) {
  const s = String(raw || '').trim();
  if (!s || /@/.test(s)) return false;
  if (/^\d+$/.test(s)) return false;
  if (!/^[a-zA-Z0-9._]{1,30}$/.test(s)) return false;
  if (s.startsWith('.') || s.endsWith('.') || s.includes('..')) return false;
  return true;
}

function decodeHtmlEntitiesBasic(str) {
  return String(str || '')
    .replace(/&#0*64;|&#x0*40;/gi, '@')
    .replace(/&#x2022;|&#8226;/gi, '•')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function parseIgProfileFromHtml(html, clean) {
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const handleRe = new RegExp(`\\(@${escaped}\\)`, 'i');
  const titleMatch = /<title[^>]*>([^<]+)<\/title>/i.exec(html);
  const ogTitleMatch = /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i.exec(html)
    || /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i.exec(html);
  const candidates = [titleMatch?.[1], ogTitleMatch?.[1]].filter(Boolean).map(decodeHtmlEntitiesBasic);
  for (const text of candidates) {
    if (handleRe.test(text)) {
      const fullName = text.split(/\s*\(@/i)[0].trim();
      return { validFormat: true, exists: true, username: clean, fullName, verifiedVia: 'ig_html' };
    }
  }
  const ogUrlMatch = /<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']+)["']/i.exec(html)
    || /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:url["']/i.exec(html);
  if (ogUrlMatch?.[1] && new RegExp(`^https?://(?:www\\.)?instagram\\.com/${escaped}/?(?:[?#]|$)`, 'i').test(decodeHtmlEntitiesBasic(ogUrlMatch[1]).trim())) {
    return { validFormat: true, exists: true, username: clean, fullName: '', verifiedVia: 'ig_html' };
  }
  return null;
}

async function verifyInstagramHandle(rawHandle) {
  const clean = normalizeCleanIgHandle(rawHandle);
  if (!isValidIgHandleFormat(clean)) {
    return {
      validFormat: false,
      exists: false,
      username: clean,
      error: 'El usuario de Instagram solo puede tener letras, números, puntos y guiones bajos (sin espacios, emails ni teléfono).'
    };
  }
  const cacheKey = clean.toLowerCase();
  const cached = igHandleVerifyCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.result, cached: true };
  }
  let result = null;
  try {
    const resp = await fetch(`https://www.instagram.com/${encodeURIComponent(clean)}/`, {
      headers: { Accept: 'text/html' },
      signal: AbortSignal.timeout(5000)
    });
    if (resp.ok) {
      const html = await resp.text().catch(() => '');
      result = parseIgProfileFromHtml(html, clean);
    }
  } catch {}

  if (!result) {
    try {
      const resp = await fetch(`https://www.instagram.com/api/v1/users/web_profile_info/?username=${encodeURIComponent(clean)}`, {
        headers: {
          'x-ig-app-id': '936619743392459',
          Accept: 'application/json'
        },
        signal: AbortSignal.timeout(6000)
      });
      const ct = String(resp.headers.get('content-type') || '');
      if (ct.includes('json')) {
        const data = await resp.json().catch(() => null);
        const u = data?.data?.user;
        if (u && u.username) {
          result = {
            validFormat: true,
            exists: true,
            username: u.username,
            fullName: u.full_name || '',
            profilePicUrl: u.profile_pic_url || '',
            isPrivate: Boolean(u.is_private),
            verifiedVia: 'ig_web'
          };
        } else if (data?.data && data.data.user === null) {
          result = { validFormat: true, exists: false, username: clean, verifiedVia: 'ig_web' };
        }
      }
    } catch {}
  }

  if (!result) {
    result = {
      validFormat: true,
      exists: null,
      username: clean,
      warning: 'No pudimos verificarlo automáticamente en este momento; revisá letra por letra que sea exacto.'
    };
  }
  igHandleVerifyCache.set(cacheKey, { expiresAt: Date.now() + IG_HANDLE_CACHE_TTL_MS, result });
  return result;
}

app.get('/api/agency/instagram/verify-handle', async (req, res) => {
  try {
    const token = getClientTokenFromReq(req);
    const isAdmin = isValidAdminToken(token);
    if (!isAdmin) {
      const db = await readDB();
      const client = (db.clients || []).find(c => c.token === token);
      if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    }
    const result = await verifyInstagramHandle(req.query?.handle || '');
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/agency/client/instagram/credential', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.token === getClientTokenFromReq(req));
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
  const data = String(req.body?.enc?.data || '');
  const keyId = String(req.body?.enc?.keyId || '');
  if (!/^[A-Za-z0-9+/=]{200,1200}$/.test(data)) return res.status(400).json({ success: false, error: 'Dato cifrado inválido.' });
  if (keyId !== db.settings?.igCredKey?.keyId) return res.status(409).json({ success: false, error: 'La llave de seguridad cambió. Recargá la página y volvé a intentar.' });
  const rawUser = normalizeCleanIgHandle(req.body?.username || '');
  if (rawUser && isValidIgHandleFormat(rawUser)) {
    const prevHandle = normalizeCleanIgHandle(client.igHandle || '');
    if (prevHandle.toLowerCase() !== rawUser.toLowerCase()) {
      client.igHandle = rawUser;
      client.sessionFile = `instagram_auth_${rawUser}.json`;
      client.socialAccounts = {
        ...(client.socialAccounts || {}),
        instagram: { ...(client.socialAccounts?.instagram || {}), handle: rawUser }
      };
      const testerHandle = normalizeCleanIgHandle(client.metaTester?.handle || '').toLowerCase();
      if (client.metaTester && (!testerHandle || testerHandle !== rawUser.toLowerCase())) {
        delete client.metaTester;
      }
      const metaUser = normalizeCleanIgHandle(client.metaInstagram?.username || client.metaInstagramUsername || '').toLowerCase();
      if ((client.metaInstagram || client.metaInstagramConnected) && metaUser && metaUser !== rawUser.toLowerCase()) {
        delete client.metaInstagram;
        delete client.metaInstagramUsername;
        delete client.metaInstagramId;
        delete client.metaInstagramExpiresAt;
        client.metaInstagramConnected = false;
        client.metaInstagramDisconnectedAt = new Date().toISOString();
      }
      client.socialAccountsUpdatedAt = new Date().toISOString();
    }
    if (req.body?.verified === true) {
      client.igHandleVerified = true;
      client.igHandleVerifiedAt = new Date().toISOString();
    }
  }
  client.igCredential = { data, keyId, savedAt: new Date().toISOString() };
  await saveDB(db);
  res.json({ success: true, savedAt: client.igCredential.savedAt, igHandle: client.igHandle || '' });
});

app.post('/api/agency/client/instagram/preferences', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.token === getClientTokenFromReq(req));
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
  client.crossPost = {
    facebook: req.body?.facebook === true,
    threads: req.body?.threads === true,
    answeredAt: new Date().toISOString()
  };
  await saveDB(db);
  res.json({ success: true, crossPost: client.crossPost });
});

// El admin también puede cambiar si se comparte en Facebook / Threads
app.put('/api/agency/admin/clients/:id/cross-post', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  client.crossPost = { facebook: req.body?.facebook === true, threads: req.body?.threads === true, answeredAt: new Date().toISOString() };
  await saveDB(db);
  res.json({ success: true, crossPost: client.crossPost });
});

app.put('/api/agency/admin/ig-cred/public-key', async (req, res) => {
  const spki = String(req.body?.spki || '');
  const keyId = String(req.body?.keyId || '');
  if (!/^[A-Za-z0-9+/=]{300,800}$/.test(spki) || !/^[a-f0-9]{12}$/.test(keyId)) return res.status(400).json({ success: false, error: 'Llave inválida' });
  const db = await readDB();
  db.settings = db.settings || {};
  db.settings.igCredKey = { spki, keyId, updatedAt: new Date().toISOString() };
  await saveDB(db);
  res.json({ success: true, keyId });
});

app.get('/api/agency/admin/ig-cred/public-key', async (req, res) => {
  const db = await readDB();
  res.json({ success: true, keyId: db.settings?.igCredKey?.keyId || '' });
});

// Solo el texto cifrado: la PC de la agencia es la única que lo puede abrir
app.get('/api/agency/admin/clients/:id/ig-credential', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  res.json({ success: true, enc: client.igCredential || null, crossPost: client.crossPost || null });
});

function buildDriveAuthorizationUrl(req, db, clientToken, kind = 'client', loginHint = '', openerOrigin = '') {
  const params = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID(db),
    redirect_uri: GOOGLE_DRIVE_REDIRECT_URI(req),
    response_type: 'code',
    access_type: 'offline',
    prompt: 'consent',
    scope: GOOGLE_DRIVE_SCOPE,
    state: createDriveOAuthState(clientToken, kind, openerOrigin)
  });
  if (loginHint) params.set('login_hint', loginHint);
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

async function getDriveConnectionClient(req) {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const client = db.clients.find(c => c.token === token);
  return { token, db, client };
}

app.get('/api/agency/client/drive/connect', async (req, res) => {
  const { token, db, client } = await getDriveConnectionClient(req);
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
  if (!GOOGLE_DRIVE_CLIENT_SECRET()) return res.status(503).json({ success: false, error: 'La conexión segura de Google Drive todavía no está configurada.' });
  res.redirect(buildDriveAuthorizationUrl(req, db, token));
});

app.post('/api/agency/client/drive/connect', async (req, res) => {
  const { token, db, client } = await getDriveConnectionClient(req);
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
  if (!GOOGLE_DRIVE_CLIENT_SECRET()) return res.status(503).json({ success: false, error: 'La conexión segura de Google Drive todavía no está configurada.' });
  res.json({ success: true, url: buildDriveAuthorizationUrl(req, db, token) });
});

app.get('/api/agency/client/drive/callback', async (req, res) => {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  const fallback = `${forwardedProto}://${req.get('host')}/client`;
  const popupResult = (status, message = '', msgType = 'karen-drive-oauth', extra = {}, openerOrigin = '') => {
    const origin = safeDriveOpenerOrigin(openerOrigin) || new URL(fallback).origin;
    const payload = JSON.stringify({ type: msgType, status, message, ...extra }).replace(/</g, '\\u003c');
    res.status(status === 'error' ? 400 : 200).send(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Google Drive</title></head><body style="font-family:Arial,sans-serif;background:#0b1220;color:#f8fafc;display:grid;place-items:center;min-height:100vh;text-align:center;padding:24px"><main><h2>${status === 'connected' ? '✅ Google Drive conectado' : 'No se pudo conectar Google Drive'}</h2><p>${String(message || '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]))}</p><p>Podés cerrar esta ventana.</p></main><script>const result=${payload};if(window.opener){window.opener.postMessage(result,${JSON.stringify(origin)});window.close();}</script></body></html>`);
  };
  let isAgencyAdmin = false;
  let stateOpenerOrigin = '';
  try {
    const stateData = readDriveOAuthState(req.query.state);
    isAgencyAdmin = stateData.kind === 'agency_admin';
    stateOpenerOrigin = stateData.openerOrigin || '';
    const db = await readDB();
    if (isAgencyAdmin) {
      const tokenData = await exchangeDriveCode(String(req.query.code || ''), GOOGLE_DRIVE_REDIRECT_URI(req));
      db.settings = db.settings || {};
      const prev = db.settings.agencyDrive || {};
      const encryptedRefresh = tokenData.refresh_token ? encryptDriveSecret(tokenData.refresh_token) : prev.refreshToken;
      if (!encryptedRefresh) throw new Error('Google no devolvió la autorización permanente de Drive. Revocá el acceso anterior de Karen Studio en tu cuenta Google y volvé a conectarlo.');
      const account = await fetchGoogleAccountInfo(tokenData.access_token);
      db.settings.agencyDrive = {
        ...prev,
        refreshToken: encryptedRefresh,
        email: account.email || prev.email || '',
        displayName: account.displayName || prev.displayName || '',
        retentionDays: clampRetentionDays(prev.retentionDays ?? DEFAULT_RETENTION_DAYS),
        autoCleanupEnabled: prev.autoCleanupEnabled !== false,
        connectedAt: new Date().toISOString()
      };
      const org = await ensureAgencyDriveStructure(tokenData.access_token, db);
      await saveDB(db);
      return popupResult(
        'connected',
        `Carpeta «Karen Studio Agencia» lista con ${org.clientsOrganized} cliente${org.clientsOrganized === 1 ? '' : 's'} organizados.`,
        'karen-agency-drive-oauth',
        { email: db.settings.agencyDrive.email },
        stateOpenerOrigin
      );
    }
    const { clientToken } = stateData;
    const client = db.clients.find(c => c.token === clientToken);
    if (!client) throw new Error('Cliente no encontrado.');
    const tokenData = await exchangeDriveCode(String(req.query.code || ''), GOOGLE_DRIVE_REDIRECT_URI(req));
    const folder = await createDriveFolderForClient(tokenData.access_token, client);
    if (tokenData.refresh_token) client.driveRefreshToken = encryptDriveSecret(tokenData.refresh_token);
    if (!client.driveRefreshToken) throw new Error('Google no devolvió la autorización permanente de Drive. Revocá el acceso anterior de Karen Studio en tu cuenta Google y volvé a conectarlo.');
    client.driveConnectedAt = new Date().toISOString();
    await saveDB(db);
    popupResult('connected', 'La conexión quedó guardada para todos tus dispositivos.', 'karen-drive-oauth', {}, stateOpenerOrigin);
  } catch (error) {
    popupResult('error', error?.message || 'No se pudo conectar Google Drive.', isAgencyAdmin ? 'karen-agency-drive-oauth' : 'karen-drive-oauth', {}, stateOpenerOrigin);
  }
});

app.post('/api/agency/client/drive-upload-session', async (req, res) => {
  try {
    const token = getClientTokenFromReq(req);
    const db = await readDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const refreshToken = decryptDriveSecret(client.driveRefreshToken);
    if (!refreshToken) return res.status(409).json({ success: false, code: 'DRIVE_REAUTH_REQUIRED', error: 'Conectá Google Drive una vez para habilitar subidas desde cualquier dispositivo.' });
    const fileSize = Number(req.body?.size || 0);
    if (!fileSize || fileSize > 500 * 1024 * 1024) return res.status(400).json({ success: false, error: 'El video debe pesar entre 1 byte y 500 MB.' });
    const accessToken = await driveAccessTokenFromRefresh(refreshToken);
    const folder = await createDriveFolderForClient(accessToken, client);
    if (client.driveFolderId !== folder.id || !client.driveConnectedAt) {
      client.driveFolderId = folder.id;
      client.driveFolderName = folder.name;
      client.driveConnectedAt = client.driveConnectedAt || new Date().toISOString();
      await saveDB(db);
    }
    const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,size,webViewLink', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': String(req.body?.mimeType || 'video/mp4'),
        'X-Upload-Content-Length': String(fileSize)
      },
      body: JSON.stringify({ name: String(req.body?.name || 'video.mp4').slice(0, 180), parents: [folder.id] })
    });
    const data = await response.json().catch(() => ({}));
    const sessionUrl = response.headers.get('location');
    if (!response.ok || !sessionUrl) return res.status(502).json({ success: false, error: data.error?.message || 'Drive no pudo preparar la subida.' });
    res.json({ success: true, sessionUrl, folderId: folder.id });
  } catch (error) {
    res.status(502).json({ success: false, error: error?.message || 'No se pudo preparar la subida a Drive.' });
  }
});

// Permite que el panel admin suba videos grandes (hasta 500 MB) al Google Drive del cliente o al Drive central de la agencia (5 TB).
app.post('/api/agency/admin/clients/:id/drive-upload-session', async (req, res) => {
  try {
    const db = await readDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
    const fileSize = Number(req.body?.size || 0);
    if (!fileSize || fileSize > 500 * 1024 * 1024) {
      return res.status(400).json({ success: false, error: 'El video debe pesar entre 1 byte y 500 MB.' });
    }
    const clientRefresh = decryptDriveSecret(client.driveRefreshToken);
    if (!clientRefresh) {
      const agencyAccess = await getAgencyDriveAccessToken(db);
      if (agencyAccess) {
        const folders = await ensureAgencyDriveClientFolders(agencyAccess, db, client);
        const folderKey = resolveTargetFolderKey(req.body?.folder || req.body?.category || 'material');
        const targetFolderId = folders[`${folderKey}Id`] || folders.materialId;
        await saveDB(db);
        const out = await createResumableDriveUploadSession(agencyAccess, {
          folderId: targetFolderId,
          name: req.body?.name || 'video.mp4',
          mimeType: req.body?.mimeType || 'video/mp4',
          fileSize
        });
        return res.json({ success: true, sessionUrl: out.sessionUrl, folderId: out.folderId, source: 'agency_drive', folderKey });
      }
      return res.status(409).json({
        success: false,
        code: 'DRIVE_REAUTH_REQUIRED',
        error: 'Conectá el Google Drive de la agencia (en la sección Agencia) o el Drive de este cliente para subir videos de hasta 500 MB.'
      });
    }
    const accessToken = await driveAccessTokenFromRefresh(clientRefresh);
    const folder = await createDriveFolderForClient(accessToken, client);
    if (client.driveFolderId !== folder.id || !client.driveConnectedAt) {
      client.driveFolderId = folder.id;
      client.driveFolderName = folder.name;
      client.driveConnectedAt = client.driveConnectedAt || new Date().toISOString();
      await saveDB(db);
    }
    const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,size,webViewLink', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': String(req.body?.mimeType || 'video/mp4'),
        'X-Upload-Content-Length': String(fileSize)
      },
      body: JSON.stringify({ name: String(req.body?.name || 'video.mp4').slice(0, 180), parents: [folder.id] })
    });
    const data = await response.json().catch(() => ({}));
    const sessionUrl = response.headers.get('location');
    if (!response.ok || !sessionUrl) {
      return res.status(502).json({ success: false, error: data.error?.message || 'Google Drive no pudo preparar la subida.' });
    }
    res.json({ success: true, sessionUrl, folderId: folder.id });
  } catch (error) {
    res.status(502).json({ success: false, error: error?.message || 'No se pudo preparar la subida a Google Drive.' });
  }
});

// Preferencia del cliente para mejorar sus fotos antes de subirlas (auto / preguntar / no tocar + filtro)
app.put('/api/agency/client/photo-settings', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const client = db.clients.find(c => c.token === token);
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
  const b = req.body || {};
  client.photoSettings = {
    mode: ['auto', 'ask', 'off'].includes(b.mode) ? b.mode : 'ask',
    enhance: b.enhance !== false,
    filter: String(b.filter || 'none').slice(0, 20),
    updatedAt: new Date().toISOString()
  };
  await saveDB(db);
  res.json({ success: true, photoSettings: client.photoSettings });
});

// Selector de los 3 modos de producción por el propio cliente
app.put('/api/agency/client/content-production-mode', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const client = (db.clients || []).find(c => c.token === token);
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
  const mode = String(req.body?.mode || '').trim();
  if (!CONTENT_PRODUCTION_MODES[mode]) {
    return res.status(400).json({ success: false, error: 'Modo inválido. Elegí client_as_is, client_to_factory o factory_full.' });
  }
  client.autoContentConfig = applyProductionMode(client.autoContentConfig, mode);
  await saveDB(db);
  return res.json({
    success: true,
    productionMode: client.autoContentConfig.productionMode,
    autoContentConfig: client.autoContentConfig
  });
});

// Interruptores por cliente en producción (Vercel): 3 modos + flags de fábrica orgánica
app.put('/api/agency/admin/clients/:id/auto-content-config', async (req, res) => {
  const db = await readDB();
  const client = (db.clients || []).find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
  const prev = client.autoContentConfig && typeof client.autoContentConfig === 'object' ? client.autoContentConfig : {};
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const base = body.productionMode && CONTENT_PRODUCTION_MODES[String(body.productionMode).trim()]
    ? applyProductionMode(prev, String(body.productionMode).trim())
    : { ...prev };
  const next = {
    ...base,
    useClientReelsFolder: body.useClientReelsFolder !== undefined ? Boolean(body.useClientReelsFolder) : (base.useClientReelsFolder !== false),
    autoCarouselsFromFeed: body.autoCarouselsFromFeed !== undefined ? Boolean(body.autoCarouselsFromFeed) : Boolean(base.autoCarouselsFromFeed),
    autoDailyStories: body.autoDailyStories !== undefined ? Boolean(body.autoDailyStories) : Boolean(base.autoDailyStories),
    autoAvatarDaily: body.autoAvatarDaily !== undefined ? Boolean(body.autoAvatarDaily) : Boolean(base.autoAvatarDaily),
    autoChatgptCarousels: body.autoChatgptCarousels !== undefined ? Boolean(body.autoChatgptCarousels) : Boolean(base.autoChatgptCarousels),
    autoFactoryReels: body.autoFactoryReels !== undefined ? Boolean(body.autoFactoryReels) : Boolean(base.autoFactoryReels),
    autoCloudflareImages: body.autoCloudflareImages !== undefined ? Boolean(body.autoCloudflareImages) : Boolean(base.autoCloudflareImages),
    autoCartoonFlow: body.autoCartoonFlow !== undefined ? Boolean(body.autoCartoonFlow) : Boolean(base.autoCartoonFlow),
    updatedAt: new Date().toISOString()
  };
  next.productionMode = normalizeProductionMode(body.productionMode, next);
  client.autoContentConfig = next;
  await saveDB(db);
  return res.json({ success: true, productionMode: next.productionMode, autoContentConfig: client.autoContentConfig });
});

app.get('/api/agency/bible', (req, res) => {
  res.json({
    success: true,
    version: BIBLE_VERSION,
    contentTypes: CONTENT_TYPES_KS,
    narrativeSteps: NARRATIVE_STEPS_KS,
    adaptationQuestions: NICHE_ADAPTATION_QUESTIONS,
    preproductionFields: PREPRODUCTION_SHEET_FIELDS,
    checklist10: QUALITY_SELF_CHECK_10
  });
});

app.get('/api/agency/client/dossier', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const client = db.clients.find(c => c.token === token);
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
  const dossier = normalizeNicheDossier(client.nicheDossier || {}, { niche: client.niche || '' });
  const balance = computeContentTypeBalance(client.posts || [], dossier.contentMixTargets, { niche: client.niche || '' });
  res.json({ success: true, dossier, balance });
});

app.put('/api/agency/client/dossier', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const client = db.clients.find(c => c.token === token);
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
  client.nicheDossier = mergeClientSelfProfileIntoDossier(client.nicheDossier || {}, req.body || {}, client.niche || '');
  // (addNotification no existe en este archivo: el PUT respondía 500 y el dossier no se guardaba)
  db.notifications = db.notifications || [];
  db.notifications.unshift({
    id: `noti_${Date.now().toString(36)}`,
    clientId: client.id,
    clientName: client.businessName,
    type: 'dossier_updated',
    title: 'Datos del negocio actualizados',
    message: `🧠 ${client.businessName} (@${client.igHandle}) cargó datos reales de su negocio para mejorar el contenido.`,
    createdAt: new Date().toISOString(),
    read: false
  });
  await saveDB(db);
  const balance = computeContentTypeBalance(client.posts || [], client.nicheDossier.contentMixTargets, { niche: client.niche || '' });
  res.json({ success: true, dossier: client.nicheDossier, balance });
});

app.get('/api/agency/admin/clients/:id/dossier', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const dossier = normalizeNicheDossier(client.nicheDossier || {}, { niche: client.niche || '' });
  const balance = computeContentTypeBalance(client.posts || [], dossier.contentMixTargets, { niche: client.niche || '' });
  const needsResearch = !client.nicheDossier?.researchedAt && !client.nicheDossier?.clientCompletedAt;
  res.json({ success: true, dossier, balance, needsResearch });
});

app.put('/api/agency/admin/clients/:id/dossier', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  client.nicheDossier = normalizeNicheDossier(req.body || {}, { niche: client.niche || '', preserveExisting: client.nicheDossier });
  await saveDB(db);
  const balance = computeContentTypeBalance(client.posts || [], client.nicheDossier.contentMixTargets, { niche: client.niche || '' });
  res.json({ success: true, dossier: client.nicheDossier, balance });
});

app.post('/api/agency/admin/clients/:id/dossier/research', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

  const recentDms = (client.inbox || client.dmLogs || []).slice(-8).map(m => m.text || m.message || '').filter(Boolean);
  const recentComments = (client.commentsLog || []).slice(-8).map(m => m.text || m.comment || '').filter(Boolean);
  const prompt = buildDossierResearchPrompt(client, { recentComments, recentDms });

  let dossier;
  let provider = 'Plantilla local Studio KS';
  let model = 'offline';
  let fallbackUsed = true;

  try {
    const aiRes = await callStudioAiJson({
      prompt,
      expectArray: false,
      temperature: 0.5,
      maxOutputTokens: 3500,
      geminiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || ''
    });
    provider = aiRes.provider;
    model = aiRes.model;
    fallbackUsed = aiRes.fallbackUsed;
    const existingClientFacts = (client.nicheDossier?.verifiedFacts || []).filter(f => f.startsWith('[Cliente ·'));
    const aiFacts = Array.isArray(aiRes.data?.verifiedFacts) ? aiRes.data.verifiedFacts : [];
    dossier = normalizeNicheDossier({
      ...aiRes.data,
      verifiedFacts: [...existingClientFacts, ...aiFacts],
      recurringSeries: Array.isArray(client.nicheDossier?.recurringSeries) && client.nicheDossier.recurringSeries.length
        ? client.nicheDossier.recurringSeries
        : (aiRes.data?.recurringSeries || []),
      researchedAt: new Date().toISOString(),
      researchProvider: `${provider} (${model})`
    }, { niche: client.niche || '', preserveExisting: client.nicheDossier });
  } catch {
    dossier = fallbackResearchDossier(client);
  }

  client.nicheDossier = dossier;
  await saveDB(db);
  const balance = computeContentTypeBalance(client.posts || [], dossier.contentMixTargets, { niche: client.niche || '' });
  res.json({ success: true, dossier, balance, provider, model, fallbackUsed });
});

app.post('/api/agency/client/upload', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const client = db.clients.find(c => c.token === token);
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

  const { filename, base64Data, url, type, notes, processingMode, targetFormat, groupId, groupName, isUrgent, requestedPublishDate, driveFileId, driveFolderId, autoCreateReel, purpose, contentPurpose } = req.body || {};
  // Solo URLs https sin comillas ni espacios (evita inyectar atributos HTML y pedidos a la red interna)
  const rawUrl = String(url || '').trim();
  if (rawUrl && (!/^https:\/\/[^\s"'<>`]+$/i.test(rawUrl) || /^https:\/\/(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[)/i.test(rawUrl))) {
    return res.status(400).json({ success: false, error: 'El link del archivo no es válido (tiene que ser https).' });
  }
  let finalUrl = rawUrl;
  // Subida directa desde el navegador: el archivo ya está en Cloudinary (o en el Drive del cliente)
  let provider = /^https:\/\/res\.cloudinary\.com\//.test(finalUrl) ? 'cloudinary'
    : /^https:\/\/((drive|docs)\.google\.com|drive\.usercontent\.google\.com|lh3\.googleusercontent\.com\/d)\//.test(finalUrl) ? 'google-drive' : 'external';
  let storedDriveFileId = driveFileId || (provider === 'google-drive' ? (finalUrl.match(/\/d\/([\w-]+)/)?.[1] || finalUrl.match(/[?&]id=([\w-]+)/)?.[1] || '') : '');
  if (base64Data) {
    const cloud = await uploadBase64ToCloudinary(base64Data, filename || 'asset.jpg');
    if (!cloud?.url) return res.status(502).json({ success: false, error: cloud?.error || 'No se pudo subir el archivo.' });
    finalUrl = cloud.url;
    provider = cloud.provider || 'cloudinary';
    if (cloud.driveFileId) storedDriveFileId = cloud.driveFileId;
  }
  if (!finalUrl) return res.status(400).json({ success: false, error: 'Archivo requerido.' });

  const mode = processingMode === 'as_is' ? 'as_is' : 'edit';
  const validFormat = ['feed', 'story', 'reel', 'logo_business'].includes(targetFormat) ? targetFormat : 'feed';
  const cleanReqDate = requestedPublishDate ? String(requestedPublishDate).slice(0, 40) : null;
  const uploadItem = {
    id: generateId('up'),
    filename: filename || 'material_cliente.jpg',
    url: finalUrl,
    provider,
    ...(storedDriveFileId ? { driveFileId: String(storedDriveFileId).slice(0, 120) } : {}),
    ...(driveFolderId ? { driveFolderId: String(driveFolderId).slice(0, 120) } : {}),
    type: type || (/\.(mp4|mov|webm)$/i.test(filename || '') ? 'video' : 'image'),
    targetFormat: validFormat,
    ...(purpose === 'ads' && client.adReels?.enabled === true ? { purpose: 'ads' } : {}),
    // Para qué es el video (Panel Cliente → «¿Para qué es este video?»): decide si el reel lleva datos del negocio
    ...(purpose !== 'ads' ? { contentPurpose: normalizeContentPurpose(contentPurpose) } : {}),
    processingMode: mode,
    groupId: groupId ? String(groupId).slice(0, 64) : null,
    groupName: groupName ? String(groupName).slice(0, 80) : null,
    isUrgent: Boolean(isUrgent),
    requestedPublishDate: cleanReqDate,
    notes: String(notes || '').slice(0, 500),
    ...((type === 'video' || /\.(mp4|mov|webm|m4v|avi|mkv)$/i.test(filename || '')) ? { autoCreateReel: autoCreateReel !== false } : {}),
    status: 'pending',
    uploadedAt: new Date().toISOString()
  };

  client.uploads.unshift(uploadItem);

  let autoDraftPost = null;
  if (validFormat !== 'logo_business' && uploadItem.purpose !== 'ads' && (uploadItem.type !== 'video' || autoCreateReel !== false)) {
    const postsPerDay = Math.max(1, Number(client.plan?.postsPerDay || 1));
    const objPosts = (client.objectives || []).find(o => o.unit === 'posts')?.target;
    const postsPerMonth = Math.max(1, Number(client.plan?.postsPerMonth || objPosts || 12));
    const spacingDays = Math.max(1, Math.floor(30 / postsPerMonth));
    const nowMs = Date.now();
    const existingDates = new Map();
    let monthlyCount = 0;
    for (const p of client.posts || []) {
      const dt = p.scheduledAt || p.publishedAt;
      if (!dt) continue;
      const t = new Date(dt).getTime();
      if (Number.isFinite(t) && Math.abs(t - nowMs) <= 31 * 86400_000) monthlyCount++;
      const dk = new Date(dt).toISOString().slice(0, 10);
      existingDates.set(dk, (existingDates.get(dk) || 0) + 1);
    }
    let smartSlot = cleanReqDate;
    if (!isUrgent || !cleanReqDate) {
      const kindForSlot = validFormat === 'story' ? 'story' : (validFormat === 'reel' ? 'reel' : 'feed');
      const planned = regimeNextSlots(client, kindForSlot, 1)[0];
      if (planned) {
        smartSlot = planned;
      } else {
        const startOff = monthlyCount >= postsPerMonth ? 31 : 1;
        for (let d = startOff; d <= startOff + 60; d += (d === startOff ? 1 : spacingDays)) {
          const cand = new Date(nowMs + d * 86400_000);
          const dk = cand.toISOString().slice(0, 10);
          if ((existingDates.get(dk) || 0) < postsPerDay) {
            cand.setHours(18, 30, 0, 0);
            smartSlot = cand.toISOString();
            break;
          }
        }
        if (!smartSlot) smartSlot = new Date(nowMs + 86400_000).toISOString();
      }
    }

    if (groupId) {
      const existingGroupPost = (client.posts || []).find(p => p.groupId === groupId && p.status === 'pending_approval');
      if (existingGroupPost) {
        existingGroupPost.mediaUrls = Array.isArray(existingGroupPost.mediaUrls) ? existingGroupPost.mediaUrls : [existingGroupPost.mediaUrl].filter(Boolean);
        existingGroupPost.mediaUrls.push(finalUrl);
        autoDraftPost = existingGroupPost;
      }
    }
    if (!autoDraftPost) {
      let generatedCaption = '';
      const geminiKey = process.env.GEMINI_API_KEY || '';
      if (geminiKey) {
        try {
          const isPersonalUpload = client.accountType === 'personal' || (client.accountType !== 'business' && ['marca personal', 'cuenta personal', 'personal'].includes(String(client.category || '').trim().toLowerCase()));
          const uploadAiBrief = client.aiContentBrief ? ` Instrucciones permanentes: ${client.aiContentBrief}.` : '';
          const parts = [{
            text: isPersonalUpload
              ? `Sos redactor de captions para la CUENTA PERSONAL "${client.businessName}" (cuenta personal / NO comercial, tono: ${client.brandTone || 'natural, cercano y auténtico en primera persona'})${client.niche ? `. Temas habituales declarados: ${client.niche}` : ''}. Mirá la imagen adjunta y redactá una descripción única para Instagram (${validFormat}). ${notes ? `Indicaciones: ${notes}.` : ''}${uploadAiBrief}
Reglas:
- Escribí en primera persona conectando EXCLUSIVAMENTE con lo que se ve en la imagen y las indicaciones.
- NO hables de estética, clínica, tratamientos ni vendas servicios salvo que la foto o las indicaciones lo pidan explícitamente.
- NO pongas CTA comercial a DM ni frases de "asesoramos".
- Podés cerrar con una pregunta natural y 3 a 5 hashtags relevantes.
- NO menciones nombres de archivos ni pongas título.`
              : `Sos el Director Creativo de "${client.businessName}" (categoría: ${client.category || client.niche || 'servicios'}, rubro: ${client.niche || 'servicios'}, tono: ${client.brandTone || 'cercano y profesional'}). Mirá la imagen adjunta y redactá una descripción única y atractiva para Instagram (${validFormat}). ${notes ? `Indicaciones del cliente: ${notes}.` : ''}${uploadAiBrief}
Reglas:
- Conectá directamente con lo que se ve en la imagen.
- Cerrá con una pregunta para hacer participar a la gente en los comentarios.
- Incluí 4 a 6 hashtags relevantes al final.
- NO menciones nombres de archivos ni pongas título.`
          }];
          if (finalUrl && /^https:\/\//i.test(finalUrl)) {
            const imgResp = await fetch(finalUrl, { redirect: 'error', signal: AbortSignal.timeout(15_000) }).catch(() => null);
            if (imgResp?.ok) {
              const ct = imgResp.headers.get('content-type') || 'image/jpeg';
              if (ct.startsWith('image/')) {
                const b64 = Buffer.from(await imgResp.arrayBuffer()).toString('base64');
                parts.push({ inline_data: { mime_type: ct.split(';')[0], data: b64 } });
              }
            }
          }
          const gResp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ contents: [{ parts }], generationConfig: { temperature: 0.78, maxOutputTokens: 500 } })
          });
          const gData = await gResp.json();
          generatedCaption = (gData?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
        } catch {}
      }
      autoDraftPost = {
        id: generateId('post'),
        type: validFormat,
        title: '',
        caption: generatedCaption || (notes ? `${notes}\n\n¿Qué opinás? Contanos en los comentarios 👇\n\n#${String(client.niche || 'emprendimiento').replace(/[^a-zA-Z0-9]/g, '').toLowerCase()} #novedades` : `¿Qué te parece esta propuesta? Contanos en los comentarios 👇\n\n#${String(client.businessName || 'marca').replace(/[^a-zA-Z0-9]/g, '').toLowerCase()} #comunidad`),
        cta: '',
        mediaUrl: finalUrl,
        mediaUrls: [finalUrl],
        sourceUploadId: uploadItem.id,
        groupId: uploadItem.groupId,
        groupName: uploadItem.groupName,
        isUrgent: Boolean(isUrgent),
        requestedPublishDate: cleanReqDate,
        scheduledAt: smartSlot,
        autoPublish: true,
        status: approvalStatus(client),
        createdByAgent: generatedCaption ? 'Gemini 2.5 Flash + Aurora OS' : 'Aurora OS + Karen AI',
        likes: 0,
        comments: 0
      };
      client.posts = Array.isArray(client.posts) ? client.posts : [];
      client.posts.unshift(autoDraftPost);
    }
  }

  db.notifications.unshift({
    id: generateId('notif'),
    clientId: client.id,
    clientName: client.businessName,
    type: 'new_upload',
    message: `${client.businessName} (@${client.igHandle}) subió "${uploadItem.filename}" (${mode === 'edit' ? 'Para Editar' : 'Listo p/ Aprobar'}${isUrgent ? ' ⚡ URGENTE' : ''}) en Cloudinary.`,
    read: false,
    createdAt: new Date().toISOString()
  });

  await saveDB(db);
  res.json({ success: true, upload: uploadItem, autoDraftPost });
});

app.post('/api/agency/client/uploads/group', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const client = db.clients.find(c => c.token === token);
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

  const { uploadIds, groupName, isUrgent, requestedPublishDate, notes } = req.body || {};
  const ids = Array.isArray(uploadIds) ? uploadIds.filter(Boolean) : [];
  if (ids.length > 20) return res.status(400).json({ success: false, error: 'Instagram permite como máximo 20 fotos por carrusel.' });
  if (ids.length < 2) return res.status(400).json({ success: false, error: 'Seleccioná al menos 2 imágenes para agrupar.' });

  const matched = (client.uploads || []).filter(u => ids.includes(u.id));
  if (matched.length < 2) return res.status(404).json({ success: false, error: 'Archivos no encontrados.' });

  const gid = generateId('grp');
  const cleanName = String(groupName || `Carrusel ${matched.length} fotos`).slice(0, 80);
  const cleanDate = requestedPublishDate ? String(requestedPublishDate).slice(0, 40) : null;
  for (const u of matched) {
    u.groupId = gid;
    u.groupName = cleanName;
    if (isUrgent !== undefined) u.isUrgent = Boolean(isUrgent);
    if (cleanDate) u.requestedPublishDate = cleanDate;
  }

  const post = {
    id: generateId('post'),
    type: 'feed',
    title: cleanName,
    caption: notes || `${cleanName}\n\n✨ ${client.businessName}`,
    cta: 'Deslizá para ver más y escribinos por DM.',
    mediaUrl: matched[0].url,
    mediaUrls: matched.map(u => u.url),
    groupId: gid,
    groupName: cleanName,
    isUrgent: Boolean(isUrgent),
    requestedPublishDate: cleanDate,
    scheduledAt: cleanDate || new Date(Date.now() + 2 * 3600_000).toISOString(),
    autoPublish: true,
    status: approvalStatus(client),
    createdByAgent: 'Aurora OS + Karen AI',
    likes: 0,
    comments: 0
  };
  client.posts = Array.isArray(client.posts) ? client.posts : [];
  client.posts.unshift(post);
  await saveDB(db);
  res.json({ success: true, groupId: gid, post, client: sanitizeClientForPublic(client) });
});

app.get('/api/agency/extras', (req, res) => {
  res.json({ success: true, extras: EXTRAS_CATALOG });
});

app.post('/api/agency/client/extras', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const client = db.clients.find(c => c.token === token);
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
  const item = EXTRAS_CATALOG.find(e => e.id === req.body?.extraId);
  if (!item) return res.status(404).json({ success: false, error: 'Extra no encontrado' });

  if (!Array.isArray(client.extras)) client.extras = [];
  const added = { id: generateId('ext'), extraId: item.id, title: item.title, priceUSD: item.priceUSD, addedAt: new Date().toISOString() };
  client.extras.unshift(added);
  client.plan.monthlyPriceUSD = (Number(client.plan.monthlyPriceUSD) || 0) + item.priceUSD;
  db.notifications.unshift({
    id: generateId('notif'),
    clientId: client.id,
    clientName: client.businessName,
    type: 'extra_purchased',
    message: `💎 ${client.businessName} (@${client.igHandle}) sumó el extra "${item.title}" (+US$ ${item.priceUSD}/mes).`,
    read: false,
    createdAt: new Date().toISOString()
  });
  await saveDB(db);
  res.json({ success: true, extra: added, client: sanitizeClient(client) });
});

const VERCEL_AVATAR_HOOKS = {
  trading: ['¿Sabías que el 90% pierde por esto?', 'Dejá de operar así hoy mismo', 'El error silencioso que vacía tu cuenta', 'Nadie te explica esto sobre el mercado', 'Mirá esto antes de abrir otra operación', '3 segundos para cambiar tu forma de operar'],
  estetica: ['¿Sabías esto sobre tu piel?', 'El secreto que no te cuentan en estética', 'Dejá de cometer este error con tu rostro', 'Mirá el cambio real en solo minutos', 'Esto arruina tu rutina sin que lo notes', 'El tratamiento que todas están pidiendo'],
  marketing: ['¿Sabías por qué tus reels no venden?', 'El error número 1 en tu Instagram hoy', 'Dejá de publicar sin estrategia', 'Así captás clientes todos los días', 'Nadie mira tus historias por esta razón', 'El gancho de 3 segundos que multiplica vistas'],
  gastronomia: ['¿Sabías este secreto de nuestra cocina?', 'No vas a creer cómo queda esto', 'El plato más pedido de la semana', 'Si probás esto, no volvés atrás', 'Mirá lo que acaba de salir del horno', 'El detalle que cambia todo el sabor'],
  fitness: ['¿Sabías que estás entrenando mal esto?', 'Dejá de perder tiempo en el gimnasio', 'El cambio empieza con estos 3 segundos', 'El error que frena tus resultados', 'Probá esto en tu próxima rutina', 'Nadie te dice la verdad sobre bajar grasa'],
  inmobiliaria: ['¿Sabías esto antes de comprar tu propiedad?', 'El error que te cuesta miles al invertir', 'Mirá esta oportunidad antes que se venda', 'Lo que nadie revisa antes de firmar', 'Así elegís la mejor zona para invertir', '3 claves para no perder plata en ladrillos'],
  ecommerce: ['¿Sabías que podés recibirlo hoy mismo?', 'Mirá por qué todos lo están comprando', 'Llegó lo más pedido del mes', 'Últimas unidades disponibles hoy', 'No compres sin ver esto primero', 'El producto que te soluciona el día'],
  salud: ['¿Sabías qué pasa en tu cuerpo cuando hacés esto?', 'Prestá atención a esta señal hoy', 'El hábito simple que cambia tu bienestar', 'Dejá de creer este mito sobre tu salud', '3 segundos para cuidar tu salud hoy', 'Lo que tu cuerpo intenta decirte'],
  coaching: ['¿Sabías qué te está frenando hoy?', 'Escuchá esto si sentís que no avanzás', 'El hábito que cambió mi mentalidad', 'Dejá de postergar tu propio proyecto', 'Una pregunta que te cambia el día', 'El primer paso dura solo 3 segundos'],
  general: ['¿Sabías que...?', 'Prestá mucha atención a esto', 'Nadie te está contando esto', 'Mirá esto antes de seguir bajando', 'El error que casi todos cometen', '3 segundos que te van a servir hoy']
};

function normalizeVercelAvatarNiche(raw = '') {
  const s = String(raw || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  if (/trad|cripto|crypto|bolsa|forex|finanz|inversion/.test(s)) return 'trading';
  if (/estet|bellez|beauty|piel|facial|peluq|nail|spa|makeup/.test(s)) return 'estetica';
  if (/market|agencia|redes|social|diseñ|content|creador/.test(s)) return 'marketing';
  if (/gastro|restaur|comida|cafe|pastel|bar|cocina|food/.test(s)) return 'gastronomia';
  if (/fit|gym|entren|deport|pilates|yoga|crossfit/.test(s)) return 'fitness';
  if (/inmob|propied|casa|depto|real\s*estate|bienes/.test(s)) return 'inmobiliaria';
  if (/tienda|ecom|ropa|indum|shop|venta|catalog|retail/.test(s)) return 'ecommerce';
  if (/salud|medic|odonto|nutri|kine|psico|clinica/.test(s)) return 'salud';
  if (/coach|mentor|curso|educ|desarroll|lider/.test(s)) return 'coaching';
  return VERCEL_AVATAR_HOOKS[s] ? s : 'general';
}

app.get('/api/agency/avatar-hooks', (req, res) => {
  const niche = normalizeVercelAvatarNiche(req.query.niche || 'general');
  res.json({ success: true, niche, hooks: [...(VERCEL_AVATAR_HOOKS[niche] || VERCEL_AVATAR_HOOKS.general)], niches: Object.keys(VERCEL_AVATAR_HOOKS) });
});

app.put('/api/agency/client/avatar-config', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const client = (db.clients || []).find(c => c.token === token);
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
  const b = { ...(req.body || {}) };
  if (b.photoDataUrl && String(b.photoDataUrl).startsWith('data:image/')) {
    const up = await uploadBase64ToCloudinary(b.photoDataUrl, `avatar-${client.id}.jpg`, 'image');
    if (up?.url) b.photoUrl = up.url;
  }
  const cur = client.avatarConfig || {};
  const prevPhoto = String(cur.photoUrl || '').trim();
  const nextPhoto = b.photoUrl !== undefined ? String(b.photoUrl || '').trim() : prevPhoto;
  const photoChanged = Boolean(nextPhoto && nextPhoto !== prevPhoto);
  client.avatarConfig = {
    enabled: b.enabled !== undefined ? Boolean(b.enabled) : (photoChanged ? true : (cur.enabled !== false)),
    photoUrl: nextPhoto,
    isDefaultAvatar: b.isDefaultAvatar !== undefined ? Boolean(b.isDefaultAvatar) : (photoChanged ? false : Boolean(cur.isDefaultAvatar)),
    defaultAvatarGeneratedAt: photoChanged ? '' : (cur.defaultAvatarGeneratedAt || ''),
    defaultAvatarModel: photoChanged ? '' : (cur.defaultAvatarModel || ''),
    photoCheck: photoChanged ? null : (cur.photoCheck || null),
    profilePicCheck: cur.profilePicCheck || null,
    niche: b.niche !== undefined ? normalizeVercelAvatarNiche(b.niche) : (cur.niche || normalizeVercelAvatarNiche(client.niche || '')),
    customHooks: Array.isArray(b.customHooks) ? b.customHooks.map(h => String(h || '').trim()).filter(Boolean).slice(0, 15) : (cur.customHooks || []),
    style: b.style !== undefined ? String(b.style || '').trim().slice(0, 240) : (cur.style || ''),
    ...avatarVoicePatch(b, cur),
    ...(photoChanged && b.requested === undefined ? { requested: true } : {}),
    // Conservar los looks y el look actual para no dejar clips huérfanos ni dividir el mismo vestuario.
    looks: Array.isArray(cur.looks) ? cur.looks : [],
    // Fotos de una persona de reemplazo que se sacaron: no deben volver al mezclar las bases.
    ...(Array.isArray(cur.replacementPhotoUrls) ? { replacementPhotoUrls: cur.replacementPhotoUrls } : {}),
    currentLookId: String(cur.currentLookId || ''),
    updatedAt: new Date().toISOString()
  };
  let notice = null;
  if (photoChanged) {
    notice = notifyAdminCloud(db, {
      clientId: client.id,
      clientName: client.businessName,
      type: 'avatar_updated',
      message: prevPhoto
        ? `🧑 ${client.businessName} (@${client.igHandle}) cambió su foto de Avatar Real. Ya quedó configurada automáticamente.`
        : `🧑 ${client.businessName} (@${client.igHandle}) cargó su foto de Avatar Real. Ya quedó configurada automáticamente.`
    });
  } else if (b.notifyRequest === true && nextPhoto) {
    notice = notifyAdminCloud(db, {
      clientId: client.id,
      clientName: client.businessName,
      type: 'avatar_updated',
      message: `🧑 ${client.businessName} (@${client.igHandle}) avisó que quiere videos de Avatar Real (su foto ya está configurada automáticamente).`
    });
  }
  await saveDB(db);
  if (notice) await notice;
  res.json({ success: true, avatarConfig: client.avatarConfig, photoChanged, client: sanitizeClient(client) });
});

// Estilo de voz e idioma del Avatar (mismas claves que avatar-hooks.mjs del puente).
const AVATAR_VOICE_KEYS = new Set(['natural', 'energica', 'seria', 'calida', 'divertida', 'autoridad']);
const AVATAR_LANGUAGE_KEYS = new Set(['es-AR', 'es-neutro', 'es-ES', 'en', 'pt-BR', 'it']);
function avatarVoicePatch(b = {}, cur = {}) {
  const v = b.voiceStyle !== undefined ? b.voiceStyle : cur.voiceStyle;
  const l = b.language !== undefined ? b.language : cur.language;
  return {
    voiceStyle: AVATAR_VOICE_KEYS.has(v) ? v : 'natural',
    language: AVATAR_LANGUAGE_KEYS.has(l) ? l : 'es-AR',
    // El cliente pidió contenido con su Avatar (desde ahí ve la guía para sacar la foto).
    requested: b.requested !== undefined ? Boolean(b.requested) : Boolean(cur.requested),
    // Fijar vestimenta por cliente (apagado por defecto: mantiene la ropa de su foto).
    forceWhiteShirt: b.forceWhiteShirt !== undefined ? Boolean(b.forceWhiteShirt) : Boolean(cur.forceWhiteShirt),
    // Prenda fija («saco negro», «camisa celeste»…); vacía = remera blanca lisa (igual que avatar-scenes.mjs del puente).
    fixedOutfit: String(b.fixedOutfit !== undefined ? b.fixedOutfit : (cur.fixedOutfit || '')).replace(/[\r\n"«»<>]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80),
    // Ganchos ya usados en videos de Gemini (los anota el puente): no se pierden al guardar acá
    usedHooks: Array.isArray(cur.usedHooks) ? cur.usedHooks : []
  };
}

app.put('/api/agency/admin/clients/:id/avatar-config', async (req, res) => {
  const db = await readDB();
  const client = (db.clients || []).find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const b = { ...(req.body || {}) };
  if (b.photoDataUrl && String(b.photoDataUrl).startsWith('data:image/')) {
    const up = await uploadBase64ToCloudinary(b.photoDataUrl, `avatar-${client.id}.jpg`, 'image');
    if (up?.url) b.photoUrl = up.url;
  }
  const cur = client.avatarConfig || {};
  client.avatarConfig = {
    enabled: b.enabled !== undefined ? Boolean(b.enabled) : (cur.enabled !== false),
    photoUrl: b.photoUrl !== undefined ? String(b.photoUrl || '').trim() : (cur.photoUrl || ''),
    isDefaultAvatar: b.isDefaultAvatar !== undefined ? Boolean(b.isDefaultAvatar) : Boolean(cur.isDefaultAvatar),
    defaultAvatarGeneratedAt: cur.defaultAvatarGeneratedAt || '',
    defaultAvatarModel: cur.defaultAvatarModel || '',
    photoCheck: cur.photoCheck || null,
    profilePicCheck: cur.profilePicCheck || null,
    niche: b.niche !== undefined ? normalizeVercelAvatarNiche(b.niche) : (cur.niche || normalizeVercelAvatarNiche(client.niche || '')),
    customHooks: Array.isArray(b.customHooks) ? b.customHooks.map(h => String(h || '').trim()).filter(Boolean).slice(0, 15) : (cur.customHooks || []),
    style: b.style !== undefined ? String(b.style || '').trim().slice(0, 240) : (cur.style || ''),
    ...avatarVoicePatch(b, cur),
    ...(Array.isArray(b.usedHooks) ? { usedHooks: b.usedHooks.map(h => String(h || '').replace(/×/g, '').trim()).filter(Boolean).slice(-300) } : {}),
    // Conservar los looks y el look actual para no dejar clips huérfanos ni dividir el mismo vestuario.
    looks: Array.isArray(cur.looks) ? cur.looks : [],
    // Fotos de una persona de reemplazo que se sacaron: no deben volver al mezclar las bases.
    ...(Array.isArray(cur.replacementPhotoUrls) ? { replacementPhotoUrls: cur.replacementPhotoUrls } : {}),
    currentLookId: String(cur.currentLookId || ''),
    updatedAt: new Date().toISOString()
  };
  await saveDB(db);
  res.json({ success: true, avatarConfig: client.avatarConfig, client: sanitizeClient(client) });
});

const VERCEL_CLONE_PHRASE_GROUPS = [
  {
    key: 'arranques',
    label: 'Arranques',
    phrases: [
      'Mirá, te digo la verdad.',
      'Escuchá esto.',
      'Bueno, a ver...',
      'La verdad que...',
      '¿Sabés qué pasa?',
      '¿Viste cuando pasa esto?'
    ]
  },
  {
    key: 'transiciones',
    label: 'Transiciones',
    phrases: [
      'Y aparte...',
      'Encima...',
      'Igual, ojo con esto.',
      'El tema es que...',
      'Pasa que...',
      'O sea, para que te des una idea...',
      'Básicamente funciona así.',
      'Por eso mismo...',
      'Entonces ahí...',
      'Así que fijate.'
    ]
  },
  {
    key: 'enfasis',
    label: 'Énfasis',
    phrases: [
      'Posta que sí.',
      'En serio te digo.',
      'Esto es clave.',
      'Es un golazo.',
      'Literal, tal cual.',
      'Olvidate.',
      'Sirve un montón.',
      'Es re fácil de aplicar.'
    ]
  },
  {
    key: 'suavizadores',
    label: 'Suavizadores',
    phrases: [
      'Por ahí te conviene esto.',
      'Al principio abruma un poco, ¿viste?',
      'Medio que cuesta arrancar.',
      '¿Me explico?',
      '¿Se entiende?'
    ]
  },
  {
    key: 'cierres',
    label: 'Cierres',
    phrases: [
      'Así que nada...',
      'Probalo hoy y después me contás.',
      'Fijate qué te parece y lo vemos.',
      'Cualquier cosa me escribís.'
    ]
  }
];

app.get('/api/agency/clone-phrases', (req, res) => {
  res.json({
    success: true,
    groups: VERCEL_CLONE_PHRASE_GROUPS,
    phrases: VERCEL_CLONE_PHRASE_GROUPS.flatMap(g => g.phrases)
  });
});

const vercelClonePhraseKey = (p = '') => String(p || '')
  .replace(/×/g, '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9%]+/g, ' ').trim();

function dedupeClonePhrases(list = [], max = 80) {
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const clean = String(raw || '').replace(/×/g, '').trim();
    const k = vercelClonePhraseKey(clean);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(clean);
  }
  return out.slice(-max);
}

app.put('/api/agency/admin/clients/:id/clone-config', async (req, res) => {
  const db = await readDB();
  const client = (db.clients || []).find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const b = req.body || {};
  const cur = client.cloneConfig || {};
  const v = b.voiceStyle !== undefined ? b.voiceStyle : cur.voiceStyle;
  const l = b.language !== undefined ? b.language : cur.language;
  const jm = b.joinMode !== undefined ? b.joinMode : cur.joinMode;
  client.cloneConfig = {
    voiceStyle: AVATAR_VOICE_KEYS.has(v) ? v : 'natural',
    language: AVATAR_LANGUAGE_KEYS.has(l) ? l : 'es-AR',
    joinMode: jm === 'directo' ? 'directo' : 'dinamico',
    keepBackground: b.keepBackground !== undefined ? Boolean(b.keepBackground) : (cur.keepBackground !== false),
    toneNotes: b.toneNotes !== undefined ? String(b.toneNotes || '').trim().slice(0, 240) : (cur.toneNotes || ''),
    customPhrases: Array.isArray(b.customPhrases)
      ? dedupeClonePhrases(b.customPhrases, 80)
      : (Array.isArray(cur.customPhrases) ? cur.customPhrases : []),
    usedPhrases: Array.isArray(b.usedPhrases)
      ? dedupeClonePhrases(b.usedPhrases, 500)
      : (Array.isArray(cur.usedPhrases) ? cur.usedPhrases : []),
    updatedAt: new Date().toISOString()
  };
  await saveDB(db);
  res.json({ success: true, cloneConfig: client.cloneConfig, client: sanitizeClient(client) });
});

app.put('/api/agency/client/profile-photo', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db0 = await readDB();
  const initialClient = (db0.clients || []).find(c => c.token === token);
  if (!initialClient) return res.status(401).json({ success: false, error: 'Unauthorized' });
  const b = req.body || {};
  if (b.resetToOriginal) {
    const orig = initialClient.profilePicOriginalUrl || initialClient.instagramSnapshot?.profilePicUrl || '';
    if (!orig) return res.status(400).json({ success: false, error: 'No hay foto original guardada.' });
    initialClient.profilePicUrl = orig;
    initialClient.profileRingStyle = '';
    await saveDB(db0);
    return res.json({ success: true, profilePicUrl: initialClient.profilePicUrl, profilePicOriginalUrl: orig, client: sanitizeClient(initialClient) });
  }
  let finalUrl = '';
  if (b.photoDataUrl !== undefined) {
    const dataUrl = String(b.photoDataUrl || '');
    const m = dataUrl.match(/^data:image\/(png|jpe?g|webp);base64,/i);
    if (!m) return res.status(400).json({ success: false, error: 'Formato de imagen no válido (usá PNG, JPG o WebP).' });
    if (dataUrl.length > 12 * 1024 * 1024) return res.status(413).json({ success: false, error: 'La imagen supera el máximo permitido.' });
    const ext = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
    const up = await uploadBase64ToCloudinary(dataUrl, `profile-${initialClient.id}-${Date.now()}.${ext}`, 'image');
    if (!up?.url) return res.status(502).json({ success: false, error: up?.error || 'No se pudo subir la imagen.' });
    finalUrl = up.url;
  } else if (b.photoUrl) {
    let parsed;
    try { parsed = new URL(String(b.photoUrl).trim()); } catch { parsed = null; }
    if (!parsed || parsed.protocol !== 'https:' || !MEDIA_PROXY_HOSTS.test(parsed.hostname)) {
      return res.status(400).json({ success: false, error: 'URL de imagen inválida o dominio no permitido.' });
    }
    finalUrl = parsed.toString();
  } else {
    return res.status(400).json({ success: false, error: 'Falta la imagen de perfil.' });
  }
  // Re-leer la base tras el upload asíncrono para no pisar cambios concurrentes
  const db = await readDB();
  const client = (db.clients || []).find(c => c.token === token);
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
  if (!client.profilePicOriginalUrl && client.profilePicUrl && client.profilePicUrl !== finalUrl) {
    client.profilePicOriginalUrl = client.profilePicUrl;
  }
  client.profilePicUrl = finalUrl;
  if (b.ringStyle !== undefined) {
    const rs = String(b.ringStyle || '').trim();
    client.profileRingStyle = /^[a-z0-9_-]{1,32}$/i.test(rs) ? rs : '';
  }
  await saveDB(db);
  return res.json({
    success: true,
    profilePicUrl: client.profilePicUrl,
    profilePicOriginalUrl: client.profilePicOriginalUrl || '',
    profileRingStyle: client.profileRingStyle || '',
    client: sanitizeClient(client)
  });
});

app.get('/api/agency/client/media-proxy', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const isClient = (db.clients || []).some(c => c.token === token);
  if (!isClient && !isValidAdminToken(token)) return res.status(401).json({ success: false, error: 'Unauthorized' });
  const MAX_BYTES = 10 * 1024 * 1024;
  let targetUrl = String(req.query.url || '').trim();
  try {
    let upstream = null;
    for (let hop = 0; hop <= 3; hop++) {
      let parsed;
      try { parsed = new URL(targetUrl); } catch { return res.status(400).json({ success: false, error: 'URL inválida' }); }
      if (parsed.protocol !== 'https:' || !MEDIA_PROXY_HOSTS.test(parsed.hostname)) {
        return res.status(403).json({ success: false, error: 'Dominio no permitido' });
      }
      upstream = await fetch(parsed.toString(), {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KarenStudioProxy/1.0)' },
        redirect: 'manual',
        signal: AbortSignal.timeout(15000)
      });
      if (upstream.status >= 300 && upstream.status < 400) {
        const loc = upstream.headers.get('location');
        if (!loc || hop === 3) return res.status(502).json({ success: false, error: 'Demasiadas redirecciones' });
        targetUrl = new URL(loc, parsed).toString();
        continue;
      }
      break;
    }
    if (!upstream || !upstream.ok) return res.status(upstream?.status || 502).json({ success: false, error: `Error trayendo imagen (${upstream?.status || 0})` });
    const contentType = String(upstream.headers.get('content-type') || '');
    if (!/^image\/(png|jpe?g|webp|gif|avif|bmp)/i.test(contentType)) {
      return res.status(415).json({ success: false, error: 'Tipo de contenido no permitido' });
    }
    const contentLen = Number(upstream.headers.get('content-length') || 0);
    if (contentLen > MAX_BYTES) return res.status(413).json({ success: false, error: 'La imagen supera el máximo de 10 MB' });
    const chunks = [];
    let total = 0;
    const reader = upstream.body?.getReader?.();
    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_BYTES) {
          try { await reader.cancel(); } catch {}
          return res.status(413).json({ success: false, error: 'La imagen supera el máximo de 10 MB' });
        }
        chunks.push(Buffer.from(value));
      }
    } else {
      const b = Buffer.from(await upstream.arrayBuffer());
      if (b.length > MAX_BYTES) return res.status(413).json({ success: false, error: 'La imagen supera el máximo de 10 MB' });
      chunks.push(b);
    }
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.send(Buffer.concat(chunks));
  } catch (err) {
    return res.status(502).json({ success: false, error: err?.message || 'Error en proxy de imagen' });
  }
});

app.post('/api/agency/client/content-requests', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const client = db.clients.find(c => c.token === token);
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
  const { topic, format, description, styleReference, imageUrl } = req.body || {};
  if (!topic) return res.status(400).json({ success: false, error: 'Indicá el tema o cambio que buscás.' });
  const rawImg = String(imageUrl || '').trim();
  let safeImageUrl = '';
  if (rawImg) {
    try {
      const u = new URL(rawImg);
      if (u.protocol === 'https:' && MEDIA_PROXY_HOSTS.test(u.hostname)) safeImageUrl = u.toString().slice(0, 600);
    } catch {}
  }

  if (!Array.isArray(client.contentRequests)) client.contentRequests = [];
  const safeFormat = String(format || 'reel').trim().slice(0, 32) || 'reel';
  const item = {
    id: generateId('creq'),
    topic: String(topic).slice(0, 140),
    format: safeFormat,
    description: String(description || topic).slice(0, 800),
    styleReference: String(styleReference || '').slice(0, 200),
    ...(safeImageUrl ? { imageUrl: safeImageUrl } : {}),
    status: 'pending',
    createdAt: new Date().toISOString()
  };
  client.contentRequests.unshift(item);
  db.notifications.unshift({
    id: generateId('notif'),
    clientId: client.id,
    clientName: client.businessName,
    type: 'content_request',
    message: `✨ ${client.businessName} (@${client.igHandle}) solicitó creación de ${item.format.toUpperCase()}: "${item.topic}".`,
    read: false,
    createdAt: new Date().toISOString()
  });
  await saveDB(db);
  res.json({ success: true, request: item });
});

app.put('/api/agency/admin/clients/:id/content-requests/:reqId', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const item = (client.contentRequests || []).find(r => r.id === req.params.reqId);
  if (!item) return res.status(404).json({ success: false, error: 'Solicitud no encontrada' });
  if (req.body?.status) item.status = req.body.status;
  await saveDB(db);
  res.json({ success: true, request: item });
});

const DEFAULT_PORTAL_MUSIC = {
  youtubeUrl: 'https://www.youtube.com/watch?v=lTRiuFIWV54',
  videoId: 'lTRiuFIWV54',
  title: 'Lounge Studio Ambient',
  enabled: true,
  volume: 40
};

function extractYoutubeVideoId(url) {
  const raw = String(url || '').trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(raw)) return raw;
  const m = raw.match(/(?:youtube\.com\/(?:watch\?.*v=|embed\/|shorts\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : '';
}

// Datos públicos iguales para todos (sin token): el CDN de Vercel los guarda 1 minuto en la región
// más cercana (São Paulo) y se ahorra leer la base entera en EE. UU. en cada apertura de la app.
function cachePublico(res) {
  res.set('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=600');
}

app.get('/api/agency/music', async (req, res) => {
  cachePublico(res);
  const db = await readDB();
  res.json({ success: true, music: db.portalMusic || DEFAULT_PORTAL_MUSIC });
});

app.get('/api/agency/theme', async (req, res) => {
  cachePublico(res);
  const db = await readDB();
  res.json({
    success: true,
    fontPreset: db.settings?.fontPreset || 'classic',
    botStaggerMinutes: db.settings?.botStaggerMinutes ?? 5
  });
});

app.post('/api/agency/demo-access', async (req, res) => {
  if (!checkIpRateLimit(req, res, 'demo_access', 10)) return;
  const email = String(req.body?.email || '').trim().toLowerCase();
  const whatsapp = String(req.body?.whatsapp || '').trim();
  if (!email || !email.includes('@') || !whatsapp || whatsapp.length < 6) {
    return res.status(400).json({ success: false, error: 'Ingresá un email válido y tu número de WhatsApp.' });
  }
  const db = await readDB();
  db.demoLeads = db.demoLeads || [];
  const lead = {
    id: `lead_${Date.now().toString(36)}`,
    email,
    whatsapp,
    createdAt: new Date().toISOString()
  };
  db.demoLeads.unshift(lead);
  db.notifications = db.notifications || [];
  db.notifications.unshift({
    id: `noti_${Date.now().toString(36)}`,
    type: 'demo_lead',
    title: 'Nuevo acceso al Panel Demo',
    message: `${email} · WhatsApp: ${whatsapp}`,
    createdAt: new Date().toISOString(),
    read: false
  });
  // Solo el cliente demo: nunca caer en otro cliente (se entregaría la sesión de un cliente real)
  const demoClient = (db.clients || []).find(c => c.id === 'cli_palermo_ba' || c.token === 'tok_palermo_demo');
  await saveDB(db);
  if (!demoClient) return res.status(404).json({ success: false, error: 'Demo no disponible.' });
  res.json({ success: true, token: demoClient.token, client: sanitizeClient(demoClient) });
});

app.get('/api/agency/auth/google-config', async (req, res) => {
  let db = null;
  try {
    db = await readDB();
  } catch (err) {
    console.warn('[AUTH] readDB no disponible para google-config, usando fallback:', err?.message || err);
  }
  const clientId = GOOGLE_CLIENT_ID(db);
  if (!clientId) {
    return res.status(503).json({ success: false, error: 'Falta configurar GOOGLE_CLIENT_ID en el servidor.' });
  }
  cachePublico(res);
  res.json({ success: true, clientId });
});

app.post('/api/agency/auth/google', async (req, res) => {
  try {
    const { credential, mode = 'client' } = req.body || {};
    const db = await readDB();
    const profile = await verifyGoogleIdToken(credential, db);

    if (mode === 'admin') {
      const allowed = ADMIN_GOOGLE_EMAILS();
      const extraEmails = Array.isArray(db.settings?.adminEmails)
        ? db.settings.adminEmails.map(e => String(e || '').trim().toLowerCase())
        : [];
      extraEmails.forEach(e => { if (e) allowed.add(e); });
      if (!allowed.has(profile.email)) {
        return res.status(403).json({
          success: false,
          error: `La cuenta ${profile.email} no tiene permisos de Dirección. Ingresá con tu contraseña de admin o agregá este email en configuración.`
        });
      }
      return res.json({
        success: true,
        token: createAdminToken(),
        expiresIn: 30 * 24 * 60 * 60,
        user: { email: profile.email, name: profile.name, picture: profile.picture, role: 'admin' }
      });
    }

    db.clients = db.clients || [];
    let client = db.clients.find(c =>
      (c.googleSub && c.googleSub === profile.sub) ||
      (c.email && String(c.email).trim().toLowerCase() === profile.email)
    );
    let isNewUser = false;

    if (!client) {
      isNewUser = true;
      const baseHandle = profile.email.split('@')[0].replace(/[^a-z0-9._]/gi, '').toLowerCase() || 'marca';
      client = {
        id: `cli_g_${Date.now().toString(36)}`,
        token: `tok_${crypto.randomBytes(18).toString('hex')}`,
        googleSub: profile.sub,
        businessName: profile.name,
        contactName: profile.name,
        email: profile.email,
        whatsapp: '',
        igHandle: baseHandle,
        niche: 'Marca Digital',
        profilePicUrl: profile.picture || '',
        createdAt: new Date().toISOString(),
        authProvider: 'google',
        billing: { paymentStatus: 'pending', monthlyUSD: 0, currency: 'USD' },
        enabledPanels: { redes: true },
        metrics: { followers: 0, reach: 0, interactions: 0 },
        objectives: [],
        uploads: [],
        posts: [],
        recommendations: []
      };
      db.clients.unshift(client);
      const notice = notifyAdminCloud(db, {
        clientId: client.id,
        clientName: profile.name,
        type: 'new_client_google',
        title: `Nuevo registro con Google: ${profile.name}`,
        message: `${profile.email} ingresó por primera vez al Panel de Clientes.`
      });
      await saveDB(db);
      await notice;
    } else {
      let dirty = false;
      if (!client.googleSub && profile.sub) { client.googleSub = profile.sub; dirty = true; }
      if (!client.profilePicUrl && profile.picture) { client.profilePicUrl = profile.picture; dirty = true; }
      if (!client.token) { client.token = `tok_${crypto.randomBytes(18).toString('hex')}`; dirty = true; }
      if (dirty) await saveDB(db);
    }

    res.json({
      success: true,
      token: client.token,
      client: sanitizeClient(client),
      isNewUser,
      user: { email: profile.email, name: profile.name, picture: profile.picture }
    });
  } catch (err) {
    res.status(401).json({ success: false, error: err?.message || 'Error autenticando con Google.' });
  }
});

app.post('/api/agency/client/recommendations/:recId/ack', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const client = (db.clients || []).find(c => c.token === token);
  if (!client) return res.status(401).json({ success: false, error: 'Token requerido' });
  const rec = (client.recommendations || []).find(r => r.id === req.params.recId);
  if (!rec) return res.status(404).json({ success: false, error: 'Recomendación no encontrada' });
  rec.readAt = new Date().toISOString();
  await saveDB(db);
  res.json({ success: true, recommendation: rec });
});

app.post('/api/agency/support/tickets', async (req, res) => {
  if (!checkIpRateLimit(req, res, 'support_tickets', 8)) return;
  const { name, email, whatsapp, category, subject, message, priority } = req.body || {};
  if (!message || String(message).trim().length < 5) {
    return res.status(400).json({ success: false, error: 'Contanos brevemente tu consulta o inconveniente.' });
  }
  const db = await readDB();
  const token = getClientTokenFromReq(req);
  const client = token ? (db.clients || []).find(c => c.token === token) : null;
  db.supportTickets = db.supportTickets || [];
  const nowIso = new Date().toISOString();
  const cleanMsg = String(message).trim();
  const cleanSubject = String(subject || cleanMsg.slice(0, 70)).trim();
  const ticket = {
    id: `tkt_${Date.now().toString(36)}`,
    clientId: client ? client.id : null,
    name: String(name || client?.contactName || client?.businessName || 'Visitante').trim(),
    email: String(email || client?.email || '').trim().toLowerCase(),
    whatsapp: String(whatsapp || client?.whatsapp || '').trim(),
    category: String(category || 'other').trim(),
    subject: cleanSubject,
    priority: priority === 'vip' || client?.billing?.paymentStatus === 'paid' ? 'vip' : 'normal',
    status: 'open',
    createdAt: nowIso,
    updatedAt: nowIso,
    messages: [
      {
        id: `msg_${Date.now().toString(36)}_u`,
        sender: 'user',
        senderName: String(name || client?.contactName || client?.businessName || 'Cliente').trim(),
        text: cleanMsg,
        isAutomated: false,
        createdAt: nowIso
      },
      {
        id: `msg_${Date.now().toString(36)}_sys`,
        sender: 'system',
        senderName: '🤖 Asistente Karen Studio',
        text: '¡Recibimos tu reclamo/consulta! Nuestro equipo de soporte ya fue notificado y te responderá por este mismo chat a la brevedad.',
        isAutomated: true,
        createdAt: new Date(Date.now() + 1000).toISOString()
      }
    ]
  };
  db.supportTickets.unshift(ticket);
  db.notifications = db.notifications || [];
  db.notifications.unshift({
    id: `noti_${Date.now().toString(36)}`,
    type: 'support_ticket',
    title: `🛟 Nuevo reclamo de soporte (${ticket.category})`,
    message: `${ticket.name}: ${cleanSubject.slice(0, 80)}`,
    ticketId: ticket.id,
    createdAt: nowIso,
    read: false
  });
  await saveDB(db);
  res.json({ success: true, ticket });
});

app.get('/api/agency/client/support', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const client = (db.clients || []).find(c => c.token === token);
  if (!client) return res.status(401).json({ success: false, error: 'Token requerido' });
  const tickets = (db.supportTickets || [])
    .filter(t => t.clientId === client.id || (client.email && String(t.email || '').toLowerCase() === String(client.email).toLowerCase()))
    .sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime());
  res.json({ success: true, tickets });
});

app.get('/api/agency/support/tickets/:id', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const isAdmin = isValidAdminToken(token);
  const client = !isAdmin && token ? (db.clients || []).find(c => c.token === token) : null;
  const ticket = (db.supportTickets || []).find(t => t.id === req.params.id);
  if (!ticket) return res.status(404).json({ success: false, error: 'Ticket no encontrado' });
  if (!isAdmin && (!client || (ticket.clientId !== client.id && String(ticket.email || '').toLowerCase() !== String(client.email || '').toLowerCase()))) {
    return res.status(403).json({ success: false, error: 'Sin acceso a este ticket' });
  }
  res.json({ success: true, ticket });
});

app.post('/api/agency/support/tickets/:id/messages', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const text = String(req.body?.text || req.body?.message || '').trim();
  if (!text) return res.status(400).json({ success: false, error: 'Escribí un mensaje.' });
  const db = await readDB();
  const isAdmin = isValidAdminToken(token);
  const client = !isAdmin && token ? (db.clients || []).find(c => c.token === token) : null;
  if (!isAdmin && !client) return res.status(401).json({ success: false, error: 'Sesión requerida' });
  const ticket = (db.supportTickets || []).find(t => t.id === req.params.id);
  if (!ticket) return res.status(404).json({ success: false, error: 'Ticket no encontrado' });
  if (!isAdmin && ticket.clientId !== client.id && String(ticket.email || '').toLowerCase() !== String(client.email || '').toLowerCase()) {
    return res.status(403).json({ success: false, error: 'Sin acceso a este ticket' });
  }
  const nowIso = new Date().toISOString();
  ticket.messages = Array.isArray(ticket.messages) ? ticket.messages : [];
  ticket.messages.push({
    id: `msg_${Date.now().toString(36)}`,
    sender: isAdmin ? 'admin' : 'user',
    senderName: isAdmin ? '🛡️ Soporte Karen Studio' : (client?.contactName || client?.businessName || ticket.name || 'Cliente'),
    text,
    isAutomated: false,
    createdAt: nowIso
  });
  ticket.updatedAt = nowIso;
  if (ticket.status !== 'closed') {
    ticket.status = isAdmin ? 'pending_user' : 'pending_admin';
  }
  if (!isAdmin) {
    db.notifications = db.notifications || [];
    db.notifications.unshift({
      id: `noti_${Date.now().toString(36)}`,
      type: 'support_reply',
      title: `💬 Respuesta en reclamo: ${ticket.subject || ticket.id}`,
      message: `${ticket.name}: ${text.slice(0, 80)}`,
      ticketId: ticket.id,
      createdAt: nowIso,
      read: false
    });
  }
  await saveDB(db);
  res.json({ success: true, ticket });
});

app.post('/api/agency/admin/login', (req, res) => {
  if (!ADMIN_PASS() || !ADMIN_SECRET()) {
    return res.status(503).json({ success: false, error: 'ADMIN_PASSWORD y ADMIN_SESSION_SECRET son obligatorios.' });
  }
  const ip = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const attempt = adminLoginAttempts.get(ip);
  if (attempt && attempt.resetAt > now && attempt.count >= 8) {
    return res.status(429).json({ success: false, error: 'Demasiados intentos. Esperá unos minutos.' });
  }
  const rawSupplied = String(req.body?.password || '').trim();
  const supplied = Buffer.from(rawSupplied);
  const expected = Buffer.from(ADMIN_PASS());
  const matchEnv = supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
  if (!matchEnv) {
    const next = attempt && attempt.resetAt > now ? attempt : { count: 0, resetAt: now + 10 * 60 * 1000 };
    next.count += 1;
    adminLoginAttempts.set(ip, next);
    return res.status(401).json({ success: false, error: 'Contraseña incorrecta.' });
  }
  adminLoginAttempts.delete(ip);
  res.json({ success: true, token: createAdminToken(), expiresIn: 30 * 24 * 60 * 60 });
});

// (El control de acceso de /api/agency/admin está más arriba, antes de la primera ruta de admin.)

// Las solicitudes que necesitan Playwright se guardan en la nube y las retira
// únicamente el puente de la PC que tiene las sesiones/bots. Así el panel puede
// usarse desde cualquier computadora sin abrir localhost en todas ellas.
app.post('/api/agency/admin/automation-requests', async (req, res) => {
  if (!REMOTE_QUEUE_SECRET()) return res.status(503).json({ success: false, error: 'La cola remota no está configurada en Vercel. Definí AGENCY_REMOTE_QUEUE_SECRET (o ADMIN_SESSION_SECRET) y redeployá.' });
  const { kind, clientId, path: requestPath, body = {} } = req.body || {};
  const allowed = new Set(['stats_collect', 'instagram_scrape', 'publish_post', 'dm_round', 'send_dm', 'tiktok_publish', 'voiceover_generate', 'avatar_generate', 'clone_generate']);
  if (!allowed.has(String(kind)) || !clientId || !requestPath) {
    return res.status(400).json({ success: false, error: 'Solicitud de automatización inválida.' });
  }
  const db = await readDB();
  if (!(db.clients || []).some(c => c.id === clientId)) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
  const now = new Date().toISOString();
  db.remoteAutomationQueue = Array.isArray(db.remoteAutomationQueue) ? db.remoteAutomationQueue : [];
  const idempotencyKey = String(req.body.idempotencyKey || `${kind}:${clientId}:${requestPath}:${JSON.stringify(body)}`).slice(0, 500);
  const existing = db.remoteAutomationQueue.find(j => j.idempotencyKey === idempotencyKey && ['queued', 'running'].includes(j.status));
  if (existing) return res.json({ success: true, queued: true, jobId: existing.id, job: existing, duplicate: true });
  const job = {
    id: `remote_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
    kind: String(kind), clientId: String(clientId), path: String(requestPath), body,
    status: 'queued', idempotencyKey, createdAt: now, updatedAt: now, attempts: 0
  };
  db.remoteAutomationQueue.push(job);
  db.remoteAutomationQueue = db.remoteAutomationQueue.slice(-300);
  await saveDB(db);
  res.status(202).json({ success: true, queued: true, jobId: job.id, job, message: 'Solicitud encolada para ejecutarse en la PC de automatización.' });
});

// Relay para herramientas locales cuando la Fábrica se abre desde otra PC.
app.post('/api/voiceover/generate', async (req, res) => {
  if (!isValidAdminToken(getClientTokenFromReq(req))) return res.status(401).json({ success: false, error: 'Iniciá sesión como administrador para usar VoxStudio remoto.' });
  if (!REMOTE_QUEUE_SECRET()) return res.status(503).json({ success: false, error: 'El relay remoto no está configurado.' });
  const body = { text: String(req.body?.text || '').slice(0, 3000), voice: String(req.body?.voice || 'Kore').slice(0, 40), style: String(req.body?.style || '').slice(0, 500), provider: req.body?.provider === 'free' ? 'free' : undefined };
  if (!body.text.trim()) return res.status(400).json({ success: false, error: 'Texto requerido.' });
  const db = await readDB();
  db.remoteAutomationQueue = Array.isArray(db.remoteAutomationQueue) ? db.remoteAutomationQueue : [];
  const idempotencyKey = `voiceover:${crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex').slice(0, 32)}`;
  const now = new Date().toISOString();
  const existing = db.remoteAutomationQueue.find(j => j.idempotencyKey === idempotencyKey && ['queued', 'running'].includes(j.status));
  if (existing) return res.status(202).json({ success: true, queued: true, jobId: existing.id, message: 'Voz encolada en el puente local.' });
  const job = { id: `remote_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`, kind: 'voiceover_generate', clientId: 'system', path: '/api/voiceover/generate', body, status: 'queued', idempotencyKey, createdAt: now, updatedAt: now, attempts: 0 };
  db.remoteAutomationQueue.push(job);
  db.remoteAutomationQueue = db.remoteAutomationQueue.slice(-300);
  await saveDB(db);
  res.status(202).json({ success: true, queued: true, jobId: job.id, message: 'Voz enviada al puente local.' });
});

app.get('/api/voiceover/jobs/:id', async (req, res) => {
  if (!isValidAdminToken(getClientTokenFromReq(req))) return res.status(401).json({ success: false, error: 'Sesión de administrador requerida.' });
  const db = await readDB();
  const job = (db.remoteAutomationQueue || []).find(j => j.id === req.params.id && j.kind === 'voiceover_generate');
  if (!job) return res.status(404).json({ success: false, error: 'Trabajo de voz no encontrado.' });
  if (job.status === 'failed') return res.status(502).json({ success: false, error: job.error || 'El puente no pudo crear la voz.' });
  if (job.status !== 'completed') return res.status(202).json({ success: true, queued: true, status: job.status, jobId: job.id });
  res.json({ success: true, ...(job.result || {}) });
});

app.post('/api/agency/bridge/automation/claim', async (req, res) => {
  if (!isAuthorizedQueueWorker(req)) return res.status(401).json({ success: false, error: 'Puente no autorizado.' });
  const db = await readDB();
  db.remoteAutomationQueue = Array.isArray(db.remoteAutomationQueue) ? db.remoteAutomationQueue : [];
  const job = db.remoteAutomationQueue.find(item => item.status === 'queued');
  if (!job) return res.json({ success: true, job: null });
  job.status = 'running'; job.attempts = (Number(job.attempts) || 0) + 1; job.updatedAt = new Date().toISOString(); job.claimedAt = job.updatedAt;
  await saveDB(db);
  res.json({ success: true, job });
});

app.post('/api/agency/bridge/heartbeat', async (req, res) => {
  if (!isAuthorizedQueueWorker(req) && !isValidAdminToken(getClientTokenFromReq(req))) {
    return res.status(401).json({ success: false, error: 'Puente no autorizado.' });
  }
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const pcId = String(b.pcId || '').trim().toLowerCase() === SECOND_PC ? SECOND_PC : PRINCIPAL_PC;
  const db = await readDB();
  const fleet = normalizePcFleet(db.pcFleet);
  const prev = fleet.status[pcId] || {};
  const nowIso = new Date().toISOString();
  fleet.status[pcId] = {
    ...prev,
    lastSeenAt: nowIso,
    host: String(b.host || prev.host || '').slice(0, 60),
    lastSyncOk: typeof b.lastSyncOk === 'boolean' ? b.lastSyncOk : prev.lastSyncOk,
    lastSyncError: typeof b.lastSyncError === 'string' ? b.lastSyncError.slice(0, 200) : prev.lastSyncError,
    working: Array.isArray(b.working) ? b.working : prev.working,
    done: Array.isArray(b.done) ? b.done : prev.done
  };
  db.pcFleet = normalizePcFleet(fleet);
  const lanUrl = String(b.lanUrl || '').trim().slice(0, 120);
  if (/^https?:\/\//i.test(lanUrl)) {
    db.pcLan = { ...(db.pcLan || {}), [pcId]: { url: lanUrl, at: nowIso } };
  }
  await saveDB(db);
  const hash = computeSyncHash(db);
  res.json({ success: true, pcId, hash, pcFleetUpdatedAt: db.pcFleet.updatedAt || '' });
});

app.get('/api/agency/bridge/status', (req, res) => {
  res.json({
    success: true,
    connected: true,
    mode: 'cloud-queue',
    queueAuthConfigured: Boolean(REMOTE_QUEUE_SECRET()),
    queueAuthMode: process.env.AGENCY_REMOTE_QUEUE_SECRET ? 'AGENCY_REMOTE_QUEUE_SECRET' : (process.env.ADMIN_SESSION_SECRET ? 'ADMIN_SESSION_SECRET (fallback)' : (process.env.ADMIN_PASSWORD ? 'ADMIN_PASSWORD (fallback)' : 'missing'))
  });
});

app.post('/api/agency/bridge/automation/complete', async (req, res) => {
  if (!isAuthorizedQueueWorker(req)) return res.status(401).json({ success: false, error: 'Puente no autorizado.' });
  const db = await readDB();
  const job = (db.remoteAutomationQueue || []).find(item => item.id === req.body?.jobId);
  if (!job) return res.status(404).json({ success: false, error: 'Trabajo no encontrado.' });
  const result = req.body?.result || null;
  if (req.body?.ok !== false && result?.client) {
    const target = (db.clients || []).find(c => c.id === job.clientId);
    if (target) {
      for (const key of ['metrics', 'instagramSnapshot', 'profilePicUrl', 'igAnalytics', 'statsHistory', 'monthlyStats', 'igConnected']) {
        if (result.client[key] !== undefined) target[key] = result.client[key];
      }
      // Posts, DMs y comentarios también cambian en la nube mientras el puente trabaja (minutos): antes la copia del
      // puente pisaba la lista entera y se perdía lo creado en ese lapso. Ahora se combinan por id (para lo que
      // trae el puente gana su copia) y los posts borrados en cualquiera de los dos lados no vuelven.
      for (const key of ['posts', 'dms', 'comments']) {
        const incoming = result.client[key];
        if (!Array.isArray(incoming)) continue;
        const incomingIds = new Set(incoming.map(item => item?.id).filter(Boolean));
        const cloudOnly = (Array.isArray(target[key]) ? target[key] : []).filter(item => item?.id && !incomingIds.has(item.id));
        target[key] = [...cloudOnly, ...incoming];
      }
      applyPostTombstones(target, result.client);
    }
  }
  const storedResult = result && typeof result === 'object'
    ? (job.kind === 'voiceover_generate' ? result : { ...result, client: undefined })
    : result;
  if (storedResult && typeof storedResult === 'object' && storedResult.client === undefined) delete storedResult.client;
  job.status = req.body?.ok === false ? 'failed' : 'completed';
  job.result = job.kind === 'voiceover_generate' ? storedResult : null;
  job.error = String(req.body?.error || '').slice(0, 500);
  job.updatedAt = new Date().toISOString();
  await saveDB(db);
  res.json({ success: true, job });
});
app.use('/api/agency/sync', (req, res, next) => {
  if (!isValidAdminToken(getClientTokenFromReq(req))) return res.status(401).json({ success: false, error: 'Admin authentication required' });
  next();
});

// ── Bandeja "Hoy", seguimiento de interesados, aprobación del cliente y reporte mensual ──
app.get('/api/agency/admin/today', async (req, res) => {
  const db = await readDB();
  res.json({ success: true, ...buildTodayInbox(db) });
});
app.post('/api/agency/admin/leads/:id/contacted', async (req, res) => {
  const db = await readDB();
  const lead = recordLeadContact(db, req.params.id, { note: req.body?.note, close: Boolean(req.body?.close), converted: Boolean(req.body?.converted) });
  if (!lead) return res.status(404).json({ success: false, error: 'Interesado no encontrado.' });
  await saveDB(db);
  res.json({ success: true, lead });
});
app.get('/api/agency/admin/clients/:id/report', async (req, res) => {
  const db = await readDB();
  const client = (db.clients || []).find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  res.json({ success: true, report: buildMonthlyReport(client, { month: String(req.query.month || '') }) });
});
app.get('/api/agency/client/report', async (req, res) => {
  const db = await readDB();
  const client = (db.clients || []).find(c => c.token === getClientTokenFromReq(req));
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
  res.json({ success: true, report: buildMonthlyReport(client, { month: String(req.query.month || '') }) });
});
app.post('/api/agency/client/posts/:postId/feedback', async (req, res) => {
  const db = await readDB();
  const client = (db.clients || []).find(c => c.token === getClientTokenFromReq(req));
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
  try {
    const post = applyClientFeedback(client, req.params.postId, { action: req.body?.action, comment: req.body?.comment });
    if (req.body?.action === 'changes') {
      db.notifications = db.notifications || [];
      db.notifications.unshift({ id: `noti_${Date.now().toString(36)}`, type: 'client_changes', title: `${client.businessName || client.igHandle} pidió cambios`, message: String(post.clientComment || '').slice(0, 200), createdAt: new Date().toISOString(), read: false });
    }
    await saveDB(db);
    res.json({ success: true, post });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

app.get('/api/agency/admin/clients/:id/portal-session', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  if (!client.token) {
    client.token = `tok_${crypto.randomBytes(18).toString('hex')}`;
    await saveDB(db);
  }
  res.json({ success: true, token: client.token, client: sanitizeClient(client), preview: true });
});

app.get('/api/agency/admin/support/unread-count', async (req, res) => {
  const db = await readDB();
  const openCount = (db.supportTickets || []).filter(t => t.status === 'open' || t.status === 'pending_admin').length;
  res.json({ success: true, count: openCount });
});

app.get('/api/agency/admin/overview', async (req, res) => {
  const db = await readDB();
  let totalCollectedUSD = 0;
  let pendingCollectionUSD = 0;
  const recentPayments = [];
  const upcomingDueDates = [];
  const pendingPayments = [];
  const completedSales = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  db.notifications = Array.isArray(db.notifications) ? db.notifications : [];
  let notifChanged = false;
  for (const c of db.clients || []) {
    const amt = Number(c.billing?.amountDueUSD ?? c.plan?.monthlyPriceUSD ?? 0);
    if (c.billing?.paymentStatus === 'paid') totalCollectedUSD += amt;
    else pendingCollectionUSD += amt;
    if (c.billing?.dueDate) {
      upcomingDueDates.push({ clientId: c.id, businessName: c.businessName, dueDate: c.billing.dueDate, amountUSD: amt, paymentStatus: c.billing.paymentStatus || 'pending' });
      if (c.billing?.paymentStatus !== 'paid') {
        const due = new Date(`${c.billing.dueDate}T00:00:00`);
        if (!Number.isNaN(due.getTime())) {
          const diffDays = Math.round((due.getTime() - today.getTime()) / 86400000);
          if (diffDays <= 5 && diffDays >= 0) {
            const dedupeKey = `billing_soon_${c.id}_${c.billing.dueDate}`;
            if (!db.notifications.some(n => n.dedupeKey === dedupeKey)) {
              db.notifications.unshift({ id: generateId('notif'), clientId: c.id, clientName: c.businessName, type: 'billing_due_soon', dedupeKey, dueDate: c.billing.dueDate, amountUSD: amt, message: diffDays === 0 ? `⏰ Vence HOY la mensualidad de ${c.businessName} (US$ ${amt}). Avisar para abonar.` : `💳 Faltan ${diffDays} día(s) para el vencimiento de ${c.businessName} (${c.billing.dueDate} · US$ ${amt}).`, read: false, createdAt: new Date().toISOString() });
              notifChanged = true;
            }
          } else if (diffDays < 0) {
            const dedupeKey = `billing_overdue_${c.id}_${c.billing.dueDate}`;
            if (!db.notifications.some(n => n.dedupeKey === dedupeKey)) {
              db.notifications.unshift({ id: generateId('notif'), clientId: c.id, clientName: c.businessName, type: 'billing_overdue', dedupeKey, dueDate: c.billing.dueDate, amountUSD: amt, message: `🔴 Cuenta VENCIDA hace ${Math.abs(diffDays)} día(s): ${c.businessName} (${c.billing.dueDate} · US$ ${amt}).`, read: false, createdAt: new Date().toISOString() });
              notifChanged = true;
            }
          }
        }
      }
    }
    for (const p of c.billing?.payments || []) {
      const entry = {
        sourceType: 'client_payment',
        clientId: c.id,
        businessName: c.businessName,
        igHandle: c.igHandle || '',
        email: c.email || '',
        paymentId: p.id,
        ...p
      };
      recentPayments.push(entry);
      if (p.status === 'pending_verification') pendingPayments.push(entry);
      else if (p.status === 'approved' || p.status === 'paid') completedSales.push(entry);
    }
  }
  for (const q of db.quotes || []) {
    if (q.serviceId) {
      const qEntry = {
        sourceType: 'quote_order',
        orderId: q.id,
        clientId: q.clientId || null,
        businessName: q.businessName,
        email: q.email,
        igHandle: q.igHandle || '',
        serviceId: q.serviceId,
        serviceTitle: q.serviceTitle || q.serviceId,
        amountUSD: Number(q.priceUSD || 0),
        method: q.paymentMethod || 'transfer',
        reference: q.reference || '',
        receiptImage: q.receiptImage || '',
        notes: q.notes || '',
        status: q.status || 'pending_payment',
        createdAt: q.createdAt
      };
      if (q.status === 'paid' || q.status === 'approved') {
        if (q.billingType === 'one_time') totalCollectedUSD += Number(q.priceUSD || 0);
        completedSales.push(qEntry);
      } else if (q.status === 'pending_verification' || q.status === 'pending_payment') {
        if (q.billingType === 'one_time') pendingCollectionUSD += Number(q.priceUSD || 0);
        pendingPayments.push(qEntry);
      }
    }
  }
  pendingPayments.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  completedSales.sort((a, b) => String(b.approvedAt || b.createdAt || '').localeCompare(String(a.approvedAt || a.createdAt || '')));

  if (notifChanged) await saveDB(db);
  res.json({
    success: true,
    clients: db.clients.map(client => {
      const safe = sanitizeClient(client);
      delete safe.token;
      delete safe.accessNotes;
      return safe;
    }),
    notifications: db.notifications,
    unreadCount: db.notifications.filter(n => !n.read).length,
    settings: db.settings || { botStaggerMinutes: 5, fontPreset: 'classic' },
    pricingConfig: getEffectivePricingConfig(db),
    servicesCatalog: getEffectiveServicesCatalog(db),
    walletSummary: {
      totalCollectedUSD,
      pendingCollectionUSD,
      overdueCount: computeAgencyControl(db, { includeReceipts: false }).totals.overdueCount,
      totalMRR: (db.clients || []).reduce((s, c) => s + Number(c.billing?.amountDueUSD ?? c.plan?.monthlyPriceUSD ?? 0), 0),
      recentPayments: recentPayments.slice(0, 8),
      upcomingDueDates: upcomingDueDates.slice(0, 8),
      pendingPayments,
      completedSales: completedSales.slice(0, 50)
    },
    adminNotes: db.adminNotes || '',
    portalMusic: db.portalMusic || DEFAULT_PORTAL_MUSIC,
    supportTickets: db.supportTickets || [],
    demoLeads: db.demoLeads || [],
    bots: {}
  });
});

app.get('/api/agency/admin/support', async (req, res) => {
  const db = await readDB();
  res.json({ success: true, tickets: db.supportTickets || [] });
});

app.put('/api/agency/admin/support/:id', async (req, res) => {
  const db = await readDB();
  const t = (db.supportTickets || []).find(x => x.id === req.params.id);
  if (!t) return res.status(404).json({ success: false, error: 'Ticket no encontrado' });
  if (req.body?.status) t.status = String(req.body.status);
  if (req.body?.reply && String(req.body.reply).trim()) {
    t.messages = t.messages || [];
    t.messages.push({ sender: 'admin', text: String(req.body.reply).trim(), createdAt: new Date().toISOString() });
  }
  await saveDB(db);
  res.json({ success: true, ticket: t });
});

app.put('/api/agency/admin/music', async (req, res) => {
  const db = await readDB();
  const { youtubeUrl, title, enabled, volume } = req.body || {};
  const current = db.portalMusic || { ...DEFAULT_PORTAL_MUSIC };
  const vid = youtubeUrl !== undefined ? extractYoutubeVideoId(youtubeUrl) : current.videoId;
  if (youtubeUrl && !vid) return res.status(400).json({ success: false, error: 'Link de YouTube inválido.' });
  db.portalMusic = {
    youtubeUrl: youtubeUrl !== undefined ? String(youtubeUrl).trim() : current.youtubeUrl,
    videoId: vid || current.videoId,
    title: title !== undefined ? String(title).trim().slice(0, 80) : current.title,
    enabled: enabled !== undefined ? Boolean(enabled) : current.enabled,
    volume: volume !== undefined ? Math.max(5, Math.min(100, Number(volume) || 35)) : current.volume
  };
  await saveDB(db);
  res.json({ success: true, music: db.portalMusic });
});

app.put('/api/agency/admin/notes', async (req, res) => {
  const db = await readDB();
  db.adminNotes = String(req.body?.notes || '').slice(0, 5000);
  await saveDB(db);
  res.json({ success: true, adminNotes: db.adminNotes });
});

app.post('/api/agency/client/objectives', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const client = db.clients.find(c => c.token === token);
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
  const { title, target, unit } = req.body || {};
  if (!title) return res.status(400).json({ success: false, error: 'Describí tu objetivo.' });
  client.objectives = client.objectives || [];
  const obj = { id: generateId('obj'), title: String(title).trim().slice(0, 120), target: Math.max(1, Number(target) || 100), current: 0, unit: String(unit || '%').slice(0, 20), status: 'on_track', createdBy: 'client', createdAt: new Date().toISOString() };
  client.objectives.push(obj);
  await saveDB(db);
  res.json({ success: true, objective: obj });
});

app.post('/api/agency/client/extra-checkout', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const client = db.clients.find(c => c.token === token);
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
  const catalog = getEffectiveServicesCatalog(db);
  const { serviceId, paymentMethod, reference, receiptImage, receiptFilename, network, notes } = req.body || {};
  const srv = catalog.find(s => s.id === serviceId);
  if (!srv) return res.status(400).json({ success: false, error: 'Servicio no encontrado.' });
  const cleanRef = String(reference || '').trim();
  const cleanImg = typeof receiptImage === 'string' && receiptImage.startsWith('data:') ? receiptImage.slice(0, 2_500_000) : '';
  if (!cleanRef && !cleanImg) return res.status(400).json({ success: false, error: 'Subí o pegá la captura del comprobante, o ingresá el N° de referencia/TxHash.' });
  const now = new Date().toISOString();
  const item = {
    id: generateId('srvreq'),
    serviceId: srv.id,
    title: srv.title,
    priceUSD: srv.priceUSD,
    billingType: srv.billingType || 'one_time',
    paymentMethod: String(paymentMethod || 'transfer').toLowerCase(),
    network: network || 'ERC20',
    reference: cleanRef || 'Comprobante adjunto',
    // La imagen queda solo en billing.payments (es lo que lee el panel): guardarla dos veces duplicaba hasta 2,5 MB.
    hasReceipt: Boolean(cleanImg),
    receiptFilename: String(receiptFilename || '').slice(0, 120),
    notes: String(notes || '').slice(0, 300),
    status: 'pending_verification',
    requestedAt: now
  };
  client.extras = client.extras || [];
  client.extras.unshift(item);
  client.billing = client.billing || {};
  client.billing.payments = client.billing.payments || [];
  client.billing.payments.unshift({
    id: generateId('pay'),
    type: 'service',
    extraId: item.id,
    serviceId: srv.id,
    serviceTitle: srv.title,
    method: item.paymentMethod,
    network: item.network,
    amountUSD: srv.priceUSD,
    reference: item.reference,
    receiptImage: cleanImg,
    receiptFilename: item.receiptFilename,
    notes: item.notes || `Servicio: ${srv.title}`,
    status: 'pending_verification',
    createdAt: now
  });
  const notice = notifyAdminCloud(db, {
    clientId: client.id,
    clientName: client.businessName,
    type: 'extra_checkout',
    message: `💳 ¡PAGO POR CONFIRMAR! ${client.businessName} envió comprobante por ${srv.title} (US$ ${srv.priceUSD}). Autorizalo en Agencia → Panel de control.`,
    createdAt: now
  });
  await saveDB(db);
  await notice;
  res.json({ success: true, item, confirmationMessage: `⏳ ¡Comprobante recibido para "${srv.title}"! Tu pago está en revisión y apenas el administrador lo confirme se habilitará el panel correspondiente.` });
});

app.put('/api/agency/client/posts/:postId', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const client = db.clients.find(c => c.token === token);
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

  const post = (client.posts || []).find(p => p.id === req.params.postId);
  if (!post) return res.status(404).json({ success: false, error: 'Publicación no encontrada.' });
  if (post.status === 'published') {
    return res.status(400).json({ success: false, error: 'Las publicaciones ya publicadas no pueden cambiar de día.' });
  }

  const { scheduledAt } = req.body || {};
  if (!scheduledAt) return res.status(400).json({ success: false, error: 'Fecha requerida.' });
  const parsed = new Date(scheduledAt);
  if (Number.isNaN(parsed.getTime())) {
    return res.status(400).json({ success: false, error: 'Formato de fecha inválido.' });
  }

  const nowIso = new Date().toISOString();
  const prevIso = post.scheduledAt || post.publishedAt || nowIso;
  const prevDate = post.scheduledAt ? new Date(post.scheduledAt).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'sin fecha';
  const nextDateLabel = parsed.toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

  if (!post.originalScheduledAt && post.scheduledAt) {
    post.originalScheduledAt = post.scheduledAt;
  }
  post.rescheduleHistory = Array.isArray(post.rescheduleHistory) ? post.rescheduleHistory : [];
  post.rescheduleHistory.unshift({ from: prevIso, to: parsed.toISOString(), changedAt: nowIso, changedBy: 'client' });
  post.rescheduleHistory = post.rescheduleHistory.slice(0, 20);
  post.scheduledAt = parsed.toISOString();
  post.rescheduledByClient = true;
  post.rescheduledByClientAt = nowIso;
  post.rescheduledCount = (Number(post.rescheduledCount) || 0) + 1;

  client.calendarAuditLog = Array.isArray(client.calendarAuditLog) ? client.calendarAuditLog : [];
  client.calendarAuditLog.unshift({
    id: generateId('calaud'),
    postId: post.id,
    postTitle: (post.title || post.caption || post.type || 'Publicación').slice(0, 60),
    postType: post.type || 'feed',
    fromDate: prevIso,
    toDate: parsed.toISOString(),
    originalDate: post.originalScheduledAt || prevIso,
    changedAt: nowIso,
    seenByAdmin: false
  });
  client.calendarAuditLog = client.calendarAuditLog.slice(0, 100);

  db.notifications = Array.isArray(db.notifications) ? db.notifications : [];
  db.notifications.unshift({
    id: generateId('ntf'),
    clientId: client.id,
    clientName: client.businessName,
    type: 'post_rescheduled',
    message: `⚠️ ${client.businessName} cambió la fecha de "${(post.title || post.caption || post.type || 'Publicación').slice(0, 42)}" del ${prevDate} al ${nextDateLabel}.`,
    read: false,
    createdAt: nowIso
  });

  await saveDB(db);
  res.json({ success: true, post, client: sanitizeClient(client) });
});

app.post('/api/agency/admin/clients/:id/calendar-audit/resolve', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

  const { postId, auditId, action = 'ack' } = req.body || {};
  const post = postId ? (client.posts || []).find(p => p.id === postId) : null;
  if (action === 'restore' && post && post.originalScheduledAt) {
    post.scheduledAt = post.originalScheduledAt;
    post.rescheduledByClient = false;
    post.restoredByAdminAt = new Date().toISOString();
  } else if (action === 'ack' && post) {
    post.rescheduledByClient = false;
    post.rescheduleApprovedAt = new Date().toISOString();
  }
  client.calendarAuditLog = (client.calendarAuditLog || []).map(a => {
    if ((auditId && a.id === auditId) || (postId && a.postId === postId)) {
      return { ...a, seenByAdmin: true, resolution: action, resolvedAt: new Date().toISOString() };
    }
    return a;
  });
  await saveDB(db);
  res.json({ success: true, client: sanitizeClient(client) });
});

async function callGeminiAI({ promptText, imageUrl = '', jsonMode = false }) {
  // 1) Gemini (gratis con clave) probando varios modelos · 2) IA gratuita sin clave (Pollinations) · 3) null → plantilla
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || '';
  let image = null;
  if (imageUrl && /^https?:\/\//i.test(imageUrl)) {
    try {
      // Videos de Cloudinary: se usa su cuadro de portada (.jpg) para que la IA "vea" el tema
      let url = imageUrl;
      if (/res\.cloudinary\.com\/.+\/video\/upload\//.test(url)) url = url.replace(/\.(mp4|mov|webm|m4v)(\?.*)?$/i, '.jpg');
      if (!/\.(mp4|mov|webm|m4v)(\?|$)/i.test(url)) {
        const imgRes = await fetch(url);
        const mime = (imgRes.headers.get('content-type') || 'image/jpeg').split(';')[0];
        if (imgRes.ok && /^image\//.test(mime)) {
          const b64 = Buffer.from(await imgRes.arrayBuffer()).toString('base64');
          if (b64.length < 6_000_000) image = { mime_type: mime, data: b64 };
        }
      }
    } catch {}
  }
  if (apiKey) {
    const parts = [{ text: promptText }];
    if (image) parts.push({ inline_data: image });
    for (const model of ['gemini-2.5-flash', 'gemini-flash-lite-latest', 'gemini-3.1-flash-lite']) {
      try {
        const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: { temperature: 0.8, maxOutputTokens: 900, ...(jsonMode ? { responseMimeType: 'application/json' } : {}) }
          })
        });
        if (!resp.ok) continue;
        const data = await resp.json();
        const txt = data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
        if (txt.trim()) return txt;
      } catch {}
    }
  }
  try {
    const resp = await fetch('https://text.pollinations.ai/openai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'openai',
        messages: [{ role: 'user', content: promptText + (jsonMode ? '\nRespondé SOLO con el JSON, sin texto extra.' : '') }],
        ...(jsonMode ? { response_format: { type: 'json_object' } } : {})
      }),
      signal: AbortSignal.timeout(25_000)
    });
    if (resp.ok) {
      const data = await resp.json();
      let txt = String(data?.choices?.[0]?.message?.content || '').trim();
      if (jsonMode) { const m = txt.match(/\{[\s\S]*\}/); txt = m ? m[0] : ''; }
      if (txt) return txt;
    }
  } catch {}
  return null;
}

app.post('/api/agency/admin/clients/:id/aurora-generate', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

  const isPersonal = client.accountType === 'personal' || (client.accountType !== 'business' && ['marca personal', 'cuenta personal', 'personal'].includes(String(client.category || '').trim().toLowerCase()));
  const { topic, format = 'feed', brief = '', imageUrl = '' } = req.body || {};
  const targetTopic = String(topic || client.niche || client.businessName).replace(/^(REEL|FEED|STORY):\s*/i, '').trim();
  const biz = client.businessName || (isPersonal ? 'esta cuenta personal' : 'nuestra marca');
  const category = client.category || (isPersonal ? 'Marca personal' : (client.niche || 'servicios'));
  const niche = String(client.niche || '').trim() || (isPersonal ? '' : 'servicios');
  const tone = client.brandTone || (isPersonal ? 'natural, cercano y auténtico en primera persona' : 'cercano, elegante y persuasivo');
  const lang = client.language === 'pt' ? 'portugués' : client.language === 'en' ? 'inglés' : 'español rioplatense/neutro';
  const aiBrief = client.aiContentBrief ? ` Instrucciones permanentes de la cuenta: ${client.aiContentBrief}.` : '';

  const aiRaw = await callGeminiAI({
    promptText: isPersonal
      ? `Sos redactor de captions para la CUENTA PERSONAL "${biz}" (tipo: cuenta personal / NO comercial, categoría: ${category}, tono: ${tone}, idioma: ${lang}, formato: ${format})${niche ? `. Temas habituales declarados: ${niche}` : ''}. Tema: "${targetTopic}". ${brief ? `Brief: ${brief}.` : ''}${aiBrief} Respondé SOLO JSON válido: {"title":"título corto natural","hook":"primera frase","caption":"descripción personal en primera persona lista para Instagram, acorde exclusivamente a lo que se ve en la imagen y el tema, sin vender servicios ni hablar de estética/clínica salvo que el tema lo pida, con pregunta opcional y 3-5 hashtags relevantes","ctaDm":""}. No inventes precios, promociones ni datos que no estén en el brief.`
      : `Sos el Director Creativo de Marketing de Karen Studio. Generá una pieza para "${biz}" (categoría: ${category}, rubro específico: ${niche}, tono: ${tone}, idioma: ${lang}, formato: ${format}). Tema: "${targetTopic}". ${brief ? `Brief: ${brief}.` : ''}${aiBrief} Respondé SOLO JSON válido: {"title":"título corto atractivo","hook":"primera frase gancho","caption":"descripción lista para publicar en Instagram, relacionada con lo que se ve en la imagen y con el tema, con primera línea gancho, 2-4 párrafos cortos con espaciado limpio, emojis con moderación, CTA al final hacia DM y 4-6 hashtags relevantes del rubro y la ciudad","ctaDm":"frase CTA directa a DM"}. No inventes precios, promociones ni datos que no estén en el brief.`,
    imageUrl,
    jsonMode: true
  });

  if (aiRaw) {
    try {
      const parsed = JSON.parse(aiRaw);
      if (parsed?.caption) {
        return res.json({
          success: true,
          auroraEngine: 'IA de Karen Studio',
          title: String(parsed.title || targetTopic).replace(/^(REEL|FEED|STORY|HISTORIA):\s*/i, '').slice(0, 80),
          hook: parsed.hook || '',
          ctaDm: parsed.ctaDm || '',
          caption: parsed.caption
        });
      }
    } catch {}
  }

  res.status(503).json({ success: false, error: 'La IA de contenidos no respondió. Configurá GEMINI_API_KEY o reintentá en unos segundos.' });
});

app.post('/api/agency/admin/clients/:id/analyze-image', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const { uploadId, imageUrl = '', format = 'feed', notes = '' } = req.body || {};
  const upload = uploadId ? (client.uploads || []).find(u => u.id === uploadId) : null;
  const targetUrl = upload?.url || imageUrl;
  const finalNotes = notes || upload?.notes || '';
  const isPersonal = client.accountType === 'personal' || (client.accountType !== 'business' && ['marca personal', 'cuenta personal', 'personal'].includes(String(client.category || '').trim().toLowerCase()));
  const biz = client.businessName || (isPersonal ? 'esta cuenta personal' : 'nuestra marca');
  const category = client.category || (isPersonal ? 'Marca personal' : (client.niche || 'marca'));
  const niche = String(client.niche || '').trim() || (isPersonal ? '' : 'marca');
  const tone = client.brandTone || (isPersonal ? 'natural, cercano y auténtico en primera persona' : 'elegante y cercano');
  const lang = client.language === 'pt' ? 'portugués' : client.language === 'en' ? 'inglés' : 'español';
  const aiBrief = client.aiContentBrief ? ` Instrucciones permanentes de la cuenta: ${client.aiContentBrief}.` : '';

  const aiRaw = await callGeminiAI({
    promptText: isPersonal
      ? `Sos redactor de captions para la CUENTA PERSONAL "${biz}" (cuenta personal / NO comercial, categoría: ${category}, tono: ${tone}, idioma: ${lang}, formato: ${format})${niche ? `. Temas habituales: ${niche}` : ''}. ${finalNotes ? `Indicaciones: ${finalNotes}.` : ''}${aiBrief} NO hables de estética, clínica, tratamientos ni vendas servicios salvo que la imagen o las indicaciones lo pidan. No pongas prefijos como "FEED:" o "REEL:" en el título. Respondé SOLO JSON válido: {"visualSummary":"qué muestra la imagen en 1 frase","title":"título corto natural","caption":"descripción personal breve en primera persona acorde a la imagen","ctaDm":""}`
      : `Sos el Director Creativo de Karen Studio. Analizá la imagen adjunta para "${biz}" (categoría: ${category}, rubro: ${niche}, tono: ${tone}, idioma: ${lang}, formato: ${format}). ${finalNotes ? `Indicaciones: ${finalNotes}.` : ''}${aiBrief} No pongas prefijos como "FEED:" o "REEL:" en el título. Respondé SOLO JSON válido: {"visualSummary":"qué muestra la imagen en 1 frase","title":"título corto atractivo del post","caption":"copy persuasivo en 3 párrafos breves acorde a la imagen + CTA directo a DM","ctaDm":"CTA a DM"}`,
    imageUrl: targetUrl,
    jsonMode: true
  });

  if (aiRaw) {
    try {
      const parsed = JSON.parse(aiRaw);
      if (parsed?.caption) {
        if (parsed.title) parsed.title = String(parsed.title).replace(/^(REEL|FEED|STORY|HISTORIA):\s*/i, '').slice(0, 80);
        return res.json({ success: true, analysis: { ...parsed, engine: 'Gemini 2.0 Vision AI' } });
      }
    } catch {}
  }

  res.json({
    success: true,
    analysis: isPersonal
      ? {
          visualSummary: finalNotes ? `Momento personal: ${finalNotes}` : `Imagen personal de ${biz}`,
          title: finalNotes ? finalNotes.slice(0, 65) : `Un momento con ${biz}`,
          caption: finalNotes ? `${finalNotes} ✨` : `Compartiendo un nuevo momento ✨`,
          ctaDm: '',
          engine: 'Karen Studio CMO Fallback'
        }
      : {
          visualSummary: finalNotes ? `Pieza visual: ${finalNotes}` : `Imagen de ${biz} (${niche})`,
          title: finalNotes ? finalNotes.slice(0, 65) : `Claves y resultados en ${niche}`,
          caption: `Cada detalle habla por ${biz} ✨\n\n${finalNotes ? finalNotes + '\n\n' : ''}Constancia y dirección estratégica para destacar en ${niche}.\n\n💬 Escribinos por DM y te asesoramos personalmente.`,
          ctaDm: '💬 Escribinos por DM y te asesoramos personalmente.',
          engine: 'Karen Studio CMO Fallback'
        }
  });
});

app.post('/api/agency/admin/clients/:id/marketing-agent', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const { prompt = '', format = 'feed' } = req.body || {};
  const isPersonal = client.accountType === 'personal' || (client.accountType !== 'business' && ['marca personal', 'cuenta personal', 'personal'].includes(String(client.category || '').trim().toLowerCase()));
  const biz = client.businessName || (isPersonal ? 'esta cuenta personal' : 'la marca');
  const category = client.category || (isPersonal ? 'Marca personal' : (client.niche || 'marca'));
  const niche = String(client.niche || '').trim() || (isPersonal ? 'cuenta personal' : 'marca');
  const tone = client.brandTone || (isPersonal ? 'natural, cercano y auténtico' : 'cercano y profesional');
  const aiBrief = client.aiContentBrief ? ` Instrucciones permanentes de la cuenta: ${client.aiContentBrief}.` : '';

  const aiAnswer = await callGeminiAI({
    promptText: isPersonal
      ? `Sos el Asistente de Contenido de Karen Studio. Esta es una CUENTA PERSONAL (no comercial): ${biz} | Categoría: ${category} | Temas: ${niche} | Tono: ${tone} | Formato: ${format}.${aiBrief} No propongas ventas, turnos ni mensajes de estética/servicios que no correspondan. Pedido del admin: ${prompt}.`
      : `Sos el Agente Especialista en Marketing de Karen Studio. Cliente: ${biz} | Categoría: ${category} | Rubro: ${niche} | Tono: ${tone} | Formato: ${format}.${aiBrief} Pedido del admin: ${prompt}. Respondé de forma concisa, accionable y orientada a conversión por DM.`
  });

  if (aiAnswer) {
    return res.json({ success: true, answer: aiAnswer, engine: 'Gemini 2.0 Marketing AI' });
  }

  res.status(503).json({ success: false, error: 'La IA de marketing no está disponible en este momento. Configurá GEMINI_API_KEY para habilitar el consultor real.' });
});

app.post('/api/agency/admin/clients/:id/upload', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

  const { filename, base64Data, url, mediaUrl, type, notes, processingMode, targetFormat, groupId, groupName, photoEnhancement, autoCreateReel, driveFileId, provider } = req.body || {};
  let finalUrl = String(mediaUrl || url || '').trim();
  const isVideo = type === 'video' || /\.(mp4|mov|webm|mkv|m4v|avi)(\?.*)?$/i.test(filename || finalUrl || '');
  if (!finalUrl && base64Data) {
    const cloud = await uploadBase64ToCloudinary(base64Data, filename || (isVideo ? 'video.mp4' : 'asset.jpg'), isVideo ? 'video' : 'image');
    if (!cloud?.url) {
      return res.status(502).json({ success: false, error: cloud?.error || 'No se pudo subir el archivo a Cloudinary.' });
    }
    finalUrl = cloud.url;
  }
  if (!finalUrl) return res.status(400).json({ success: false, error: 'Archivo requerido.' });

  // También los links que arma la nube al guardar en Drive (lh3 para fotos, drive.usercontent para videos)
  const isDriveUrl = /drive\.google\.com|drive\.usercontent\.google\.com|lh3\.googleusercontent\.com\/d\//i.test(finalUrl);
  const extractedDriveId = driveFileId || (isDriveUrl ? (finalUrl.match(/\/d\/([a-zA-Z0-9_-]+)/)?.[1] || finalUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/)?.[1] || '') : '');
  const resolvedProvider = provider || (finalUrl.includes('cloudinary.com') ? 'cloudinary' : (isDriveUrl ? 'google-drive' : 'external'));

  const validFormat = ['feed', 'story', 'reel', 'logo_business'].includes(targetFormat) ? targetFormat : (isVideo ? 'reel' : 'feed');
  const uploadItem = {
    id: generateId('up'),
    filename: filename || (isVideo ? 'video_estudio.mp4' : 'material_estudio.jpg'),
    url: finalUrl,
    provider: resolvedProvider,
    ...(extractedDriveId ? { driveFileId: String(extractedDriveId) } : {}),
    type: isVideo ? 'video' : 'image',
    targetFormat: validFormat,
    groupId: groupId || null,
    groupName: groupName || null,
    processingMode: processingMode === 'as_is' ? 'as_is' : 'edit',
    ...(photoEnhancement && !isVideo ? { photoEnhancement } : {}),
    ...(isVideo ? { autoCreateReel: autoCreateReel !== false } : {}),
    notes: String(notes || '').slice(0, 500),
    status: 'pending',
    uploadedAt: new Date().toISOString()
  };
  client.uploads = client.uploads || [];
  client.uploads.unshift(uploadItem);

  let autoDraftPost = null;
  const isSeparateMaterial = (u) => {
    if (!u) return false;
    const fn = String(u.filename || u.url || '');
    return Boolean(
      u.isAvatarHook || u.category === 'avatar' || u.groupId === 'folder_avatar' ||
      u.groupName === 'Avatar' || u.avatarTalkClip || u.avatarTalkVideo ||
      u.avatarPhrase || u.avatarSourceId || /(?:^|[^a-z])avatar(?:-|_|[^a-z]|$)/i.test(fn) ||
      u.isCloneVideo || u.category === 'mi_clon' || u.groupId === 'folder_mi_clon' ||
      u.groupName === 'MI clon' || u.cloneLegacy || u.cloneTalkId ||
      u.cloneTalkTitle || u.clonePhrase || u.cloneType || u.cloneUnit ||
      /(?:^|[^a-z])(?:mi[-_]?clon|clon)(?:-|_|[^a-z]|$)/i.test(fn)
    );
  };
  const autoReelTriggered = uploadItem.type === 'video' && validFormat === 'reel' && autoCreateReel !== false && !isSeparateMaterial(uploadItem);
  if (autoReelTriggered) {
    const nextReelSlot = regimeNextSlots(client, 'reel', 1)[0] || null;
    autoDraftPost = {
      id: generateId('post'),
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

  await saveDB(db);
  res.json({ success: true, upload: uploadItem, autoDraftPost, autoReelTriggered });
});

// ── Material del cliente para la Fábrica (fotos, videos y biblioteca de audio) ──
function clientMediaPayload(client) {
  const uploads = (client.uploads || []).filter(u => u && u.url && u.targetFormat !== 'logo_business').map(u => ({
    id: u.id, kind: (u.type === 'video' || /^https:\/\/lh[3-6]\.googleusercontent\.com\/pw\/[^=]+=dv$/i.test(u.url || '') || /\/video\/upload\/|\.(mp4|mov|webm|m4v|mkv|avi)(\?|$)/i.test(u.url || '')) ? 'video' : 'image', url: u.url, filename: u.filename || '', uploadedAt: u.uploadedAt || '',
    status: u.status || '', notes: u.notes || '', provider: u.provider || '', aiGenerated: Boolean(u.aiGenerated), photoEnhancement: u.photoEnhancement || null,
    category: u.category || '', groupId: u.groupId || '', groupName: u.groupName || '',
    isAvatarHook: Boolean(u.isAvatarHook), avatarHook: u.avatarHook || '',
    avatarPhrase: u.avatarPhrase || '', avatarPhraseIndex: Number.isInteger(u.avatarPhraseIndex) ? u.avatarPhraseIndex : null,
    avatarPhraseCount: u.avatarPhraseCount || null, avatarSourceId: u.avatarSourceId || '',
    avatarUniversal: Boolean(u.avatarUniversal),
    isCloneVideo: Boolean(u.isCloneVideo), cloneType: u.cloneType || '', clonePhrase: u.clonePhrase || '',
    clonePhraseIndex: Number.isInteger(u.clonePhraseIndex) ? u.clonePhraseIndex : null, cloneTalkId: u.cloneTalkId || '',
    cloneTalkTitle: u.cloneTalkTitle || '', durationSec: Number(u.durationSec) || null,
    avatarTalkClip: Boolean(u.avatarTalkClip), avatarTalkVideo: Boolean(u.avatarTalkVideo), cloneUnit: u.cloneUnit || '', cloneLegacy: Boolean(u.cloneLegacy), avatarLookId: u.avatarLookId || '',
    // Para que el director de la Fábrica no repita material ya usado (mismo conteo en todas las PCs)
    usageCount: Number(u.usageCount) || 0
  }));
  const audio = (client.audioLibrary || []).map(a => ({ ...a, kind: 'audio' }));
  return [...audio, ...uploads].sort((a, b) => String(b.uploadedAt || b.createdAt || '').localeCompare(String(a.uploadedAt || a.createdAt || '')));
}

const MEDIA_PROXY_HOSTS = /(^|\.)(googleusercontent\.com|drive\.google\.com|cloudinary\.com|cdninstagram\.com|fbcdn\.net|unsplash\.com|pixabay\.com)$/i;

app.get('/api/agency/admin/media-proxy', async (req, res) => {
  const rawUrl = String(req.query.url || '').trim();
  let parsed;
  try { parsed = new URL(rawUrl); } catch { return res.status(400).json({ success: false, error: 'URL inválida' }); }
  if (parsed.protocol !== 'https:' || !MEDIA_PROXY_HOSTS.test(parsed.hostname)) {
    return res.status(403).json({ success: false, error: 'Dominio no permitido en el proxy de medios' });
  }
  const upstream = await fetch(parsed.toString(), {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KarenStudioProxy/1.0)' },
    signal: AbortSignal.timeout(15000)
  });
  if (!upstream.ok) return res.status(upstream.status).json({ success: false, error: `Error trayendo archivo (${upstream.status})` });
  const contentType = String(upstream.headers.get('content-type') || 'application/octet-stream');
  if (!/^(image|video)\//i.test(contentType)) {
    return res.status(415).json({ success: false, error: 'Tipo de contenido no permitido' });
  }
  const buf = Buffer.from(await upstream.arrayBuffer());
  if (buf.length > 15 * 1024 * 1024) {
    return res.status(413).json({ success: false, error: 'El archivo supera el máximo de 15 MB' });
  }
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', 'private, max-age=300');
  return res.send(buf);
});

app.get('/api/agency/admin/clients/:id/media', async (req, res) => {
  const db = await readDB();
  const client = (db.clients || []).find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  res.json({ success: true, client: { id: client.id, businessName: client.businessName, igHandle: client.igHandle || '', niche: client.niche || '' }, items: clientMediaPayload(client) });
});

// Incrementar uso real de uploads en el servidor (una sola verdad entre PCs y la Fábrica)
app.post('/api/agency/admin/clients/:id/media/usage', async (req, res) => {
  const ids = new Set((Array.isArray(req.body?.uploadIds) ? req.body.uploadIds : []).slice(0, 50).map(x => String(x || '').trim()).filter(Boolean));
  const urls = new Set((Array.isArray(req.body?.urls) ? req.body.urls : []).slice(0, 50).map(x => String(x || '').trim()).filter(Boolean));
  const db = await readDB();
  const client = (db.clients || []).find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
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
  if (updated > 0) await saveDB(db);
  res.json({ success: true, updated });
});

/** Estrategia del cliente (dossier + balance A–G) para el panel de la Fábrica de Reels. */
app.get('/api/agency/admin/clients/:id/strategy', async (req, res) => {
  const db = await readDB();
  const client = (db.clients || []).find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  res.json({ success: true, strategy: buildClientStrategySnapshot(client) });
});

/** Guarda un audio (voz de VoxStudio o música) ya subido a Cloudinary en la biblioteca del cliente. */
app.post('/api/agency/admin/clients/:id/audio', async (req, res) => {
  const db = await readDB();
  const client = (db.clients || []).find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const b = req.body || {};
  const url = String(b.url || '').trim();
  if (!/^https:\/\//.test(url)) return res.status(400).json({ success: false, error: 'Falta la dirección del audio.' });
  const item = {
    id: generateId('aud'),
    url,
    filename: String(b.filename || 'audio.wav').slice(0, 120),
    role: b.role === 'music' ? 'music' : 'voice',
    text: String(b.text || '').slice(0, 3000),
    voice: String(b.voice || '').slice(0, 40),
    durationSec: Number(b.durationSec) || null,
    bytes: Number(b.bytes) || null,
    createdAt: new Date().toISOString(),
    uploadedAt: new Date().toISOString()
  };
  client.audioLibrary = [item, ...(client.audioLibrary || [])].slice(0, 300);
  await saveDB(db);
  res.json({ success: true, audio: item });
});

app.delete('/api/agency/admin/clients/:id/audio/:audioId', async (req, res) => {
  const db = await readDB();
  const client = (db.clients || []).find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  client.audioLibrary = (client.audioLibrary || []).filter(a => a.id !== req.params.audioId);
  client.deletedAudioIds = [...new Set([...(client.deletedAudioIds || []), req.params.audioId])].slice(-500);
  await saveDB(db);
  res.json({ success: true });
});

app.post('/api/agency/admin/clients/:id/recommendations', async (req, res) => {
  const db = await readDB();
  const client = (db.clients || []).find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const { title, message, severity = 'warning', category = 'mejora' } = req.body || {};
  const cleanMsg = String(message || '').trim();
  if (cleanMsg.length < 4) return res.status(400).json({ success: false, error: 'Escribí el mensaje de recomendación para el cliente.' });
  client.recommendations = Array.isArray(client.recommendations) ? client.recommendations : [];
  const rec = {
    id: generateId('rec'),
    title: String(title || 'Recomendación del equipo').trim().slice(0, 120),
    message: cleanMsg.slice(0, 1200),
    severity: ['critical', 'warning', 'info'].includes(severity) ? severity : 'warning',
    category: String(category || 'mejora').trim().slice(0, 40),
    authorName: 'Dirección · Karen Studio',
    createdAt: new Date().toISOString(),
    readAt: null
  };
  client.recommendations.unshift(rec);
  await saveDB(db);
  res.json({ success: true, recommendation: rec, recommendations: client.recommendations });
});

app.delete('/api/agency/admin/clients/:id/recommendations/:recId', async (req, res) => {
  const db = await readDB();
  const client = (db.clients || []).find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  client.recommendations = (client.recommendations || []).filter(r => r.id !== req.params.recId);
  await saveDB(db);
  res.json({ success: true, recommendations: client.recommendations });
});

app.post('/api/agency/admin/notifications/read', async (req, res) => {
  const db = await readDB();
  const { id } = req.body || {};
  db.notifications.forEach(n => {
    if (!id || n.id === id) n.read = true;
  });
  await saveDB(db);
  res.json({ success: true });
});

app.put('/api/agency/admin/clients/:id/objectives', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

  if (Array.isArray(req.body?.objectives)) client.objectives = req.body.objectives;
  if (req.body?.metrics) {
    client.metrics = { ...client.metrics, ...req.body.metrics };
    upsertClientMonthlyStats(client);
  }
  await saveDB(db);
  res.json({ success: true, client: sanitizeClient(client) });
});

app.put('/api/agency/admin/clients/:id/monthly-stats', async (req, res) => {
  const db = await readDB();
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
  await saveDB(db);
  res.json({ success: true, entry, monthlyStats: client.monthlyStats, client: sanitizeClient(client) });
});

async function collectCloudClientStats(clientId) {
  const db = await readDB();
  const client = db.clients.find(c => c.id === clientId);
  if (!client) throw new Error('Cliente no encontrado');

  const today = new Date().toISOString().slice(0, 10);
  client.metrics = client.metrics || {};

  const snap = client.instagramSnapshot || null;
  if (snap) {
    if (Number.isFinite(snap.followers) && snap.followers > 0) {
      if (!(client.metrics.followersStart > 0)) client.metrics.followersStart = snap.followers;
      client.metrics.followers = snap.followers;
    }
    if (Number.isFinite(snap.postsTotal)) client.metrics.igPostsTotal = snap.postsTotal;
    if (snap.profilePicUrl && /^https?:\/\//i.test(String(snap.profilePicUrl))) client.profilePicUrl = snap.profilePicUrl;
    if (snap.handle && !client.igHandle) client.igHandle = snap.handle;
    if (snap.isLoggedIn || snap.followers !== null || snap.postsTotal !== null) {
      client.igConnected = true;
      if (client.status === 'pending_setup') client.status = 'active';
    }
    if (snap.insights?.account) {
      const acc = snap.insights.account;
      if (Number(acc.reach28d) > 0) client.metrics.reachMonthly = Number(acc.reach28d);
      let eng = Number(acc.engagementRate || 0);
      if (!eng && Number(acc.followers || snap.followers || client.metrics.followers || 0) > 0) {
        const f = Number(acc.followers || snap.followers || client.metrics.followers);
        const inter = Number(acc.totalInteractions28d || acc.accountsEngaged28d || 0);
        if (inter > 0) eng = Number(((inter / f) * 100).toFixed(2));
      }
      if (eng > 0) client.metrics.engagementRate = eng;
      client.igAnalytics = {
        ...snap.insights,
        account: { ...acc, engagementRate: eng || acc.engagementRate || 0 },
        dmSalesCount: client.metrics.dmSalesCount || 0,
        postsPublishedInternal: (client.posts || []).filter(p => p.status === 'published').length
      };
    }
  } else if (client.igAnalytics?.account) {
    const acc = client.igAnalytics.account;
    if (!Number(client.metrics.engagementRate) && Number(acc.engagementRate) > 0) {
      client.metrics.engagementRate = Number(acc.engagementRate);
    }
  }

  const entry = {
    date: today,
    followers: client.metrics.followers || snap?.followers || 0,
    postsPublished: (client.posts || []).filter(p => p.status === 'published').length,
    dmSalesCount: client.metrics.dmSalesCount || 0,
    reachMonthly: client.metrics.reachMonthly || 0,
    engagementRate: client.metrics.engagementRate || 0,
    source: snap ? 'Bot Scraper IG (Propio)' : 'Gestor Interno',
    collectedAt: new Date().toISOString()
  };

  client.statsHistory = Array.isArray(client.statsHistory) ? client.statsHistory : [];
  const idx = client.statsHistory.findIndex(s => s.date === today);
  if (idx >= 0) client.statsHistory[idx] = entry;
  else client.statsHistory.unshift(entry);
  client.statsHistory = client.statsHistory.slice(0, 30);
  upsertClientMonthlyStats(client, {
    followersEnd: entry.followers,
    postsPublished: entry.postsPublished,
    dmSalesCount: entry.dmSalesCount,
    reachMonthly: entry.reachMonthly,
    engagementRate: entry.engagementRate
  });

  await saveDB(db);
  return {
    entry,
    statsHistory: client.statsHistory,
    monthlyStats: client.monthlyStats,
    snapshot: snap,
    igAnalytics: client.igAnalytics || null,
    client: sanitizeClient(client)
  };
}

app.get('/api/agency/admin/composio/status', async (req, res) => {
  const db = await readDB();
  const apiKey = resolveComposioApiKey(db.settings);
  const masked = apiKey ? `${apiKey.slice(0, 6)}…${apiKey.slice(-4)}` : '';
  res.json({
    success: true,
    configured: Boolean(apiKey),
    apiKeyMasked: masked,
    authConfigId: db.settings?.composioAuthConfigId || '',
    googleClientId: GOOGLE_CLIENT_ID(db)
  });
});

app.put('/api/agency/admin/composio/config', async (req, res) => {
  const db = await readDB();
  db.settings = db.settings || {};
  if (req.body?.composioApiKey !== undefined) {
    const k = String(req.body.composioApiKey || '').trim();
    if (k && !k.includes('…')) db.settings.composioApiKey = k;
    else if (k === '') delete db.settings.composioApiKey;
  }
  if (req.body?.composioAuthConfigId !== undefined) {
    db.settings.composioAuthConfigId = String(req.body.composioAuthConfigId || '').trim();
  }
  if (req.body?.googleClientId !== undefined) {
    const g = String(req.body.googleClientId || '').trim();
    if (g) db.settings.googleClientId = g;
    else delete db.settings.googleClientId;
  }
  await saveDB(db);
  const activeKey = resolveComposioApiKey(db.settings);
  res.json({
    success: true,
    configured: Boolean(activeKey),
    apiKeyMasked: activeKey ? `${activeKey.slice(0, 6)}…${activeKey.slice(-4)}` : '',
    authConfigId: db.settings?.composioAuthConfigId || '',
    googleClientId: GOOGLE_CLIENT_ID(db)
  });
});

app.get('/api/agency/admin/clients/:id/composio/status', async (req, res) => {
  try {
    const db = await readDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const apiKey = resolveComposioApiKey(db.settings);
    if (!apiKey) return res.json({ success: true, configured: false, connected: false, status: 'NO_API_KEY' });
    const status = await getClientInstagramConnection({ apiKey, userId: client.composioUserId || client.id });
    if (client.composioConnected !== status.connected) {
      client.composioConnected = status.connected;
      if (status.connectionId) client.composioConnectionId = status.connectionId;
      await saveDB(db);
    }
    res.json({ success: true, configured: true, ...status });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/agency/admin/clients/:id/composio/connect', async (req, res) => {
  try {
    const db = await readDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const apiKey = resolveComposioApiKey(db.settings);
    if (!apiKey) return res.status(400).json({ success: false, error: 'Configurá primero COMPOSIO_API_KEY en API Keys.' });
    const userId = client.composioUserId || client.id;
    const origin = `${req.protocol}://${req.get('host')}`;
    const callbackUrl = String(req.body?.callbackUrl || `${origin}/admin`);
    const auth = await createInstagramAuthLink({
      apiKey,
      userId,
      callbackUrl,
      authConfigId: db.settings?.composioAuthConfigId || undefined
    });
    client.composioUserId = userId;
    await saveDB(db);
    res.json({ success: true, ...auth });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/agency/admin/clients/:id/composio/sync', async (req, res) => {
  try {
    const result = await collectCloudClientStats(req.params.id, { preferComposio: true });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(err.message === 'Cliente no encontrado' ? 404 : 500).json({ success: false, error: err.message });
  }
});

app.post('/api/agency/admin/clients/:id/stats/collect', async (req, res) => {
  try {
    const result = await collectCloudClientStats(req.params.id, { preferComposio: true });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(err.message === 'Cliente no encontrado' ? 404 : 500).json({ success: false, error: err.message });
  }
});

app.post('/api/agency/client/stats/refresh', async (req, res) => {
  try {
    const token = getClientTokenFromReq(req);
    const db = await readDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Sesión inválida. Volvé a iniciar sesión.' });
    if (!REMOTE_QUEUE_SECRET()) return res.status(503).json({ success: false, error: 'La cola remota todavía no está configurada en Vercel.' });
    db.remoteAutomationQueue = Array.isArray(db.remoteAutomationQueue) ? db.remoteAutomationQueue : [];
    const idempotencyKey = `stats_collect:${client.id}:${new Date().toISOString().slice(0, 16)}`;
    const existing = db.remoteAutomationQueue.find(j => j.idempotencyKey === idempotencyKey && ['queued', 'running'].includes(j.status));
    if (existing) return res.json({ success: true, queued: true, jobId: existing.id, message: 'Tu solicitud ya está en la cola de la PC de automatización.' });
    const now = new Date().toISOString();
    const job = { id: `remote_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`, kind: 'stats_collect', clientId: client.id, path: '/api/agency/client/stats/refresh', body: {}, status: 'queued', idempotencyKey, createdAt: now, updatedAt: now, attempts: 0 };
    db.remoteAutomationQueue.push(job);
    db.remoteAutomationQueue = db.remoteAutomationQueue.slice(-300);
    await saveDB(db);
    res.status(202).json({ success: true, queued: true, jobId: job.id, message: 'Solicitud encolada; la PC de automatización actualizará tus estadísticas cuando esté disponible.' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.put('/api/agency/admin/clients/:id/uploads/:uploadId', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const up = client.uploads.find(u => u.id === req.params.uploadId);
  if (!up) return res.status(404).json({ success: false, error: 'Upload no encontrado' });

  if (req.body?.status) {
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
  if (req.body?.reusable !== undefined) up.reusable = Boolean(req.body.reusable);
  // «Listos para publicar»: el panel los programa solos en el próximo hueco del plan
  if (req.body?.readyToPublish !== undefined) {
    up.readyToPublish = Boolean(req.body.readyToPublish);
    if (up.readyToPublish) up.readyAt = new Date().toISOString();
    else delete up.readyAt;
  }
  if (req.body?.targetFormat && ['feed', 'story', 'reel', 'logo_business', 'photo_bank'].includes(String(req.body.targetFormat))) {
    up.targetFormat = String(req.body.targetFormat);
    if (up.status === 'trashed' && req.body?.status !== 'trashed') {
      up.status = up.previousStatus || 'pending';
      delete up.trashedAt;
      delete up.previousStatus;
      up.restoredAt = new Date().toISOString();
    }
  }
  if (req.body?.photoEnhancement && up.type !== 'video') up.photoEnhancement = {
    enhanced: Boolean(req.body.photoEnhancement.enhanced),
    filter: String(req.body.photoEnhancement.filter || 'none').slice(0, 20),
    processedAt: String(req.body.photoEnhancement.processedAt || new Date().toISOString())
  };
  if (req.body?.url) up.url = String(req.body.url).slice(0, 2000);
  if (req.body?.filename) up.filename = String(req.body.filename).slice(0, 240);
  await saveDB(db);
  res.json({ success: true, upload: up });
});

// Próximos horarios libres según el plan del cliente (lo usa «Listos para publicar» para programar solo).
app.get('/api/agency/admin/clients/:id/next-slots', async (req, res) => {
  const db = await readDB();
  const client = (db.clients || []).find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const kind = ['feed', 'reel', 'story'].includes(String(req.query.kind)) ? String(req.query.kind) : 'feed';
  const count = Math.min(Math.max(parseInt(req.query.count, 10) || 1, 1), 60);
  res.json({ success: true, kind, slots: regimeNextSlots(client, kind, count) });
});

// Operación en lote para evitar N lecturas/escrituras a Supabase al mover, mandar a papelera o borrar varias fotos.
app.post('/api/agency/admin/clients/:id/uploads/bulk', async (req, res) => {
  const ids = [...new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(v => String(v || '').trim()).filter(Boolean))];
  if (!ids.length) return res.status(400).json({ success: false, error: 'Faltan IDs de archivos.' });
  const db = await readDB();
  const client = (db.clients || []).find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const idSet = new Set(ids);
  const action = String(req.body?.action || '').trim();
  const nowIso = new Date().toISOString();
  let updated = 0;
  let removedUrls = [];

  if (action === 'delete') {
    const removed = (client.uploads || []).filter(u => idSet.has(String(u?.id || '')));
    client.uploads = (client.uploads || []).filter(u => !idSet.has(String(u?.id || '')));
    updated = removed.length;
    if (!updated) return res.status(404).json({ success: false, error: 'Material no encontrado' });
    recordUploadTombstones(client, removed, { recordSourceKeys: true });
    removedUrls = removed.flatMap(u => [u?.url, u?.thumbnailUrl]).filter(Boolean);
  } else {
    const nextStatus = req.body?.status ? String(req.body.status) : '';
    const nextFormat = req.body?.targetFormat && ['feed', 'story', 'reel', 'logo_business', 'photo_bank'].includes(String(req.body.targetFormat))
      ? String(req.body.targetFormat)
      : '';
    const hasReady = req.body?.readyToPublish !== undefined;
    if (!nextStatus && !nextFormat && !hasReady) {
      return res.status(400).json({ success: false, error: 'Falta indicar qué cambio aplicar en lote.' });
    }
    for (const up of client.uploads || []) {
      if (!up || !idSet.has(String(up.id || ''))) continue;
      if (nextStatus) {
        if (nextStatus === 'trashed') {
          if (up.status !== 'trashed') up.previousStatus = up.status || 'pending';
          up.status = 'trashed';
          up.trashedAt = nowIso;
          delete up.restoredAt;
        } else {
          const wasTrashed = up.status === 'trashed';
          up.status = nextStatus;
          if (wasTrashed) {
            delete up.trashedAt;
            delete up.previousStatus;
            up.restoredAt = nowIso;
          }
          if (!wasTrashed && (nextStatus === 'used' || nextStatus === 'published')) {
            up.usedAt = nowIso;
            up.usageCount = (Number(up.usageCount) || 0) + 1;
          }
        }
      }
      if (hasReady) {
        up.readyToPublish = Boolean(req.body.readyToPublish);
        if (up.readyToPublish) up.readyAt = nowIso;
        else delete up.readyAt;
      }
      if (nextFormat) {
        up.targetFormat = nextFormat;
        if (up.status === 'trashed' && nextStatus !== 'trashed') {
          up.status = up.previousStatus || 'pending';
          delete up.trashedAt;
          delete up.previousStatus;
          up.restoredAt = nowIso;
        }
      }
      updated++;
    }
    if (!updated) return res.status(404).json({ success: false, error: 'Material no encontrado' });
  }

  await saveDB(db);
  if (action === 'delete' && removedUrls.length) {
    const cld = await deleteUnreferencedCloudinaryAssets(db, removedUrls).catch(() => ({ deletedCount: 0, configured: false }));
    return res.json({ success: true, count: updated, failed: Math.max(0, ids.length - updated), cloudinaryDeletedCount: cld.deletedCount, cloudinaryDestroyConfigured: cld.configured });
  }
  res.json({ success: true, count: updated, failed: Math.max(0, ids.length - updated) });
});

app.delete('/api/agency/admin/clients/:id/uploads/:uploadId', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const removed = (client.uploads || []).filter(u => u.id === req.params.uploadId);
  if (!removed.length) return res.status(404).json({ success: false, error: 'Material no encontrado' });
  client.uploads = (client.uploads || []).filter(u => u.id !== req.params.uploadId);
  recordUploadTombstones(client, removed, { recordSourceKeys: true });
  await saveDB(db);
  const urls = removed.flatMap(u => [u?.url, u?.thumbnailUrl]).filter(Boolean);
  const cld = await deleteUnreferencedCloudinaryAssets(db, urls).catch(() => ({ deletedCount: 0, configured: false }));
  res.json({ success: true, cloudinaryDeletedCount: cld.deletedCount, cloudinaryDestroyConfigured: cld.configured });
});

app.get('/api/agency/admin/settings', async (req, res) => {
  const db = await readDB();
  res.json({
    success: true,
    settings: sanitizeAdminSettings(db.settings, db.clients),
    pricingConfig: getEffectivePricingConfig(db),
    servicesCatalog: getEffectiveServicesCatalog(db)
  });
});

// ── Google Drive central de la agencia (5 TB Pro) ────────────────────────────
app.get('/api/agency/admin/drive/status', async (req, res) => {
  const db = await readDB();
  res.json({
    success: true,
    configured: Boolean(GOOGLE_DRIVE_CLIENT_SECRET()),
    drive: sanitizeAgencyDriveSettings(db.settings?.agencyDrive, db.clients)
  });
});

app.post('/api/agency/admin/drive/connect', async (req, res) => {
  if (!GOOGLE_DRIVE_CLIENT_SECRET()) {
    return res.status(503).json({
      success: false,
      error: 'Falta configurar el permiso de conexión con Google en el servidor antes de vincular la cuenta de 5 TB.'
    });
  }
  const db = await readDB();
  const loginHint = String(req.body?.email || EXPECTED_PRO_EMAIL).trim();
  const openerOrigin = req.body?.openerOrigin || req.headers.origin || '';
  const url = buildDriveAuthorizationUrl(req, db, 'agency_admin', 'agency_admin', loginHint, openerOrigin);
  res.json({ success: true, url });
});

app.post('/api/agency/admin/drive/config', async (req, res) => {
  const db = await readDB();
  db.settings = db.settings || {};
  const prev = db.settings.agencyDrive || {};
  db.settings.agencyDrive = {
    ...prev,
    retentionDays: req.body?.retentionDays !== undefined ? clampRetentionDays(req.body.retentionDays) : clampRetentionDays(prev.retentionDays ?? DEFAULT_RETENTION_DAYS),
    autoCleanupEnabled: req.body?.autoCleanupEnabled !== undefined ? Boolean(req.body.autoCleanupEnabled) : (prev.autoCleanupEnabled !== false)
  };
  await saveDB(db);
  res.json({ success: true, drive: sanitizeAgencyDriveSettings(db.settings.agencyDrive, db.clients) });
});

app.post('/api/agency/admin/drive/organize', async (req, res) => {
  try {
    const db = await readDB();
    const accessToken = await getAgencyDriveAccessToken(db);
    if (!accessToken) {
      return res.status(409).json({ success: false, error: 'Todavía no conectaste el Google Drive de la agencia.' });
    }
    const result = await ensureAgencyDriveStructure(accessToken, db);
    await saveDB(db);
    res.json({ success: true, result, drive: sanitizeAgencyDriveSettings(db.settings?.agencyDrive, db.clients) });
  } catch (error) {
    res.status(502).json({ success: false, error: error?.message || 'No se pudieron organizar las carpetas en Google Drive.' });
  }
});

app.post('/api/agency/admin/drive/cleanup', async (req, res) => {
  try {
    const db = await readDB();
    const dryRun = req.body?.dryRun !== false;
    const cfg = db.settings?.agencyDrive || {};
    const retentionDays = clampRetentionDays(req.body?.retentionDays ?? cfg.retentionDays ?? DEFAULT_RETENTION_DAYS);
    let accessToken = null;
    if (!dryRun) {
      accessToken = await getAgencyDriveAccessToken(db);
      if (!accessToken) {
        return res.status(409).json({ success: false, error: 'Todavía no conectaste el Google Drive de la agencia.' });
      }
    }
    const report = await cleanupExpiredAgencyDriveFiles(accessToken, db, { retentionDays, dryRun, maxFiles: 100 });
    if (!dryRun) await saveDB(db);
    res.json({ success: true, report, drive: sanitizeAgencyDriveSettings(db.settings?.agencyDrive, db.clients) });
  } catch (error) {
    res.status(502).json({ success: false, error: error?.message || 'No se pudo ejecutar la limpieza de Google Drive.' });
  }
});

app.post('/api/agency/admin/drive/upload-session', async (req, res) => {
  try {
    const db = await readDB();
    const accessToken = await getAgencyDriveAccessToken(db);
    if (!accessToken) {
      return res.status(409).json({ success: false, error: 'Todavía no conectaste el Google Drive de la agencia.' });
    }
    let targetFolderId = '';
    const clientId = String(req.body?.clientId || '').trim();
    const folderKey = resolveTargetFolderKey(req.body?.folder || 'material');
    if (clientId) {
      const client = (db.clients || []).find(c => c.id === clientId);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
      const folders = await ensureAgencyDriveClientFolders(accessToken, db, client);
      targetFolderId = folders[`${folderKey}Id`] || folders.materialId;
      await saveDB(db);
    } else {
      const org = await ensureAgencyDriveStructure(accessToken, db);
      targetFolderId = org.sharedReusableFolderId;
      await saveDB(db);
    }
    const out = await createResumableDriveUploadSession(accessToken, {
      folderId: targetFolderId,
      name: req.body?.name || 'archivo',
      mimeType: req.body?.mimeType || 'application/octet-stream',
      fileSize: Number(req.body?.size || 0)
    });
    res.json({ success: true, ...out, folderKey: clientId ? folderKey : 'shared_reutilizable' });
  } catch (error) {
    res.status(502).json({ success: false, error: error?.message || 'No se pudo preparar la subida al Google Drive de la agencia.' });
  }
});

// Subida a la carpeta pública de Drive: el puente local sube ahí lo que va a publicar y le pasa el link a Instagram
// (reemplaza a Cloudinary cuando está bloqueado). Devuelve una sesión de subida directa a Google.
let publicDriveCleanupAt = 0;
app.post('/api/agency/admin/drive/public-upload-session', async (req, res) => {
  try {
    const mimeType = String(req.body?.mimeType || '').trim().toLowerCase();
    if (!/^(image|video)\/[a-z0-9.+-]+$/.test(mimeType)) {
      return res.status(400).json({ success: false, error: 'Solo se pueden subir fotos o videos.' });
    }
    const db = await readDB();
    const accessToken = await getAgencyDriveAccessToken(db);
    if (!accessToken) {
      return res.status(409).json({ success: false, error: 'Todavía no conectaste el Google Drive de la agencia.' });
    }
    const hadFolder = db.settings?.agencyDrive?.publicFolderId;
    const hadShared = db.settings?.agencyDrive?.publicFolderShared;
    const folderId = await ensurePublicPublishFolder(accessToken, db);
    if (folderId !== hadFolder || !hadShared) await saveDB(db);
    // Limpieza de lo viejo como mucho cada 30 min (no demora cada subida)
    let cleaned = 0;
    if (Date.now() - publicDriveCleanupAt > 30 * 60 * 1000) {
      publicDriveCleanupAt = Date.now();
      try { cleaned = (await cleanupPublicPublishFolder(accessToken, folderId, { maxFiles: 20 })).deleted; } catch {}
    }
    const out = await createResumableDriveUploadSession(accessToken, {
      folderId,
      name: String(req.body?.name || 'archivo').replace(/[\\/]+/g, '_'),
      mimeType,
      fileSize: Number(req.body?.size || 0)
    });
    res.json({ success: true, ...out, cleaned });
  } catch (error) {
    res.status(502).json({ success: false, error: error?.message || 'No se pudo preparar la subida pública a Google Drive.' });
  }
});

// Espejo del panel en Drive: la PC sube ahí la vista liviana de lo que solo está en su disco (con Cloudinary apagado)
// y la anota en mediaMirror; /api/agency/media-mirror redirige a ese link público.
app.post('/api/agency/admin/drive/mirror-upload-session', async (req, res) => {
  try {
    const mimeType = String(req.body?.mimeType || '').trim().toLowerCase();
    if (!/^(image|video)\/[a-z0-9.+-]+$/.test(mimeType)) {
      return res.status(400).json({ success: false, error: 'Solo se pueden subir fotos o videos.' });
    }
    const db = await readDB();
    const accessToken = await getAgencyDriveAccessToken(db);
    if (!accessToken) return res.status(409).json({ success: false, error: 'Todavía no conectaste el Google Drive de la agencia.' });
    const before = `${db.settings?.agencyDrive?.mirrorFolderId || ''}|${db.settings?.agencyDrive?.mirrorFolderShared || ''}`;
    const folderId = await ensureMirrorFolder(accessToken, db);
    if (`${folderId}|true` !== before) await saveDB(db);
    const out = await createResumableDriveUploadSession(accessToken, {
      folderId,
      name: String(req.body?.name || 'archivo').replace(/[\\/]+/g, '_').slice(0, 180),
      mimeType,
      fileSize: Number(req.body?.size || 0)
    });
    res.json({ success: true, ...out });
  } catch (error) {
    res.status(502).json({ success: false, error: error?.message || 'No se pudo preparar la subida al espejo de Google Drive.' });
  }
});

app.post('/api/agency/admin/drive/disconnect', async (req, res) => {
  const db = await readDB();
  if (db.settings?.agencyDrive) {
    delete db.settings.agencyDrive.refreshToken;
    db.settings.agencyDrive.connectedAt = null;
  }
  await saveDB(db);
  res.json({ success: true, drive: sanitizeAgencyDriveSettings(db.settings?.agencyDrive, db.clients) });
});

app.put('/api/agency/admin/settings', async (req, res) => {
  const db = await readDB();
  const cur = db.settings || { botStaggerMinutes: 5, fontPreset: 'classic' };
  const stagger = Number(req.body?.botStaggerMinutes);

  let nextPricingConfig = cur.pricingConfig;
  if (req.body?.pricingConfig && typeof req.body.pricingConfig === 'object') {
    const p = req.body.pricingConfig;
    nextPricingConfig = {
      ...(cur.pricingConfig || {}),
      ...(Number.isFinite(Number(p.baseManagementUSD)) ? { baseManagementUSD: Number(p.baseManagementUSD) } : {}),
      ...(Number.isFinite(Number(p.perFeedPostUSD)) ? { perFeedPostUSD: Number(p.perFeedPostUSD) } : {}),
      ...(Number.isFinite(Number(p.perReelUSD)) ? { perReelUSD: Number(p.perReelUSD) } : {}),
      ...(Number.isFinite(Number(p.perDailyStorySlotUSD)) ? { perDailyStorySlotUSD: Number(p.perDailyStorySlotUSD) } : {}),
      ...(Number.isFinite(Number(p.extraPlatformUSD)) ? { extraPlatformUSD: Number(p.extraPlatformUSD) } : {}),
      contentCreationMultiplier: {
        ...(cur.pricingConfig?.contentCreationMultiplier || PRICING_CONFIG.contentCreationMultiplier),
        ...(p.contentCreationMultiplier || {})
      },
      addons: {
        ...(cur.pricingConfig?.addons || PRICING_CONFIG.addons),
        ...(p.addons || {})
      },
      currencies: {
        USD: { symbol: 'US$', rate: 1 },
        ARS: { symbol: 'ARS $', rate: Number(p.currencies?.ARS?.rate) || cur.pricingConfig?.currencies?.ARS?.rate || PRICING_CONFIG.currencies.ARS.rate },
        BRL: { symbol: 'R$', rate: Number(p.currencies?.BRL?.rate) || cur.pricingConfig?.currencies?.BRL?.rate || PRICING_CONFIG.currencies.BRL.rate }
      }
    };
  }

  let nextServicePrices = cur.servicePrices || {};
  if (req.body?.servicePrices && typeof req.body.servicePrices === 'object') {
    nextServicePrices = { ...nextServicePrices };
    for (const [k, v] of Object.entries(req.body.servicePrices)) {
      const num = Number(v);
      if (Number.isFinite(num) && num >= 0) nextServicePrices[k] = num;
    }
  }

  const nextLandingContent = { ...(cur.landingContent || {}) };
  if (req.body?.landingContent && typeof req.body.landingContent === 'object') {
    for (const [key, value] of Object.entries(req.body.landingContent)) {
      if (!Object.prototype.hasOwnProperty.call(DEFAULT_LANDING_CONTENT, key)) continue;
      if (typeof value !== 'string') continue;
      nextLandingContent[key] = value.slice(0, 3000).trim();
    }
  }

  const nextServiceOverrides = { ...(cur.serviceOverrides || {}) };
  if (req.body?.serviceOverrides && typeof req.body.serviceOverrides === 'object') {
    for (const service of VERCEL_ONE_TIME_SERVICES) {
      const raw = req.body.serviceOverrides[service.id];
      if (!raw || typeof raw !== 'object') continue;
      const clean = {};
      for (const key of ['title', 'description', 'badge', 'deliveryDays']) {
        if (typeof raw[key] === 'string') clean[key] = raw[key].slice(0, 600).trim();
      }
      if (Number.isFinite(Number(raw.priceUSD)) && Number(raw.priceUSD) >= 0) clean.priceUSD = Number(raw.priceUSD);
      nextServiceOverrides[service.id] = clean;
    }
  }

  db.settings = {
    ...cur,
    botStaggerMinutes: Number.isFinite(stagger) ? Math.max(0, Math.min(60, Math.round(stagger))) : (cur.botStaggerMinutes ?? 5),
    fontPreset: ['classic', 'editorial', 'modern', 'minimal', 'warm', 'luxury', 'tech'].includes(req.body?.fontPreset)
      ? req.body.fontPreset
      : (cur.fontPreset || 'classic'),
    pricingConfig: nextPricingConfig,
    servicePrices: nextServicePrices,
    landingContent: nextLandingContent,
    serviceOverrides: nextServiceOverrides
  };
  await saveDB(db);
  res.json({
    success: true,
    settings: sanitizeAdminSettings(db.settings, db.clients),
    pricingConfig: getEffectivePricingConfig(db),
    servicesCatalog: getEffectiveServicesCatalog(db)
  });
});

app.post('/api/agency/admin/site-config/image', async (req, res) => {
  const dataUrl = String(req.body?.dataUrl || '');
  const filename = String(req.body?.filename || 'karen-portrait.jpg').slice(0, 120);
  if (!/^data:image\/(png|jpe?g|webp);base64,/i.test(dataUrl)) {
    return res.status(400).json({ success: false, error: 'La imagen debe ser PNG, JPG o WebP.' });
  }
  const uploaded = await uploadBase64ToCloudinary(dataUrl, filename, 'image');
  if (!uploaded?.url) {
    return res.status(502).json({ success: false, error: uploaded?.error || 'No se pudo subir la imagen al almacenamiento.' });
  }
  const db = await readDB();
  db.settings = db.settings || {};
  db.settings.landingContent = {
    ...(db.settings.landingContent || {}),
    heroPortraitUrl: uploaded.url
  };
  await saveDB(db);
  res.json({ success: true, url: uploaded.url, landingContent: getEffectiveLandingContent(db) });
});

app.post('/api/agency/admin/payments/authorize', async (req, res) => {
  const db = await readDB();
  const { sourceType, clientId, paymentId, orderId, action, rejectionReason } = req.body || {};
  const act = action === 'reject' ? 'reject' : 'approve';
  const now = new Date().toISOString();

  if (sourceType === 'quote_order' || orderId) {
    const order = (db.quotes || []).find(q => q.id === orderId);
    if (!order) return res.status(404).json({ success: false, error: 'Pedido no encontrado.' });
    // Ya resuelto (doble clic o dos pestañas): no duplicar el servicio ni cambiar fechas
    if ((act === 'approve' && ['paid', 'approved'].includes(order.status)) || (act === 'reject' && order.status === 'rejected')) return res.json({ success: true, order, alreadyDone: true });
    if (act === 'approve') {
      order.status = 'paid';
      order.approvedAt = now;
      const linkedClient = (db.clients || []).find(c =>
        (order.clientId && c.id === order.clientId) ||
        (order.email && c.email?.toLowerCase() === order.email.toLowerCase())
      );
      if (linkedClient) {
        linkedClient.extras = linkedClient.extras || [];
        linkedClient.extras.unshift({
          id: generateId('srvreq'),
          serviceId: order.serviceId,
          title: order.serviceTitle,
          priceUSD: order.priceUSD,
          billingType: order.billingType || 'one_time',
          // Servicio mensual pagado por varios meses desde la web
          ...(order.billingMonths > 1 ? { billingMonths: order.billingMonths, prepayDiscountPct: order.prepayDiscountPct, amountPaidUSD: order.amountDueUSD } : {}),
          paymentMethod: order.paymentMethod || 'transfer',
          reference: order.reference || 'Aprobado por Admin',
          status: 'approved',
          requestedAt: order.createdAt,
          approvedAt: now
        });
        unlockPanelsForService(linkedClient, order.serviceId);
      }
    } else {
      order.status = 'rejected';
      order.rejectedAt = now;
      order.rejectionReason = String(rejectionReason || 'Comprobante no verificado').slice(0, 200);
    }
    await saveDB(db);
    return res.json({ success: true, order });
  }

  const client = (db.clients || []).find(c => c.id === clientId);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
  const payment = (client.billing?.payments || []).find(p => p.id === paymentId);
  if (!payment) return res.status(404).json({ success: false, error: 'Pago no encontrado.' });
  if ((act === 'approve' && ['paid', 'approved'].includes(payment.status)) || (act === 'reject' && payment.status === 'rejected')) return res.json({ success: true, payment, alreadyDone: true, client: sanitizeClient(client) });

  if (act === 'approve') {
    payment.status = 'approved';
    payment.approvedAt = now;
    if (payment.type === 'service' || payment.extraId || payment.serviceId) {
      const extra = (client.extras || []).find(e => e.id === payment.extraId || (payment.serviceId && e.serviceId === payment.serviceId && e.status === 'pending_verification'));
      if (extra) {
        extra.status = 'approved';
        extra.approvedAt = now;
      }
      unlockPanelsForService(client, payment.serviceId || extra?.serviceId);
    } else {
      approveMonthlyPayment(client, payment, { at: now });
      unlockPanelsForService(client, 'monthly_plan');
    }
    client.status = 'active';
  } else {
    payment.status = 'rejected';
    payment.rejectedAt = now;
    payment.rejectionReason = String(rejectionReason || 'Comprobante no verificado').slice(0, 200);
    if (payment.type === 'service' || payment.extraId) {
      const extra = (client.extras || []).find(e => e.id === payment.extraId);
      if (extra) {
        extra.status = 'rejected';
        extra.rejectionReason = payment.rejectionReason;
      }
    } else if (client.billing.paymentStatus === 'pending_verification') {
      client.billing.paymentStatus = 'rejected';
    }
  }

  await saveDB(db);
  res.json({ success: true, payment, client: sanitizeClient(client) });
});

app.put('/api/agency/admin/clients/:id/panels', async (req, res) => {
  const db = await readDB();
  const client = (db.clients || []).find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
  const { enabledPanels, serviceConfigs, botConfig } = req.body || {};
  if (enabledPanels && typeof enabledPanels === 'object') {
    client.enabledPanels = {
      ...(client.enabledPanels || {}),
      ...(enabledPanels.redes !== undefined ? { redes: Boolean(enabledPanels.redes) } : {}),
      ...(enabledPanels.dms !== undefined ? { dms: Boolean(enabledPanels.dms) } : {}),
      ...(enabledPanels.comments !== undefined ? { comments: Boolean(enabledPanels.comments) } : {}),
      ...(enabledPanels.tienda !== undefined ? { tienda: Boolean(enabledPanels.tienda) } : {}),
      ...(enabledPanels.landing !== undefined ? { landing: Boolean(enabledPanels.landing) } : {}),
      ...(enabledPanels.ads !== undefined ? { ads: Boolean(enabledPanels.ads) } : {}),
      ...(enabledPanels.automation !== undefined ? { automation: Boolean(enabledPanels.automation) } : {}),
      ...(enabledPanels.follow !== undefined ? { follow: Boolean(enabledPanels.follow) } : {})
    };
  }
  if (botConfig && typeof botConfig === 'object') {
    const cur = computeClientBotConfig(client);
    client.botConfig = {
      autoPublisher: botConfig.autoPublisher !== undefined ? Boolean(botConfig.autoPublisher) : cur.autoPublisher,
      dmRound: botConfig.dmRound !== undefined ? Boolean(botConfig.dmRound) : cur.dmRound,
      commentsRound: botConfig.commentsRound !== undefined ? Boolean(botConfig.commentsRound) : cur.commentsRound,
      tiktokPublisher: botConfig.tiktokPublisher !== undefined ? Boolean(botConfig.tiktokPublisher) : cur.tiktokPublisher
    };
    client.botConfigUpdatedAt = new Date().toISOString();
    client.dmAutoSchedule = client.botConfig.dmRound;
  }
  if (serviceConfigs && typeof serviceConfigs === 'object') {
    client.serviceConfigs = { ...(client.serviceConfigs || {}), ...serviceConfigs };
  }
  await saveDB(db);
  res.json({
    success: true,
    client: sanitizeClient(client),
    enabledPanels: computeClientEnabledPanels(client),
    botConfig: computeClientBotConfig(client)
  });
});

app.put('/api/agency/admin/clients/:id/bots', async (req, res) => {
  const db = await readDB();
  const client = (db.clients || []).find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
  const src = req.body?.botConfig && typeof req.body.botConfig === 'object' ? req.body.botConfig : (req.body || {});
  const cur = computeClientBotConfig(client);
  const next = {
    autoPublisher: src.autoPublisher !== undefined ? Boolean(src.autoPublisher) : cur.autoPublisher,
    dmRound: src.dmRound !== undefined ? Boolean(src.dmRound) : cur.dmRound,
    commentsRound: src.commentsRound !== undefined ? Boolean(src.commentsRound) : cur.commentsRound,
    tiktokPublisher: src.tiktokPublisher !== undefined ? Boolean(src.tiktokPublisher) : cur.tiktokPublisher
  };
  client.botConfig = next;
  client.botConfigUpdatedAt = new Date().toISOString();
  client.dmAutoSchedule = next.dmRound;
  if (src.commentsRound !== undefined) {
    client.enabledPanels = { ...(client.enabledPanels || {}), comments: next.commentsRound };
  }
  await saveDB(db);
  res.json({
    success: true,
    client: sanitizeClient(client),
    botConfig: computeClientBotConfig(client),
    enabledPanels: computeClientEnabledPanels(client)
  });
});

app.post('/api/agency/admin/clients/:id/posts', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

  const { type, title, caption, cta, mediaUrl, mediaUrls, scheduledAt, autoPublish, publishNow, status: reqStatus, sourceUploadId, sourceUploadIds, sourceRequestId, groupId, groupName, alsoTikTok } = req.body || {};
  const now = new Date().toISOString();
  const urlsArr = Array.isArray(mediaUrls) && mediaUrls.length > 0 ? mediaUrls.filter(Boolean) : (mediaUrl ? [mediaUrl] : []);
  const primaryMedia = urlsArr[0] || mediaUrl || 'https://res.cloudinary.com/dpm4bnral/image/upload/v1796347541/mjnrwzeix6rkn7u5ljp1.jpg';
  const post = {
    id: generateId('post'),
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
    // TikTok sólo admite video: lo publica el bot del puente local cuando llega la hora
    tiktok: alsoTikTok && type === 'reel' ? { enabled: true, state: 'pending', attempts: 0 } : undefined,
    publishedAt: null,
    status: reqStatus && reqStatus !== 'published' ? reqStatus : 'pending_publish',
    likes: 0,
    comments: 0
  };
  client.posts.unshift(post);
  const usedIds = new Set([...(Array.isArray(sourceUploadIds) ? sourceUploadIds : []), ...(sourceUploadId ? [sourceUploadId] : [])]);
  const usedUrls = new Set(urlsArr);
  for (const up of (client.uploads || [])) {
    if (usedIds.has(up.id) || (up.url && usedUrls.has(up.url))) {
      up.status = 'used';
      up.usedAt = now;
      up.usedInPostId = post.id;
      up.usageCount = (Number(up.usageCount) || 0) + 1;
    }
  }
  if (sourceRequestId) {
    const creq = (client.contentRequests || []).find(r => r.id === sourceRequestId);
    if (creq) creq.status = 'completed';
  }
  await saveDB(db);
  res.json({ success: true, post });
});

// Kit de marca de cada cliente para las plantillas de feed (sigla, nombre, frase, colores, logo).
// Vacío = se usa la marca de la agencia. Se edita desde el Estudio de fotos de la Fábrica.
function cleanBrandKit(body = {}) {
  const txt = (v, n) => String(v ?? '').replace(/[<>]/g, '').trim().slice(0, n);
  const hex = v => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v) : '');
  const url = v => (/^https:\/\/[^\s"'<>]+$/i.test(String(v || '')) ? String(v).slice(0, 500) : '');
  return {
    mono: txt(body.mono, 4), name: txt(body.name, 40), tagline: txt(body.tagline, 60),
    signature: txt(body.signature, 60), cta: txt(body.cta, 60),
    accent: hex(body.accent), accent2: hex(body.accent2), logoUrl: url(body.logoUrl),
    updatedAt: new Date().toISOString()
  };
}
app.get('/api/agency/admin/clients/:id/brand-kit', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  res.json({ success: true, brandKit: client.brandKit || null, agencyBrandKit: db.agencyBrandKit || null });
});
app.put('/api/agency/admin/clients/:id/brand-kit', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const kit = cleanBrandKit(req.body || {});
  if (req.body?.asAgencyDefault) db.agencyBrandKit = kit; else client.brandKit = kit;
  await saveDB(db);
  res.json({ success: true, brandKit: kit });
});

app.put('/api/agency/admin/clients/:id/posts/:postId/ad-status', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const post = (client.posts || []).find(p => p.id === req.params.postId);
  if (!post) return res.status(404).json({ success: false, error: 'Publicación no encontrada' });
  post.isAdActive = Boolean(req.body?.isAdActive);
  if (req.body?.adNote !== undefined) post.adNote = String(req.body.adNote || '').slice(0, 200);
  post.adUpdatedAt = new Date().toISOString();
  await saveDB(db);
  res.json({ success: true, post, client: sanitizeClientForPublic(client) });
});

app.put('/api/agency/admin/clients/:id/posts/:postId', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const post = (client.posts || []).find(p => p.id === req.params.postId);
  if (!post) return res.status(404).json({ success: false, error: 'Publicación no encontrada' });
  const { scheduledAt, autoPublish, title, caption, cta, status, mediaUrls, storyText, storyQuestion, storyMusic, alsoTikTok } = req.body || {};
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
  await saveDB(db);
  res.json({ success: true, post, client: sanitizeClientForPublic(client) });
});

app.post('/api/agency/admin/clients/:id/posts/:postId/republish', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const post = (client.posts || []).find(p => p.id === req.params.postId);
  if (!post) return res.status(404).json({ success: false, error: 'Publicación no encontrada' });

  const { scheduledAt, autoPublish } = req.body || {};
  if (post.igPostUrl) {
    post.previousIgPostUrl = post.igPostUrl;
    post.igPostUrl = '';
  }
  if (scheduledAt !== undefined) post.scheduledAt = scheduledAt || new Date().toISOString();
  if (autoPublish !== undefined) post.autoPublish = Boolean(autoPublish);
  post.status = post.scheduledAt ? 'scheduled' : 'pending_publish';
  post.publishedAt = null;
  post.publishState = null;
  post.lastPublishError = '';
  post.nextPublishRetryAt = null;
  post.publishAttemptCount = 0;
  post.autoLaunchedAt = null;
  client.metrics = client.metrics || {};
  client.metrics.postsPublished = (client.posts || []).filter(p => p.status === 'published').length;

  await saveDB(db);
  res.json({ success: true, post, client: sanitizeClientForPublic(client) });
});

app.post('/api/agency/admin/clients/:id/posts/:postId/archive', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const post = (client.posts || []).find(p => p.id === req.params.postId);
  if (!post) return res.status(404).json({ success: false, error: 'Publicación no encontrada' });
  post.status = 'archived';
  post.archivedAt = new Date().toISOString();
  client.metrics = client.metrics || {};
  client.metrics.postsPublished = (client.posts || []).filter(p => p.status === 'published').length;
  await saveDB(db);
  res.json({ success: true, post, client: sanitizeClientForPublic(client) });
});

app.post('/api/agency/admin/clients/:id/posts/:postId/approve', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const post = (client.posts || []).find(p => p.id === req.params.postId);
  if (!post) return res.status(404).json({ success: false, error: 'Publicación no encontrada' });
  post.status = 'scheduled';
  post.autoPublish = true;
  post.approvedAt = new Date().toISOString();
  await saveDB(db);
  res.json({ success: true, post, client: sanitizeClientForPublic(client) });
});

app.delete('/api/agency/admin/clients/:id/posts/:postId', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const removed = (client.posts || []).find(p => p.id === req.params.postId);
  recordPostTombstone(client, removed || req.params.postId);
  client.posts = (client.posts || []).filter(p => p.id !== req.params.postId);
  client.metrics = client.metrics || {};
  client.metrics.postsPublished = client.posts.filter(p => p.status === 'published').length;
  await saveDB(db);
  const postUrls = removed ? [removed.mediaUrl, removed.thumbnailUrl, ...(Array.isArray(removed.mediaUrls) ? removed.mediaUrls : [])].filter(Boolean) : [];
  const cld = postUrls.length ? await deleteUnreferencedCloudinaryAssets(db, postUrls).catch(() => ({ deletedCount: 0, configured: false })) : { deletedCount: 0, configured: hasAnyCloudinaryDestroyCredentials(process.env) };
  res.json({ success: true, cloudinaryDeletedCount: cld.deletedCount, cloudinaryDestroyConfigured: cld.configured, client: sanitizeClientForPublic(client) });
});

app.put('/api/agency/admin/clients/:id/notes', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  client.adminNotes = String(req.body?.notes || '').slice(0, 3000);
  client.adminNotesUpdatedAt = new Date().toISOString();
  await saveDB(db);
  res.json({ success: true, adminNotes: client.adminNotes, client: sanitizeClientForPublic(client) });
});

// Cómo publica en Instagram (lo usa el puente de la PC): 'auto' | 'api' | 'browser'
app.put('/api/agency/admin/clients/:id/ig-publish-mode', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  client.igPublishMode = ['auto', 'api', 'browser', 'chrome'].includes(req.body?.mode) ? req.body.mode : 'auto';
  client.igPublishModeUpdatedAt = new Date().toISOString();
  await saveDB(db);
  res.json({ success: true, mode: client.igPublishMode });
});

app.put('/api/agency/admin/clients/:id/social-links', async (req, res) => {
  const db = await readDB();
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
  await saveDB(db);
  res.json({ success: true, socialLinks: client.socialLinks, client: sanitizeClientForPublic(client) });
});

app.put('/api/agency/client/social-links', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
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
  await saveDB(db);
  res.json({ success: true, socialLinks: client.socialLinks, client: sanitizeClientForPublic(client) });
});

app.put('/api/agency/client/uploads/group/:groupId', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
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

  await saveDB(db);
  const count = uploads.filter(u => u.groupId === gid).length;
  res.json({ success: true, groupId: gid, groupName: nextName, count, client: sanitizeClientForPublic(client) });
});

app.put('/api/agency/client/uploads/:uploadId', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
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
  await saveDB(db);
  res.json({ success: true, upload, client: sanitizeClientForPublic(client) });
});

app.delete('/api/agency/client/uploads/:uploadId', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const client = db.clients.find(c => c.token === token);
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
  const removed = (client.uploads || []).filter(u => u.id === req.params.uploadId);
  if (!removed.length) return res.status(404).json({ success: false, error: 'Archivo no encontrado' });
  client.uploads = (client.uploads || []).filter(u => u.id !== req.params.uploadId);
  recordUploadTombstones(client, removed, { recordSourceKeys: true });
  await saveDB(db);
  const urls = removed.flatMap(u => [u?.url, u?.thumbnailUrl]).filter(Boolean);
  const cld = await deleteUnreferencedCloudinaryAssets(db, urls).catch(() => ({ deletedCount: 0, configured: false }));
  res.json({ success: true, cloudinaryDeletedCount: cld.deletedCount, cloudinaryDestroyConfigured: cld.configured, client: sanitizeClientForPublic(client) });
});

app.put('/api/agency/client/dm-filters', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const client = db.clients.find(c => c.token === token);
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

  const rawList = Array.isArray(req.body?.excludedUsers)
    ? req.body.excludedUsers
    : String(req.body?.excludedUsers || '').split(/[\n,;]+/);

  client.dmExcludedUsers = [...new Set(
    rawList.map(u => String(u || '').trim().replace(/^@+/, '').toLowerCase()).filter(Boolean)
  )].slice(0, 200);
  await saveDB(db);
  res.json({ success: true, dmExcludedUsers: client.dmExcludedUsers, client: sanitizeClientForPublic(client) });
});

app.post('/api/agency/client/dms/:dmId/queue-reply', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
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
        if (String(other.username || '').toLowerCase().replace(/^@+/, '') === uKey) other.status = 'ai_drafted';
      }
    }
  }
  dm.aiSuggestedReply = replyText;
  dm.status = 'queued_reply';
  dm.priorityFollowUp = true;
  dm.queuedByClientAt = now;
  await saveDB(db);
  res.json({ success: true, dm, client: sanitizeClientForPublic(client) });
});

app.post('/api/agency/client/dms/:dmId/pause', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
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
  await saveDB(db);
  res.json({ success: true, dm, client: sanitizeClientForPublic(client) });
});

app.delete('/api/agency/client/dms/:dmId', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const client = db.clients.find(c => c.token === token);
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

  const before = (client.dms || []).length;
  client.dms = (client.dms || []).filter(d => d.id !== req.params.dmId);
  if (client.dms.length === before) return res.status(404).json({ success: false, error: 'Mensaje no encontrado' });
  await saveDB(db);
  res.json({ success: true, client: sanitizeClientForPublic(client) });
});

app.delete('/api/agency/admin/clients/:id/dms/:dmId', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const before = (client.dms || []).length;
  client.dms = (client.dms || []).filter(d => d.id !== req.params.dmId);
  if (client.dms.length === before) return res.status(404).json({ success: false, error: 'Mensaje no encontrado' });
  await saveDB(db);
  res.json({ success: true, client: sanitizeClientForPublic(client) });
});

app.post('/api/agency/admin/clients/:id/comments/reply', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const ep = computeClientEnabledPanels(client);
  if (!ep.comments) return res.status(403).json({ success: false, error: 'El servicio de Comentarios no está habilitado para este cliente.' });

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
  await saveDB(db);
  res.json({ success: true, comment: com, client: sanitizeClientForPublic(client) });
});

app.put('/api/agency/admin/clients/:id/comments/:commentId', async (req, res) => {
  const db = await readDB();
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
  await saveDB(db);
  res.json({ success: true, comment: com, client: sanitizeClientForPublic(client) });
});

app.delete('/api/agency/admin/clients/:id/comments/:commentId', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const before = (client.comments || []).length;
  client.comments = (client.comments || []).filter(c => c.id !== req.params.commentId);
  if (client.comments.length === before) return res.status(404).json({ success: false, error: 'Comentario no encontrado' });
  await saveDB(db);
  res.json({ success: true, client: sanitizeClientForPublic(client) });
});

app.post('/api/agency/client/comments/:commentId/queue-reply', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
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
  await saveDB(db);
  res.json({ success: true, comment: com, client: sanitizeClientForPublic(client) });
});

app.post('/api/agency/client/comments/:commentId/ignore', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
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
  await saveDB(db);
  res.json({ success: true, comment: com, client: sanitizeClientForPublic(client) });
});

const VERCEL_ONE_TIME_SERVICES = [
  { id: 'srv_tiendacloud', category: 'ecommerce', billingType: 'one_time', title: 'Tienda Online Personalizada (TiendaCloud)', badge: 'PAGO ÚNICO · TIENDACLOUD', description: 'Creación completa de tu tienda online en TiendaCloud con catálogo, carrito, pasarela Transferencia/USDT/MercadoPago y dominio propio de regalo incluido.', priceUSD: 240, deliveryDays: '7 a 10 días' },
  { id: 'srv_landingpage', category: 'web', billingType: 'one_time', title: 'Landing Page Personalizada de Alta Conversión', badge: 'PAGO ÚNICO · CONVERSIÓN', description: 'Página de aterrizaje a medida conectada a tu Instagram, WhatsApp y pixel para captar leads y turnos. Dominio propio de regalo incluido.', priceUSD: 150, deliveryDays: '4 a 6 días' },
  { id: 'srv_meta_google_ads', category: 'ads', billingType: 'one_time', title: 'Configuración & Lanzamiento Meta Ads + Google Ads', badge: 'PAUTA PAGA · TRÁFICO', description: 'Estructura profesional de campañas en Instagram/Facebook Ads y Google Search con seguimiento de conversiones.', priceUSD: 130, deliveryDays: '3 a 5 días' },
  { id: 'srv_store_management', category: 'management', billingType: 'monthly', title: 'Administración Integral de Tienda Online & Web', badge: 'GESTIÓN MENSUAL · E-COMMERCE & WEB', description: 'Mantenemos tu tienda online o página web al día: productos, precios, stock, banners, SEO técnico y soporte continuo.', priceUSD: 140, deliveryDays: 'Inicio inmediato (24-48 hs)' },
  { id: 'srv_google_maps', category: 'local', billingType: 'monthly', title: 'Posicionamiento en Google Maps (negocios con local)', badge: 'GESTIÓN MENSUAL · LOCAL FÍSICO', description: 'Optimizamos y mantenemos tu perfil de Google Business: datos, categorías, fotos, horarios, publicaciones semanales y respuesta a reseñas, para que te encuentren cuando buscan cerca. Requisito: local con dirección abierta al público.', priceUSD: 70, deliveryDays: 'Inicio en 48 hs' },
  { id: 'srv_custom_automation', category: 'automation', billingType: 'one_time', title: 'Sistema o Herramienta a Medida', badge: 'DESARROLLO A MEDIDA', description: 'Nuestro equipo desarrolla la herramienta que tu negocio necesita: atención de consultas, stock, contactos o reportes.', priceUSD: 120, deliveryDays: 'Según alcance' },
  { id: 'saas_solo', category: 'saas', billingType: 'monthly', title: 'Panel de Publicación — Plan Personal (1 cuenta)', badge: 'PANEL MENSUAL · 1 CUENTA', description: 'Tu marca personal activa sin perder horas: subís lo que tengas desde el celular y te armamos el contenido del mes (reels, posts, textos y hashtags) listo y programado en tu cuenta.', priceUSD: 49, deliveryDays: 'Activación inmediata' },
  { id: 'saas_creator', category: 'saas', billingType: 'monthly', title: 'Panel de Publicación — Plan Creador (hasta 3 cuentas)', badge: 'PANEL MENSUAL · 3 CUENTAS', description: 'Panel centralizado para hasta 3 cuentas: calendario, publicaciones programadas y mensajes ordenados.', priceUSD: 129, deliveryDays: 'Activación inmediata' },
  { id: 'saas_studio', category: 'saas', billingType: 'monthly', title: 'Panel de Publicación — Plan Estudio / CM (hasta 5 cuentas)', badge: 'PANEL MENSUAL · 5 CUENTAS', description: 'Para community managers y negocios multi-marca: calendario, métricas y soporte prioritario.', priceUSD: 219, deliveryDays: 'Activación inmediata' },
  { id: 'saas_agency', category: 'saas', billingType: 'monthly', title: 'Panel de Publicación — Plan Agencia (hasta 10 cuentas)', badge: 'PANEL MENSUAL · 10 CUENTAS', description: 'Para escalar a varias marcas con calendario, mensajes y reportes en un solo lugar.', priceUSD: 429, deliveryDays: 'Activación inmediata' }
];

app.get('/api/agency/one-time-services', async (req, res) => {
  cachePublico(res);
  const db = await readDB();
  // Portal de clientes ya dados de alta: ve todo (los planes de panel habilitan Redes/DMs/Comentarios);
  // ocultar en la web solo afecta la landing pública
  res.json({ success: true, services: getEffectiveServicesCatalog(db) });
});

app.post('/api/agency/one-time-orders', async (req, res) => {
  if (!checkIpRateLimit(req, res, 'one-time-orders', 6)) return;
  const db = await readDB();
  const catalog = getEffectiveServicesCatalog(db);
  const { serviceId, name, businessName, email, igHandle, paymentMethod, notes, automationScope, reference, receiptImage, receiptFilename, billingMonths } = req.body || {};
  const srv = catalog.find(s => s.id === serviceId && s.visible);
  if (!srv) return res.status(400).json({ success: false, error: 'Servicio no encontrado.' });
  if (!email || !businessName) return res.status(400).json({ success: false, error: 'Marca y email requeridos.' });
  // Servicios mensuales: se pueden pagar 1, 3, 6 o 12 meses juntos con descuento
  const prepay = srv.billingType === 'monthly' ? prepayQuote(srv.priceUSD, billingMonths) : null;
  const allowedMethods = new Set(['mercadopago', 'transfer', 'card', 'usdt']);
  const method = allowedMethods.has(String(paymentMethod || '').toLowerCase()) ? String(paymentMethod).toLowerCase() : 'mercadopago';
  const cleanRef = String(reference || '').trim();
  const cleanImg = typeof receiptImage === 'string' && receiptImage.startsWith('data:') ? receiptImage.slice(0, 2_500_000) : '';
  const order = {
    id: generateId('ord'), serviceId: srv.id, serviceTitle: srv.title, priceUSD: srv.priceUSD, billingType: srv.billingType || 'one_time',
    ...(prepay ? { billingMonths: prepay.months, prepayDiscountPct: prepay.discountPct, amountDueUSD: prepay.totalUSD } : {}),
    name: String(name || businessName).trim(), businessName: String(businessName).trim(), email: String(email).trim().toLowerCase(),
    igHandle: String(igHandle || '').replace(/^@/, '').trim(), paymentMethod: method,
    reference: cleanRef,
    receiptImage: cleanImg,
    receiptFilename: String(receiptFilename || '').slice(0, 120),
    automationScope: String(automationScope || '').slice(0, 300),
    notes: String(notes || '').slice(0, 800), status: (cleanRef || cleanImg) ? 'pending_verification' : 'pending_payment', createdAt: new Date().toISOString()
  };
  db.quotes = db.quotes || [];
  db.quotes.unshift(order);
  const notice = notifyAdminCloud(db, {
    clientId: null, clientName: order.businessName, type: 'one_time_order',
    message: `🛒 Nuevo pedido (${method.toUpperCase()}): ${srv.title} (US$ ${srv.priceUSD}${order.billingType === 'monthly' ? '/mes' : ''}${prepay && prepay.months > 1 ? ` · ${prepay.months} meses por adelantado: US$ ${prepay.totalUSD}` : ''}) — ${order.businessName} (${order.email})${cleanImg || cleanRef ? ' · Comprobante adjunto' : ''}`
  });
  await saveDB(db);
  await notice;
  res.json({ success: true, order, service: srv });
});

app.post('/api/agency/client/one-time-service', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const client = db.clients.find(c => c.token === token);
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
  const srv = getEffectiveServicesCatalog(db).find(s => s.id === req.body?.serviceId); // con los precios del panel
  if (!srv) return res.status(400).json({ success: false, error: 'Servicio no encontrado.' });
  client.extras = client.extras || [];
  const item = { id: generateId('srvreq'), serviceId: srv.id, title: srv.title, priceUSD: srv.priceUSD, billingType: 'one_time', notes: String(req.body?.notes || '').slice(0, 300), status: 'requested', requestedAt: new Date().toISOString() };
  client.extras.unshift(item);
  await saveDB(db);
  res.json({ success: true, item });
});

app.post('/api/agency/admin/clients/:id/account-audit', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const niche = client.niche || 'Servicios';
  const biz = client.businessName || 'Tu Marca';
  const handle = String(client.igHandle || '').replace(/^@/, '');
  const isSales = /tienda|venta|ropa|moda|est[eé]tica|cosmet|ecom|producto|fit|shop/i.test(`${niche} ${biz}`);
  const audit = {
    scannedAt: new Date().toISOString(),
    score: client.igConnected ? 74 : 62,
    handle,
    currentName: client.instagramSnapshot?.profileName || biz,
    currentBio: client.instagramSnapshot?.bio || '(Conectá el puente local para leer la bio en vivo)',
    needsNameChange: !/\|/.test(client.instagramSnapshot?.profileName || ''),
    nameReason: 'Conviene reforzar el Nombre visible con tu palabra clave principal del rubro.',
    nameRecommendations: [`${biz} | ${niche}`, `${biz} · ${niche}`],
    recommendedBio: isSales
      ? `✨ ${niche} con identidad propia\n🛒 Comprá online 24/7 o consultanos\n👇 Pedí catálogo por DM o en el link`
      : `✨ Resultados reales en ${niche}\n📍 Atención presencial y online\n👇 Escribinos "INFO" por DM`,
    bottlenecks: ['Conectá el puente local para auditoría en vivo de seguidores y bio.'],
    growthRoadmap: ['1. Optimizar Nombre y Bio con CTA a DM', '2. Publicar 3-4 Reels/semana', isSales ? '3. Lanzar Tienda Online en TiendaCloud' : '3. Conectar Landing Page + Meta/Google Ads'],
    recommendedUpsell: isSales ? 'srv_tiendacloud' : 'srv_landingpage'
  };
  client.growthAudit = audit;
  await saveDB(db);
  res.json({ success: true, audit });
});

app.get('/api/agency/payment-gateway', (req, res) => {
  cachePublico(res);
  res.json({
    success: true,
    gateway: {
      transfer: {
        enabled: Boolean(process.env.AGENCY_BANK_CBU || process.env.AGENCY_BANK_ALIAS),
        bankName: process.env.AGENCY_BANK_NAME || '',
        holder: process.env.AGENCY_BANK_HOLDER || '',
        cbu: process.env.AGENCY_BANK_CBU || '',
        alias: process.env.AGENCY_BANK_ALIAS || '',
        cuit: process.env.AGENCY_BANK_CUIT || ''
      },
      usdt: {
        enabled: Boolean(process.env.AGENCY_USDT_ERC20 || process.env.AGENCY_USDT_TRC20 || process.env.AGENCY_USDT_BEP20),
        networks: [
          { id: 'ERC20', label: 'Ethereum (ERC-20 USDT)', address: process.env.AGENCY_USDT_ERC20 || '' },
          { id: 'TRC20', label: 'TRON (TRC-20 USDT)', address: process.env.AGENCY_USDT_TRC20 || '' },
          { id: 'BEP20', label: 'BNB Smart Chain (BEP-20 USDT)', address: process.env.AGENCY_USDT_BEP20 || '' }
        ]
      }
    }
  });
});

app.post('/api/agency/client/payment-proof', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const client = db.clients.find(c => c.token === token);
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
  const { method, amountUSD, reference, receiptImage, receiptFilename, network, notes } = req.body || {};
  const cleanRef = String(reference || '').trim();
  const cleanImg = typeof receiptImage === 'string' && receiptImage.startsWith('data:') ? receiptImage.slice(0, 2_500_000) : '';
  if (!method || (!cleanRef && !cleanImg)) {
    return res.status(400).json({ success: false, error: 'Subí o pegá la captura del comprobante, o ingresá el N° de referencia/TxHash.' });
  }
  // Primer pago de un plan contratado desde la web: monto y meses los pone el servidor
  const first = firstPaymentTerms(client);
  const payment = {
    id: generateId('pay'),
    type: 'monthly',
    serviceTitle: first && first.months > 1 ? `Plan de redes · ${first.months} meses por adelantado` : 'Mensualidad / Plan Activo',
    method: String(method).toLowerCase(),
    network: network || 'ERC20',
    amountUSD: (() => {
      if (first) return first.amountUSD;
      const parsed = Number(amountUSD);
      const fallback = Number(client.billing?.amountDueUSD ?? client.plan?.monthlyPriceUSD ?? 0);
      return Number.isFinite(parsed) && parsed > 0 && parsed <= 1_000_000 ? parsed : (Number.isFinite(fallback) && fallback > 0 ? fallback : 0);
    })(),
    ...(first && first.advanceMonths ? { advanceMonths: first.advanceMonths } : {}),
    reference: cleanRef || 'Comprobante adjunto',
    receiptImage: cleanImg,
    receiptFilename: String(receiptFilename || '').slice(0, 120),
    notes: String(notes || '').slice(0, 300),
    status: 'pending_verification',
    createdAt: new Date().toISOString()
  };
  client.billing = client.billing || {};
  client.billing.payments = client.billing.payments || [];
  client.billing.payments.unshift(payment);
  client.billing.paymentMethod = payment.method;
  client.billing.paymentStatus = 'pending_verification';
  const notice = notifyAdminCloud(db, {
    clientId: client.id,
    clientName: client.businessName,
    type: 'payment_proof',
    message: `${client.businessName} envió comprobante (${payment.method.toUpperCase()}) por US$ ${payment.amountUSD} — Esperando autorización.`
  });
  await saveDB(db);
  await notice;
  res.json({ success: true, payment });
});

app.put('/api/agency/admin/clients/:id/social-accounts', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const prevHandle = String(client.igHandle || '').replace(/^@+/, '').trim();
  if (req.body?.igHandle !== undefined) client.igHandle = String(req.body.igHandle).replace(/^@+/, '').trim();
  if (typeof req.body?.storyAutoOverlays === 'boolean') client.storyAutoOverlays = req.body.storyAutoOverlays;
  if (req.body?.socialAccounts && typeof req.body.socialAccounts === 'object') {
    client.socialAccounts = { ...(client.socialAccounts || {}), ...req.body.socialAccounts };
    if (req.body.igHandle === undefined && req.body.socialAccounts.instagram?.handle !== undefined) {
      client.igHandle = String(req.body.socialAccounts.instagram.handle).replace(/^@+/, '').trim();
    }
    if (client.socialAccounts.instagram && typeof client.socialAccounts.instagram === 'object') {
      client.socialAccounts.instagram = { ...client.socialAccounts.instagram, handle: client.igHandle || '' };
    }
  }
  const nextHandle = String(client.igHandle || '').replace(/^@+/, '').trim();
  if (nextHandle && nextHandle.toLowerCase() !== prevHandle.toLowerCase()) {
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
  await saveDB(db);
  res.json({ success: true, client: sanitizeClientForPublic(client) });
});

app.put('/api/agency/admin/clients/:id/profile', async (req, res) => {
  const db = await readDB();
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
  await saveDB(db);
  res.json({ success: true, client: sanitizeClientForPublic(client) });
});

app.put('/api/agency/admin/clients/:id/password', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const password = String(req.body?.password || '');
  if (password.length < 12) return res.status(400).json({ success: false, error: 'La nueva contraseña debe tener al menos 12 caracteres.' });
  client.passwordHash = hashPassword(password);
  client.passwordChangedAt = new Date().toISOString();
  client.passwordChangedBy = 'admin';
  await saveDB(db);
  res.json({ success: true, client: sanitizeClientForPublic(client) });
});

// ── Panel de control de la agencia (cobros, altas, comprobantes) ──
app.get('/api/agency/admin/finance', async (req, res) => {
  const db = await readDB();
  res.json({ success: true, control: computeAgencyControl(db, { month: String(req.query.month || '') }) });
});

app.post('/api/agency/admin/clients/:id/payments', async (req, res) => {
  const db = await readDB();
  const client = (db.clients || []).find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  let payment;
  try { payment = registerManualPayment(client, req.body || {}); } catch (err) { return res.status(400).json({ success: false, error: err.message }); }
  unlockPanelsForService(client, 'monthly_plan');
  notifyAdmin(db, { clientId: client.id, clientName: client.businessName, type: 'payment_registered', telegram: false, read: true, message: `Pago registrado a mano: US$ ${payment.amountUSD} (${payment.method}). Próximo vencimiento: ${client.billing.dueDate}.` }, { max: 80 });
  await saveDB(db);
  res.json({ success: true, payment, billing: client.billing });
});

// ── Publicidad: campañas por cliente, métricas y asesor (lógica en _shared/agency-ads*.mjs) ──
mountAdsRoutes(app, { readDB, saveDB, askAI: (promptText) => callGeminiAI({ promptText }) });

// ── Referidos: código del cliente y a quiénes trajo (lógica en _shared/referrals.mjs) ──
mountReferralRoutes(app, { readDB, tokenFromReq: req => getClientTokenFromReq(req) });

// ── Servicios y precios (panel de Agencia) ──
async function catalogPayload(db) {
  const services = getEffectiveServicesCatalog(db);
  const typical = calculateQuotePrice(TYPICAL_PLAN, getEffectivePricingConfig(db));
  return { services, pricingConfig: getEffectivePricingConfig(db), typicalPlan: { ...TYPICAL_PLAN, totalUSD: typical.totalUSD }, coherence: pricingCoherence(services, typical.totalUSD) };
}
app.get('/api/agency/admin/catalog', async (req, res) => {
  res.json({ success: true, ...(await catalogPayload(await readDB())) });
});
app.put('/api/agency/admin/catalog', async (req, res) => {
  const db = await readDB();
  const cur = db.settings || {};
  const { patch, errors } = applyCatalogUpdate(cur, req.body || {}, VERCEL_ONE_TIME_SERVICES.map(s => s.id));
  if (errors.length) return res.status(400).json({ success: false, error: errors.join(' · ') });
  db.settings = { ...cur, ...patch };
  await saveDB(db);
  res.json({ success: true, ...(await catalogPayload(db)) });
});

app.get('/api/agency/admin/notifications', async (req, res) => {
  const db = await readDB();
  const list = Array.isArray(db.notifications) ? db.notifications : [];
  res.json({ success: true, notifications: list.slice(0, 40), unreadCount: list.filter(n => !n.read).length });
});

app.post('/api/agency/admin/alerts/test', async (req, res) => {
  const r = await sendTelegramAlert('✅ Karen Studio · prueba de avisos desde la nube (Vercel). Si ves esto, los avisos de altas y pagos van a llegar.');
  res.json({ success: r.ok, telegram: r, error: r.skipped ? 'Faltan TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID en Vercel.' : (r.error || '') });
});

app.put('/api/agency/admin/clients/:id/billing', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  client.billing = { ...(client.billing || {}), ...(req.body || {}) };
  await saveDB(db);
  res.json({ success: true, billing: client.billing });
});

app.post('/api/agency/admin/clients/:id/dms/send', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

  const dm = {
    id: generateId('dm'),
    direction: 'sent',
    username: String(req.body?.username || '').replace(/^@/, ''),
    message: String(req.body?.message || ''),
    timestamp: new Date().toISOString(),
    status: 'sent'
  };
  client.dms.unshift(dm);
  client.metrics.dmsSent = (client.metrics.dmsSent || 0) + 1;
  await saveDB(db);
  res.json({ success: true, dm });
});

app.put('/api/agency/admin/clients/:id/dm-filters', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const list = Array.isArray(req.body?.excludedUsers)
    ? req.body.excludedUsers
    : String(req.body?.excludedUsers || '').split(/[\s,;]+/);
  client.dmExcludedUsers = [...new Set(list.map(u => String(u || '').toLowerCase().replace(/^@+/, '').trim()).filter(Boolean))];
  await saveDB(db);
  res.json({ success: true, dmExcludedUsers: client.dmExcludedUsers, client: sanitizeClientForPublic(client) });
});

app.put('/api/agency/admin/clients/:id/dms/:dmId', async (req, res) => {
  const db = await readDB();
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
        client.dms.unshift({ id: generateId('dm'), direction: 'sent', username: dm.username, message: dm.replyText, timestamp: new Date().toISOString(), status: 'sent' });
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
  await saveDB(db);
  res.json({ success: true, dm, client: sanitizeClientForPublic(client) });
});

app.post('/api/agency/admin/clients/:id/comments/reply', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const com = client.comments.find(c => c.id === req.body?.commentId);
  if (!com) return res.status(404).json({ success: false, error: 'Comentario no encontrado' });

  com.reply = String(req.body?.reply || '');
  com.status = 'replied';
  client.metrics.commentsReplied = (client.metrics.commentsReplied || 0) + 1;
  await saveDB(db);
  res.json({ success: true, comment: com });
});

async function handleVercelDriveFolderLink(db, client, driveUrl, notes = '', processingMode = 'edit') {
  const cleanUrl = String(driveUrl || '').trim();
  if (!cleanUrl) throw new Error('Pegá el link de tu carpeta de Google Drive.');
  const folderMatch = cleanUrl.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  const fileMatch = cleanUrl.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) || cleanUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (!folderMatch && !fileMatch) throw new Error('Pegá un link válido de carpeta o archivo de Google Drive.');

  const nowIso = new Date().toISOString();
  const mode = processingMode === 'as_is' ? 'as_is' : 'edit';
  client.uploads = Array.isArray(client.uploads) ? client.uploads : [];
  const existingIds = new Set(client.uploads.map(u => u.driveFileId).filter(Boolean));
  const fileIds = [];

  if (folderMatch) {
    client.driveSyncFolders = Array.isArray(client.driveSyncFolders) ? client.driveSyncFolders : [];
    const existing = client.driveSyncFolders.find(f => f.folderId === folderMatch[1]);
    if (existing) {
      existing.url = cleanUrl;
      existing.lastSyncedAt = nowIso;
    } else {
      client.driveSyncFolders.unshift({ folderId: folderMatch[1], url: cleanUrl, processingMode: mode, notes: String(notes || '').slice(0, 200), addedAt: nowIso, lastSyncedAt: nowIso });
      client.driveSyncFolders = client.driveSyncFolders.slice(0, 10);
    }
    try {
      const html = await fetch(`https://drive.google.com/drive/folders/${folderMatch[1]}`).then(r => r.text());
      const matches = [...html.matchAll(/\["([a-zA-Z0-9_-]{25,45})"/g)].map(m => m[1]);
      for (const id of new Set(matches)) {
        if (id !== folderMatch[1] && !existingIds.has(id) && !isUploadSourceKeyDeleted(client, `drive:${id}`) && fileIds.length < 15) fileIds.push(id);
      }
    } catch {}
  } else if (fileMatch && !existingIds.has(fileMatch[1]) && !isUploadSourceKeyDeleted(client, `drive:${fileMatch[1]}`)) {
    fileIds.push(fileMatch[1]);
  }

  const imported = [];
  for (const fid of fileIds) {
    const item = {
      id: generateId('up'),
      driveFileId: fid,
      driveFolderId: folderMatch ? folderMatch[1] : null,
      filename: `drive_${fid.slice(0, 8)}.jpg`,
      url: `https://lh3.googleusercontent.com/d/${fid}=w1600`,
      provider: 'google-drive',
      source: 'google_drive',
      type: 'image',
      targetFormat: 'photo_bank',
      processingMode: mode,
      notes: notes || 'Sincronizado desde carpeta de Google Drive',
      status: 'pending',
      usageCount: 0,
      reusable: true,
      usedInPostIds: [],
      uploadedAt: nowIso
    };
    client.uploads.unshift(item);
    imported.push(item);
  }

  db.notifications = Array.isArray(db.notifications) ? db.notifications : [];
  db.notifications.unshift({
    id: generateId('notif'),
    clientId: client.id,
    clientName: client.businessName,
    type: 'new_upload',
    message: imported.length > 0
      ? `${client.businessName} vinculó Google Drive e importó ${imported.length} archivo(s).`
      : `${client.businessName} vinculó una carpeta de Google Drive para sincronización automática.`,
    read: false,
    createdAt: nowIso
  });
  await saveDB(db);
  return imported;
}

async function importGooglePhotosAlbum(db, client, photosUrl, { targetFormat = 'photo_bank', notes = '', processingMode = 'edit', albumName = '' } = {}) {
  const cleanUrl = String(photosUrl || '').trim();
  // Solo hosts reales de Google Photos (evita que el servidor pida URLs internas o ajenas)
  const PHOTOS_HOSTS = /^(photos\.app\.goo\.gl|photos\.google\.com|goo\.gl)$/i;
  let parsedUrl = null;
  try { parsedUrl = new URL(cleanUrl); } catch {}
  if (!parsedUrl || parsedUrl.protocol !== 'https:' || !PHOTOS_HOSTS.test(parsedUrl.hostname)) {
    throw new Error('Link inválido. Pegá un enlace compartido de Google Photos (photos.app.goo.gl/... o photos.google.com/share/...).');
  }

  // Seguir redirecciones a mano y solo hacia dominios de Google
  let resp = null;
  let nextUrl = parsedUrl.href;
  for (let hop = 0; hop < 5; hop++) {
    resp = await fetch(nextUrl, {
      redirect: 'manual',
      signal: AbortSignal.timeout(20_000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8'
      }
    });
    if (resp.status < 300 || resp.status >= 400) break;
    const loc = resp.headers.get('location');
    let target = null;
    try { target = new URL(loc || '', nextUrl); } catch {}
    if (!target || target.protocol !== 'https:' || !/(^|\.)(google\.com|goo\.gl|googleusercontent\.com)$/i.test(target.hostname)) {
      throw new Error('El link de Google Photos redirige a un sitio no permitido.');
    }
    nextUrl = target.href;
  }
  if (!resp.ok) {
    throw new Error(`No se pudo abrir el álbum de Google Photos (HTTP ${resp.status}). Verificá que sea público.`);
  }
  const html = await resp.text();
  // Cada elemento con su tipo (foto o video); si Google cambia el formato, fallback estricto solo /pw/ (evita íconos de perfil).
  const albumItems = parseGooglePhotosAlbum(html);
  const typeByBase = new Map(albumItems.map(it => [it.base, it.type]));
  let baseUrls = [...new Set(albumItems.map(it => it.base))];
  if (baseUrls.length === 0) {
    const googlePhotoMatches = html
      .replaceAll('\\/', '/')
      .match(/https:\/\/lh[3-6]\.googleusercontent\.com\/pw\/[A-Za-z0-9_-]+/g) || [];
    baseUrls = [...new Set(googlePhotoMatches.map(url => url.replace(/=.*$/, '')))];
  }
  if (baseUrls.length === 0) {
    throw new Error('No se encontraron fotos en ese enlace. Asegurate de que el álbum compartido sea público y tenga fotos.');
  }

  const nowIso = new Date().toISOString();
  const validFormat = ['feed', 'story', 'reel', 'logo_business', 'photo_bank'].includes(targetFormat) ? targetFormat : 'photo_bank';
  const mode = processingMode === 'as_is' ? 'as_is' : 'edit';
  client.uploads = Array.isArray(client.uploads) ? client.uploads : [];
  client.googlePhotosSyncAlbums = Array.isArray(client.googlePhotosSyncAlbums) ? client.googlePhotosSyncAlbums : [];

  const existingAlbum = client.googlePhotosSyncAlbums.find(a => a.url === cleanUrl);
  const existingForAlbum = client.uploads.find(u => u.googlePhotosAlbumUrl === cleanUrl && u.bankFolderId);
  const parsedTitle = parseGooglePhotosAlbumTitle(html);
  const explicitAlbumName = String(albumName || '').trim().slice(0, 80);
  const rawNotes = String(notes || '').trim();
  const cleanNotes = /^importado desde\s+(álbum de\s+|album de\s+)?google photos\b/i.test(rawNotes) ? '' : rawNotes;
  const resolvedFolderId = existingAlbum?.folderId || existingForAlbum?.bankFolderId || googlePhotosAlbumFolderId(cleanUrl);
  const resolvedAlbumName = (
    explicitAlbumName ||
    parsedTitle ||
    existingAlbum?.albumName ||
    existingForAlbum?.bankFolderName ||
    cleanNotes ||
    'Álbum Google Photos'
  ).slice(0, 80);

  const existingByKey = new Map();
  for (const u of client.uploads) {
    if (!u || u.status === 'trashed') continue;
    const k = mediaDedupeKey(u);
    if (!k) continue;
    if (!existingByKey.has(k)) existingByKey.set(k, []);
    existingByKey.get(k).push(u);
  }
  const { usedIds, usedKeys } = collectUsedMediaRefs(client);

  if (validFormat === 'photo_bank') {
    const hasRealName = Boolean(resolvedAlbumName && resolvedAlbumName !== 'Álbum Google Photos');
    for (const u of client.uploads) {
      if (u.googlePhotosAlbumUrl !== cleanUrl || (u.targetFormat || 'feed') !== 'photo_bank') continue;
      if (!u.bankFolderId) u.bankFolderId = resolvedFolderId;
      if (!u.bankFolderName || explicitAlbumName || (hasRealName && u.bankFolderName === 'Álbum Google Photos')) {
        u.bankFolderName = resolvedAlbumName;
      }
    }
  }

  const imported = [];
  let duplicatesCount = 0;
  let alreadyUsedCount = 0;
  const duplicateAlbumNamesSet = new Set();
  const seenInThisRun = new Set();
  for (const baseUrl of baseUrls) {
    const dedupeKey = mediaDedupeKey(baseUrl);
    if (!dedupeKey || seenInThisRun.has(dedupeKey)) {
      if (dedupeKey) duplicatesCount++;
      continue;
    }
    seenInThisRun.add(dedupeKey);
    const existingMatches = existingByKey.get(dedupeKey) || [];
    if (existingMatches.length > 0) {
      const otherAlbumMatch = existingMatches.find(u => u.googlePhotosAlbumUrl !== cleanUrl);
      if (otherAlbumMatch || existingMatches.length > 1) {
        duplicatesCount++;
        for (const m of existingMatches) {
          if (m.googlePhotosAlbumUrl !== cleanUrl) {
            duplicateAlbumNamesSet.add(m.bankFolderName || (m.googlePhotosAlbumUrl ? 'Otro álbum' : 'Galería'));
          }
        }
      }
      if (usedKeys.has(dedupeKey) || existingMatches.some(m => usedIds.has(String(m.id || '')))) {
        alreadyUsedCount++;
      }
      continue;
    }
    if (usedKeys.has(dedupeKey)) alreadyUsedCount++;
    const photoId = baseUrl.split('/').pop() || generateId('gp');
    if (isUploadSourceKeyDeleted(client, `gp:${photoId}`)) continue;
    const mediaType = typeByBase.get(baseUrl) === 'video' ? 'video' : 'image';
    const item = {
      id: generateId('up'),
      googlePhotosId: photoId,
      googlePhotosAlbumUrl: cleanUrl,
      ...(validFormat === 'photo_bank' ? { bankFolderId: resolvedFolderId, bankFolderName: resolvedAlbumName } : {}),
      filename: `gphotos_${photoId.slice(0, 10)}.${mediaType === 'video' ? 'mp4' : 'jpg'}`,
      url: googlePhotosMediaUrl(baseUrl, mediaType),
      provider: 'google-photos',
      source: 'google_photos',
      type: mediaType,
      targetFormat: validFormat,
      processingMode: mode,
      notes: String(notes || 'Importado desde álbum de Google Photos').slice(0, 500),
      status: 'pending',
      usageCount: 0,
      reusable: validFormat !== 'photo_bank',
      usedInPostIds: [],
      uploadedAt: nowIso
    };
    client.uploads.unshift(item);
    existingByKey.set(dedupeKey, [item]);
    imported.push(item);
  }
  const duplicateAlbumNames = [...duplicateAlbumNamesSet].slice(0, 8);
  // Lo ya importado como foto chica (o como captura de un video) pasa a su versión buena
  if (albumItems.length) repairGooglePhotosItems(client, albumItems);

  if (Array.isArray(client.googlePhotosSyncDisabledUrls)) {
    client.googlePhotosSyncDisabledUrls = client.googlePhotosSyncDisabledUrls.filter(u => u !== cleanUrl);
  }
  if (existingAlbum) {
    existingAlbum.lastSyncedAt = nowIso;
    existingAlbum.lastCount = imported.length;
    existingAlbum.totalFound = baseUrls.length;
    existingAlbum.folderId = resolvedFolderId;
    existingAlbum.albumName = resolvedAlbumName;
    delete existingAlbum.lastError;
    if (targetFormat && ['feed', 'story', 'reel', 'logo_business', 'photo_bank'].includes(targetFormat)) {
      existingAlbum.targetFormat = validFormat;
    }
    if (notes) existingAlbum.notes = String(notes).slice(0, 500);
    existingAlbum.processingMode = mode;
  } else {
    client.googlePhotosSyncAlbums.unshift({
      url: cleanUrl,
      folderId: resolvedFolderId,
      albumName: resolvedAlbumName,
      targetFormat: validFormat,
      notes: String(notes || '').slice(0, 500),
      processingMode: mode,
      addedAt: nowIso,
      lastSyncedAt: nowIso,
      lastCount: imported.length,
      totalFound: baseUrls.length
    });
    if (client.googlePhotosSyncAlbums.length > 10) client.googlePhotosSyncAlbums = client.googlePhotosSyncAlbums.slice(0, 10);
  }

  if (imported.length > 0) {
    db.notifications = Array.isArray(db.notifications) ? db.notifications : [];
    db.notifications.unshift({
      id: generateId('notif'),
      clientId: client.id,
      clientName: client.businessName,
      type: 'new_upload',
      message: `${client.businessName} importó ${imported.length} foto(s) desde "${resolvedAlbumName}" (Google Photos).`,
      read: false,
      createdAt: nowIso
    });
  }
  await saveDB(db);

  return { imported, totalFound: baseUrls.length, albumName: resolvedAlbumName, folderId: resolvedFolderId, duplicatesCount, alreadyUsedCount, duplicateAlbumNames };
}

async function runGooglePhotosSyncForClient(db, client) {
  client.googlePhotosSyncAlbums = Array.isArray(client.googlePhotosSyncAlbums) ? client.googlePhotosSyncAlbums : [];
  const disabled = new Set(Array.isArray(client.googlePhotosSyncDisabledUrls) ? client.googlePhotosSyncDisabledUrls : []);
  const known = new Set(client.googlePhotosSyncAlbums.map(a => a.url));
  for (const u of client.uploads || []) {
    if (u.googlePhotosAlbumUrl && !known.has(u.googlePhotosAlbumUrl) && !disabled.has(u.googlePhotosAlbumUrl)) {
      known.add(u.googlePhotosAlbumUrl);
      client.googlePhotosSyncAlbums.push({
        url: u.googlePhotosAlbumUrl,
        folderId: u.bankFolderId || googlePhotosAlbumFolderId(u.googlePhotosAlbumUrl),
        albumName: u.bankFolderName || '',
        targetFormat: u.targetFormat || 'photo_bank',
        notes: u.notes || '',
        processingMode: u.processingMode || 'edit',
        addedAt: u.uploadedAt || new Date().toISOString(),
        lastSyncedAt: null
      });
    }
  }
  let importedCount = 0;
  for (const album of client.googlePhotosSyncAlbums.slice(0, 10)) {
    try {
      const { imported } = await importGooglePhotosAlbum(db, client, album.url, {
        targetFormat: album.targetFormat || 'photo_bank',
        notes: album.notes || '',
        processingMode: album.processingMode || 'edit',
        albumName: album.albumName && album.albumName !== 'Álbum Google Photos' ? album.albumName : ''
      });
      importedCount += imported.length;
    } catch (err) {
      album.lastError = err.message;
      album.lastSyncedAt = new Date().toISOString();
    }
  }
  await saveDB(db);
  return { importedCount, albums: client.googlePhotosSyncAlbums };
}

app.post('/api/agency/client/import-drive', async (req, res) => {
  try {
    const token = getClientTokenFromReq(req);
    const db = await readDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const rawUrl = String(req.body?.driveUrl || '').trim();
    if (/(photos\.app\.goo\.gl|photos\.google\.com)/i.test(rawUrl)) {
      const { imported, totalFound, albumName, folderId, duplicatesCount, alreadyUsedCount, duplicateAlbumNames } = await importGooglePhotosAlbum(db, client, rawUrl, {
        targetFormat: req.body?.targetFormat,
        notes: req.body?.notes,
        processingMode: req.body?.processingMode,
        albumName: req.body?.albumName
      });
      return res.json({ success: true, count: imported.length, totalFound, albumName, folderId, duplicatesCount, alreadyUsedCount, duplicateAlbumNames, provider: 'google-photos', driveSyncFolders: client.driveSyncFolders || [] });
    }
    const imported = await handleVercelDriveFolderLink(db, client, rawUrl, req.body?.notes, req.body?.processingMode);
    res.json({ success: true, imported, count: imported.length, driveSyncFolders: client.driveSyncFolders || [] });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/agency/client/import-google-photos', async (req, res) => {
  try {
    const token = getClientTokenFromReq(req);
    const db = await readDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const { imported, totalFound, albumName, folderId, duplicatesCount, alreadyUsedCount, duplicateAlbumNames } = await importGooglePhotosAlbum(db, client, req.body?.photosUrl || req.body?.url, {
      targetFormat: req.body?.targetFormat,
      notes: req.body?.notes,
      processingMode: req.body?.processingMode,
      albumName: req.body?.albumName
    });
    res.json({ success: true, count: imported.length, totalFound, albumName, folderId, duplicatesCount, alreadyUsedCount, duplicateAlbumNames });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/agency/client/drive-sync/run', async (req, res) => {
  try {
    const token = getClientTokenFromReq(req);
    const db = await readDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    let importedCount = 0;
    for (const f of client.driveSyncFolders || []) {
      const added = await handleVercelDriveFolderLink(db, client, f.url, f.notes, f.processingMode);
      importedCount += added.length;
    }
    res.json({ success: true, importedCount, driveSyncFolders: client.driveSyncFolders || [], client: sanitizeClientForPublic(client) });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/agency/client/drive-sync/:folderId', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const client = db.clients.find(c => c.token === token);
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
  client.driveSyncFolders = (client.driveSyncFolders || []).filter(f => f.folderId !== req.params.folderId);
  await saveDB(db);
  res.json({ success: true, driveSyncFolders: client.driveSyncFolders, client: sanitizeClientForPublic(client) });
});

app.post('/api/agency/admin/clients/:id/drive-sync', async (req, res) => {
  try {
    const db = await readDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    let importedCount = 0;
    for (const f of client.driveSyncFolders || []) {
      const added = await handleVercelDriveFolderLink(db, client, f.url, f.notes, f.processingMode);
      importedCount += added.length;
    }
    res.json({ success: true, importedCount, driveSyncFolders: client.driveSyncFolders || [], client: sanitizeClientForPublic(client) });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/agency/client/google-photos-sync/run', async (req, res) => {
  try {
    const token = getClientTokenFromReq(req);
    const db = await readDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const { importedCount, albums } = await runGooglePhotosSyncForClient(db, client);
    res.json({ success: true, importedCount, googlePhotosSyncAlbums: albums, client: sanitizeClientForPublic(client) });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/agency/client/google-photos-sync', async (req, res) => {
  const token = getClientTokenFromReq(req);
  const db = await readDB();
  const client = db.clients.find(c => c.token === token);
  if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
  const targetUrl = String(req.body?.url || req.query?.url || '').trim();
  client.googlePhotosSyncAlbums = (client.googlePhotosSyncAlbums || []).filter(a => a.url !== targetUrl);
  if (targetUrl) {
    client.googlePhotosSyncDisabledUrls = [...new Set([...(client.googlePhotosSyncDisabledUrls || []), targetUrl])];
  }
  await saveDB(db);
  res.json({ success: true, googlePhotosSyncAlbums: client.googlePhotosSyncAlbums, client: sanitizeClientForPublic(client) });
});

app.post('/api/agency/admin/clients/:id/google-photos-sync', async (req, res) => {
  try {
    const db = await readDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const { importedCount, albums } = await runGooglePhotosSyncForClient(db, client);
    res.json({ success: true, importedCount, googlePhotosSyncAlbums: albums, client: sanitizeClientForPublic(client) });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/agency/admin/clients/:id/google-photos-sync', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  const targetUrl = String(req.body?.url || req.query?.url || '').trim();
  client.googlePhotosSyncAlbums = (client.googlePhotosSyncAlbums || []).filter(a => a.url !== targetUrl);
  if (targetUrl) {
    client.googlePhotosSyncDisabledUrls = [...new Set([...(client.googlePhotosSyncDisabledUrls || []), targetUrl])];
  }
  await saveDB(db);
  res.json({ success: true, googlePhotosSyncAlbums: client.googlePhotosSyncAlbums, client: sanitizeClientForPublic(client) });
});

app.post('/api/agency/admin/clients/:id/import-google-photos', async (req, res) => {
  try {
    const db = await readDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const { imported, totalFound, albumName, folderId, duplicatesCount, alreadyUsedCount, duplicateAlbumNames } = await importGooglePhotosAlbum(db, client, req.body?.photosUrl || req.body?.url, {
      targetFormat: req.body?.targetFormat,
      notes: req.body?.notes,
      processingMode: req.body?.processingMode,
      albumName: req.body?.albumName
    });
    res.json({ success: true, count: imported.length, totalFound, albumName, folderId, duplicatesCount, alreadyUsedCount, duplicateAlbumNames });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Elimina de forma segura las fotos duplicadas de un álbum (conserva siempre al menos 1 copia y lo ya usado).
app.post('/api/agency/admin/clients/:id/uploads/remove-duplicates', async (req, res) => {
  try {
    const db = await readDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const idsToDelete = findSafeDuplicateUploadIds(client, {
      albumUrl: String(req.body?.albumUrl || '').trim(),
      folderId: String(req.body?.folderId || '').trim()
    });
    if (!idsToDelete.length) {
      return res.json({ success: true, removedCount: 0, message: 'No hay copias duplicadas sin usar para eliminar en este álbum.' });
    }
    const delSet = new Set(idsToDelete);
    const removed = (client.uploads || []).filter(u => delSet.has(String(u?.id || '')));
    client.uploads = (client.uploads || []).filter(u => !delSet.has(String(u?.id || '')));
    recordUploadTombstones(client, removed, { recordSourceKeys: false });
    await saveDB(db);
    res.json({ success: true, removedCount: idsToDelete.length });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/agency/client/uploads/remove-duplicates', async (req, res) => {
  try {
    const token = getClientTokenFromReq(req);
    const db = await readDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const idsToDelete = findSafeDuplicateUploadIds(client, {
      albumUrl: String(req.body?.albumUrl || '').trim(),
      folderId: String(req.body?.folderId || '').trim()
    });
    if (!idsToDelete.length) {
      return res.json({ success: true, removedCount: 0, message: 'No hay copias duplicadas sin usar para eliminar en este álbum.' });
    }
    const delSet = new Set(idsToDelete);
    const removed = (client.uploads || []).filter(u => delSet.has(String(u?.id || '')));
    client.uploads = (client.uploads || []).filter(u => !delSet.has(String(u?.id || '')));
    recordUploadTombstones(client, removed, { recordSourceKeys: false });
    await saveDB(db);
    res.json({ success: true, removedCount: idsToDelete.length });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/agency/admin/clients/:id/uploads/group', async (req, res) => {
  try {
    const db = await readDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const ids = Array.isArray(req.body?.uploadIds) ? req.body.uploadIds.filter(Boolean) : [];
    if (ids.length < 2) return res.status(400).json({ success: false, error: 'Seleccioná al menos 2 fotos para crear un carrusel.' });
    if (ids.length > 20) return res.status(400).json({ success: false, error: 'Instagram permite como máximo 20 fotos por carrusel.' });

    const matched = (client.uploads || []).filter(u => ids.includes(u.id));
    if (matched.length < 2) return res.status(404).json({ success: false, error: 'Archivos no encontrados.' });

    const gid = generateId('grp');
    const cleanName = String(req.body?.groupName || `Carrusel ${matched.length} fotos`).trim().slice(0, 80) || `Carrusel ${matched.length} fotos`;
    for (const u of matched) {
      u.groupId = gid;
      u.groupName = cleanName;
      if (req.body?.targetFormat && ['feed', 'story', 'reel', 'logo_business', 'photo_bank'].includes(req.body.targetFormat)) {
        u.targetFormat = req.body.targetFormat;
      }
    }
    await saveDB(db);
    res.json({ success: true, groupId: gid, groupName: cleanName, count: matched.length, client: sanitizeClientForPublic(client) });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.put('/api/agency/admin/clients/:id/uploads/group/:groupId', async (req, res) => {
  try {
    const db = await readDB();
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
    if (existing.length + addIds.filter(id => !existing.some(u => u.id === id)).length > 20) throw new Error('Instagram permite como máximo 20 fotos por carrusel.');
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

    await saveDB(db);
    const count = uploads.filter(u => u.groupId === gid).length;
    res.json({ success: true, groupId: gid, groupName: nextName, count, client: sanitizeClientForPublic(client) });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Sync endpoint for Local PC <-> Vercel Cloud
app.get('/api/agency/sync/export', async (req, res) => {
  const db = await readDB();
  const syncDb = stripDbForSync(db);
  const hash = computeSyncHash(db);
  const etag = `"${hash}"`;
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', 'private, no-cache');
  const since = String(req.query?.since || '').trim();
  const ifNoneMatch = String(req.headers['if-none-match'] || '').trim();
  if ((since && since === hash) || (ifNoneMatch && ifNoneMatch === etag)) {
    return res.json({ success: true, unchanged: true, hash });
  }
  // Vercel corta respuestas de más de 4,5 MB y la base ya anda por ese tamaño: se manda comprimida (el navegador la abre solo)
  const body = JSON.stringify({ success: true, hash, db: syncDb });
  if (/\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))) {
    const { gzipSync } = await import('node:zlib');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
    return res.end(gzipSync(Buffer.from(body)));
  }
  res.type('application/json').send(body);
});

// Pixabay + Pexels (APIs oficiales): fotos, ilustraciones, vectores y videos libres
app.get('/api/agency/admin/pixabay/search', async (req, res) => {
  try {
    const out = await searchStock({ q: req.query.q, kind: req.query.kind, page: req.query.page, orientation: req.query.orientation, lang: req.query.lang, provider: req.query.provider || 'all', key: pixabayKey(), pexels: pexelsKey() });
    if (!out.ok) return res.status(out.status || 500).json({ success: false, error: out.error });
    res.json({ success: true, ...out });
  } catch (err) {
    res.status(502).json({ success: false, error: err.message });
  }
});
// En Vercel la respuesta no puede pasar de ~4,5 MB: sirve para imágenes y audios cortos.
app.get('/api/agency/admin/pixabay/file', async (req, res) => {
  if (!isAllowedPixabayFile(req.query.url)) return res.status(400).json({ success: false, error: 'Solo se pueden descargar archivos de Pixabay o Pexels.' });
  try {
    const r = await fetch(String(req.query.url), { headers: { 'user-agent': 'Mozilla/5.0 KarenStudio' }, signal: AbortSignal.timeout(60_000) });
    if (!r.ok) return res.status(502).json({ success: false, error: `Pixabay respondió ${r.status}` });
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 4.3 * 1024 * 1024) return res.status(413).json({ success: false, error: 'Archivo grande: abrí el puente local para descargarlo.' });
    res.setHeader('content-type', r.headers.get('content-type') || 'application/octet-stream');
    res.send(buf);
  } catch (err) {
    res.status(502).json({ success: false, error: err.message });
  }
});

// Álbum de Google Fotos para la Fábrica: solo lista las fotos (no las guarda en el material del cliente)
app.get('/api/agency/admin/google-photos/album', async (req, res) => {
  try {
    const out = await readGooglePhotosAlbum(req.query.url);
    res.json({ success: true, ...out });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Biblioteca de la Fábrica (plantillas editadas/creadas/bloqueadas + guiones propios)
app.get('/api/agency/admin/factory-library', async (req, res) => {
  const db = await readDB();
  res.json({ success: true, library: db.factoryLibrary || null, stats: libraryStats(db.factoryLibrary) });
});
app.put('/api/agency/admin/factory-library', async (req, res) => {
  const lib = req.body?.library;
  if (!lib || typeof lib !== 'object') return res.status(400).json({ success: false, error: 'Biblioteca inválida' });
  const db = await readDB();
  db.factoryLibrary = mergeFactoryLibraries(db.factoryLibrary, lib);
  await saveDB(db);
  res.json({ success: true, updatedAt: db.factoryLibrary.updatedAt, stats: libraryStats(db.factoryLibrary), library: db.factoryLibrary });
});
app.post('/api/agency/admin/factory-library/scripts', async (req, res) => {
  const { listId, label, source, items } = req.body || {};
  if (!Array.isArray(items) || !items.length) {
    return res.status(400).json({ success: false, error: 'Faltan guiones válidos para guardar en la base de datos.' });
  }
  const db = await readDB();
  const out = appendScriptsToLibrary(db.factoryLibrary, { listId, label, source: source || 'csv', items });
  db.factoryLibrary = out.library;
  await saveDB(db);
  res.json({
    success: true,
    listId: out.listId,
    label: out.label,
    addedCount: out.addedCount,
    updatedCount: out.updatedCount,
    duplicateCount: out.duplicateCount,
    totalCustomScripts: out.customScriptsCount,
    totalLists: out.customListsCount,
    updatedAt: out.updatedAt,
    library: out.library
  });
});
app.delete('/api/agency/admin/factory-library/lists/:listId', async (req, res) => {
  const db = await readDB();
  const out = deleteListFromLibrary(db.factoryLibrary, req.params.listId);
  db.factoryLibrary = out.library;
  await saveDB(db);
  res.json({ success: true, removed: out.removed, totalCustomScripts: out.customScriptsCount, totalLists: out.customListsCount, updatedAt: out.updatedAt });
});

app.delete('/api/agency/admin/clients/:id', async (req, res) => {
  const db = await readDB();
  const client = (db.clients || []).find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
  db.clients = db.clients.filter(c => c.id !== client.id);
  db.deletedClientIds = [...new Set([...(db.deletedClientIds || []), client.id])];
  if (db.settings?.agencyAccountClientId === client.id) db.settings.agencyAccountClientId = '';
  await saveDB(db);
  res.json({ success: true, deletedId: client.id, message: `Cuenta @${client.igHandle || client.businessName} eliminada.` });
});

app.post('/api/agency/sync/import', async (req, res) => {
  if (!req.body?.db || !Array.isArray(req.body.db.clients)) {
    return res.status(400).json({ success: false, error: 'Invalid sync payload' });
  }
  const existing = await readDB();
  const existingMap = new Map((existing.clients || []).map(c => [c.id, c]));
  const incoming = req.body.db;
  // Clientes eliminados: nunca vuelven por sincronización
  const deletedIds = new Set([...(existing.deletedClientIds || []), ...(incoming.deletedClientIds || [])]);
  incoming.deletedClientIds = [...deletedIds];
  incoming.clients = incoming.clients.filter(c => !deletedIds.has(c.id)).map(c => {
    const prev = existingMap.get(c.id);
    const prevTs = prev?.nicheDossier?.updatedAt || '';
    const incTs = c.nicheDossier?.updatedAt || '';
    const keptDossier = (!incTs && prev?.nicheDossier) || (prevTs > incTs) ? prev.nicheDossier : (c.nicheDossier || prev?.nicheDossier || null);
    const metaTs = (m) => {
      const raw = m?.connectedAt || m?.refreshedAt || m?.updatedAt;
      return raw ? (Date.parse(raw) || 0) : 0;
    };
    const discAt = [prev?.metaInstagramDisconnectedAt, c.metaInstagramDisconnectedAt].filter(Boolean).sort().pop() || '';
    const discTs = discAt ? (Date.parse(discAt) || 0) : 0;
    const metaCandidates = [prev?.metaInstagram, c.metaInstagram].filter(m => m?.accessToken && (discTs === 0 || metaTs(m) >= discTs));
    const keptMeta = metaCandidates.sort((a, b) => metaTs(b) - metaTs(a))[0] || (c.metaInstagram || prev?.metaInstagram || null);
    const metaExplicitlyDisconnected = discTs > 0 && metaCandidates.length === 0;
    const socTs = (x) => Date.parse(x?.socialAccountsUpdatedAt || 0) || 0;
    const keepPrevSoc = Boolean(prev) && socTs(prev) > socTs(c);
    const socWinner = keepPrevSoc ? prev : c;
    const socUpdatedAt = [prev?.socialAccountsUpdatedAt, c.socialAccountsUpdatedAt].filter(Boolean).sort().pop();
    const merged = {
      ...prev,
      ...c,
      ...(keptDossier ? { nicheDossier: keptDossier } : {}),
      ...(discAt ? { metaInstagramDisconnectedAt: discAt } : {}),
      ...(socUpdatedAt ? {
        igHandle: socWinner.igHandle,
        ...(socWinner.socialAccounts ? { socialAccounts: { ...socWinner.socialAccounts } } : {}),
        ...(socWinner.storyAutoOverlays !== undefined ? { storyAutoOverlays: socWinner.storyAutoOverlays } : {}),
        ...(socWinner.igHandle ? { sessionFile: `instagram_auth_${socWinner.igHandle}.json` } : {}),
        socialAccountsUpdatedAt: socUpdatedAt
      } : {}),
      billing: mergeBilling(prev?.billing, c.billing),
      ...(prev?.ads || c.ads ? { ads: mergeAds(prev?.ads, c.ads) } : {}),
      token: c.token || prev?.token,
      passwordHash: c.passwordHash || prev?.passwordHash
    };
    if (prev && socUpdatedAt && merged.socialAccounts) {
      const pTt = prev.socialAccounts?.tiktok;
      const cTt = c.socialAccounts?.tiktok;
      const bestTt = String(pTt?.checkedAt || '') >= String(cTt?.checkedAt || '') ? pTt : cTt;
      if (bestTt?.checkedAt) {
        merged.socialAccounts.tiktok = { ...(merged.socialAccounts.tiktok || {}), connected: bestTt.connected, checkedAt: bestTt.checkedAt };
      }
    }
    if (metaExplicitlyDisconnected) {
      delete merged.metaInstagram;
      merged.metaInstagramConnected = false;
    } else {
      if (keptMeta) merged.metaInstagram = keptMeta;
      if (keptMeta?.accessToken || prev?.metaInstagramConnected || c.metaInstagramConnected) {
        merged.metaInstagramConnected = true;
      }
    }
    applyPostTombstones(merged, prev);
    applyUploadTombstones(merged, prev);
    return merged;
  });
  // Clientes que solo están en la nube (altas recién hechas) no se pierden: borrar es solo con deletedClientIds
  const incomingIds = new Set(incoming.clients.map(c => c.id));
  for (const c of existing.clients || []) if (c?.id && !incomingIds.has(c.id) && !deletedIds.has(c.id)) incoming.clients.push(c);
  incoming.notifications = mergeNotificationLists(existing.notifications, incoming.notifications, 80);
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
  // Qué PC hace cada tarea (pc-fleet.mjs): gana la elección más nueva y la señal de vida más nueva de cada PC
  const mergedFleet = mergePcFleet(existing.pcFleet, incoming.pcFleet);
  if (mergedFleet) incomingRest.pcFleet = mergedFleet;
  const finalDb = { ...existing, ...incomingRest, factoryLibrary: mergedFactoryLib };
  await saveDB(finalDb);
  res.json({ success: true, clientsCount: incoming.clients.length, hash: computeSyncHash(finalDb) });
});

// ==========================================
// FÁBRICA DE REELS (Vercel Cloud Endpoints)
// ==========================================
function getClientProfileSlugVercel(client) {
  const raw = String(client?.igHandle || client?.businessName || client?.id || 'perfil')
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return raw || 'perfil';
}

const handleVercelFactoryStatus = (req, res) => {
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.GOOGLE_AI_API_KEY || '';
  res.json({ success: true, geminiReady: Boolean(key), chatgptReady: true, model: 'gemini-2.5-flash' });
};

const handleVercelFactoryIdeas = async (req, res) => {
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.GOOGLE_AI_API_KEY || '';
  const openAiKey = process.env.OPENAI_API_KEY || '';
  const topicId = String(req.body?.topic || 'marketing');
  const providerPref = ['gemini', 'chatgpt'].includes(String(req.body?.provider || '').toLowerCase()) ? String(req.body.provider).toLowerCase() : 'auto';
  const ksMode = Boolean(req.body?.ksMode) || topicId === 'ks-disenos';
  const count = Math.max(1, Math.min(25, Math.trunc(Number(req.body?.count) || 10)));
  const brief = String(req.body?.brief || '').trim().slice(0, 260);
  const customTopic = String(req.body?.customTopic || '').trim().slice(0, 120);
  const clientId = String(req.body?.clientId || '').trim();
  const platform = String(req.body?.platform || 'instagram').trim();

  let db = null;
  try { db = await readDB(); } catch {}
  const client = (clientId && db?.clients) ? db.clients.find(c => c.id === clientId) || null : null;
  const resolvedTopicId = client && (!topicId || topicId === 'marketing') ? resolveReelTopic(client) : topicId;
  const hour = new Date().getHours();
  const greetingSlot = hour >= 5 && hour < 13 ? 'Buenos días (mañana)' : hour >= 13 && hour < 20 ? 'Buenas tardes (tarde)' : 'Buenas noches (noche)';
  const topic = customTopic
    || (resolvedTopicId === 'all'
      ? 'Marketing, negocios, productividad, creadores, estética, gastronomía, fitness, salud, servicios y tendencias actuales'
      : resolvedTopicId === 'saludo-hora'
        ? `Guiones de ${greetingSlot} cercanos, energéticos e interactivos para iniciar conversación con la audiencia`
        : (REEL_TOPICS[resolvedTopicId]
          || String(req.body?.listLabel || '').replace(/🤖|📂|\bIA\b|KS\+|·/g, ' ').replace(/\s+/g, ' ').trim()
          || resolvedTopicId));

  const existingHooks = extractExistingHooks(db?.factoryLibrary, resolvedTopicId, 25);
  const prompt = buildReelScriptPrompt({
    count,
    topicLabel: topic,
    brief,
    client,
    ksMode,
    greeting: (resolvedTopicId === 'saludo-hora' || String(resolvedTopicId).startsWith('buen')) ? greetingSlot : '',
    existingHooks,
    platform,
    targetDuration: String(req.body?.targetDuration || 'medio'),
    preferredContentTypes: Array.isArray(req.body?.preferredContentTypes) ? req.body.preferredContentTypes : [],
    learnedHints: typeof req.body?.learnedHints === 'string' ? req.body.learnedHints.slice(0, 700) : ''
  });

  const tryChatGPT = async () => {
    const out = await callChatGPTForIdeas({ prompt, openAiKey, geminiKey: key });
    const ideas = parseReelScripts(out.text, count, topic, { ksMode, verifiedFacts: client?.nicheDossier?.verifiedFacts || [] });
    if (!ideas.length) throw new Error('ChatGPT no devolvió ideas completas.');
    return { model: out.model, provider: out.provider, ideas };
  };
  try {
    let out;
    if (providerPref === 'chatgpt') {
      try { out = await tryChatGPT(); } catch {
        const fb = fallbackReelScripts(client || { niche: topic }, count);
        if (!fb.length) throw new Error('No se pudieron generar guiones.');
        out = { model: 'offline', provider: 'Banco Studio KS (respaldo)', fallbackUsed: true, ideas: fb };
      }
    } else {
      try {
        const aiRes = await callStudioAiJson({
          prompt,
          expectArray: true,
          temperature: 0.9,
          maxOutputTokens: 16384,
          geminiKey: key,
          openAiKey: providerPref === 'gemini' ? '' : openAiKey
        });
        const ideas = parseReelScripts(aiRes.text, count, topic, { ksMode, verifiedFacts: client?.nicheDossier?.verifiedFacts || [] });
        if (!ideas.length) throw new Error(`${aiRes.provider} no devolvió ideas completas.`);
        out = { model: aiRes.model, provider: aiRes.provider, fallbackUsed: aiRes.fallbackUsed, ideas };
      } catch {
        const fb = fallbackReelScripts(client || { niche: topic }, count);
        if (fb.length) out = { model: 'offline', provider: 'Banco Studio KS (respaldo)', fallbackUsed: true, ideas: fb };
        else throw new Error('No se pudieron generar guiones.');
      }
    }
    // Segunda pasada: los guiones de IA que el juez rechaza se reescriben con un modelo mejor (si mejora, se reemplaza).
    // En la nube va acotada (3 guiones, 40 s) para no pasarse del tiempo de la función.
    if (out.model !== 'offline' && Array.isArray(out.ideas) && out.ideas.length) {
      const pol = await polishReelScripts(out.ideas, {
        client, topic, geminiKey: key, openAiKey, max: 3, timeoutMs: 40_000, verifiedFacts: client?.nicheDossier?.verifiedFacts || []
      });
      out = { ...out, ideas: pol.scripts, polished: pol.polished };
    }

    let dbSaved = { saved: false };
    const isAdmin = isValidAdminToken(getClientTokenFromReq(req));
    if (req.body?.saveToDb !== false && isAdmin && db && Array.isArray(out.ideas) && out.ideas.length) {
      try {
        const cleanSlug = String(resolvedTopicId).replace(/[^a-z0-9-]/gi, '').slice(0, 26) || 'variados';
        const listId = String(req.body?.listId || `ia-${ksMode ? 'ks-' : ''}${cleanSlug}`);
        const themeTitle = REEL_TOPICS[resolvedTopicId] || resolvedTopicId;
        const label = String(req.body?.listLabel || `🤖 IA${ksMode ? ' KS+' : ''} · ${String(themeTitle).split('(')[0].trim().slice(0, 48)}`);
        const saved = appendScriptsToLibrary(db.factoryLibrary, { listId, label, source: 'ai', items: out.ideas });
        db.factoryLibrary = saved.library;
        await saveDB(db);
        dbSaved = {
          saved: true,
          listId: saved.listId,
          label: saved.label,
          addedCount: saved.addedCount,
          updatedCount: saved.updatedCount,
          duplicateCount: saved.duplicateCount,
          totalCustomScripts: saved.customScriptsCount
        };
      } catch (e) {
        dbSaved = { saved: false, error: e.message };
      }
    }
    res.json({ success: true, ...out, dbSaved });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};

// La IA gasta cuota del servidor: solo admin o cliente con sesión, y con límite por IP
async function requireAdminOrClientForAi(req, res, next) {
  const token = getClientTokenFromReq(req);
  if (!isValidAdminToken(token)) {
    const db = await readDB();
    if (!token || !(db.clients || []).some(c => c.token === token)) {
      return res.status(401).json({ success: false, error: 'Iniciá sesión para generar ideas.' });
    }
    if (!checkIpRateLimit(req, res, 'generate-ideas', 30)) return;
  }
  next();
}

app.get('/api/status', handleVercelFactoryStatus);
app.post('/api/generate-ideas', requireAdminOrClientForAi, handleVercelFactoryIdeas);
app.get('/api/fabrica-reels/status', handleVercelFactoryStatus);
app.post('/api/fabrica-reels/generate-ideas', requireAdminOrClientForAi, handleVercelFactoryIdeas);

app.get('/api/agency/admin/clients/:id/reels-factory/videos', async (req, res) => {
  const db = await readDB();
  const client = db.clients.find(c => c.id === req.params.id);
  if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

  const slug = getClientProfileSlugVercel(client);
  const videos = (client.uploads || []).filter(u =>
    u.type === 'video' || /\.(mp4|mov|webm|m4v|avi|mkv)$/i.test(u.filename || u.url || '')
  );
  res.json({
    success: true,
    profileFolder: `cloud/profiles/${slug}/reels`,
    profileSlug: slug,
    videos,
    producedReels: client.producedReels || [],
    diskReels: client.producedReels || []
  });
});

app.get('/api/agency/cloudinary-config', (req, res) => {
  const excludeRaw = String(req.query.exclude || '').trim();
  const excludeClouds = excludeRaw ? excludeRaw.split(',').map(s => s.trim()).filter(Boolean) : [];
  res.json(getPublicCloudinaryConfig(process.env, { excludeClouds }));
});

// Subida del navegador con Cloudinary apagado (KSDirectUpload → direct-upload.js): va al Drive de la agencia.
// Vercel corta los pedidos de más de ~4,5 MB: lo más pesado se sube desde el panel de la PC.
app.post('/api/agency/media/store-raw', express.raw({ type: () => true, limit: '4mb' }), async (req, res) => {
  try {
    const token = getClientTokenFromReq(req);
    let allowed = isValidAdminToken(token);
    if (!allowed && token) {
      const db = await readDB().catch(() => ({ clients: [] }));
      allowed = (db.clients || []).some(c => c.token === token);
    }
    if (!allowed) return res.status(401).json({ success: false, error: 'Se requiere iniciar sesión para subir archivos.' });
    const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!buffer.length) return res.status(400).json({ success: false, error: 'Archivo vacío.' });
    let name = 'archivo';
    try { name = decodeURIComponent(String(req.headers['x-filename'] || 'archivo')); } catch {}
    const mime = String(req.headers['content-type'] || '').split(';')[0].trim();
    const out = await storeBufferInAgencyDrive(buffer, name, /^(image|video|audio)\/[\w.+-]+$|^application\/pdf$/.test(mime) ? mime : '');
    if (!out?.url) return res.status(502).json({ success: false, error: out?.error || 'No se pudo guardar el archivo.' });
    res.json({ success: true, url: out.url, driveFileId: out.driveFileId, bytes: buffer.length, provider: 'google-drive' });
  } catch (err) {
    const tooBig = err?.type === 'entity.too.large' || /too large/i.test(String(err?.message || ''));
    res.status(tooBig ? 413 : 502).json({ success: false, error: tooBig ? 'Desde la nube se suben archivos de hasta 4 MB: lo más pesado subilo desde el panel de la PC.' : (err?.message || 'No se pudo guardar el archivo.') });
  }
});

// Archivos grandes desde la nube: el servidor prepara la subida a la carpeta del espejo (Drive de la agencia) y el
// navegador manda los bytes directo a Google. El Origin va en el pedido inicial para que Google acepte el PUT del navegador.
app.post('/api/agency/media/drive-session', async (req, res) => {
  try {
    const token = getClientTokenFromReq(req);
    const db = await readDB();
    const allowed = isValidAdminToken(token) || Boolean(token && (db.clients || []).some(c => c.token === token));
    if (!allowed) return res.status(401).json({ success: false, error: 'Se requiere iniciar sesión para subir archivos.' });
    const mimeType = String(req.body?.mimeType || '').trim().toLowerCase();
    if (!/^(image|video|audio)\/[\w.+-]+$/.test(mimeType)) return res.status(400).json({ success: false, error: 'Solo fotos, videos o audios.' });
    const size = Number(req.body?.size || 0);
    if (!size || size > 500 * 1024 * 1024) return res.status(400).json({ success: false, error: 'El archivo debe pesar entre 1 byte y 500 MB.' });
    const accessToken = await getAgencyDriveAccessToken(db);
    if (!accessToken) return res.status(409).json({ success: false, error: 'Todavía no conectaste el Google Drive de la agencia.' });
    const before = `${db.settings?.agencyDrive?.mirrorFolderId || ''}|${db.settings?.agencyDrive?.mirrorFolderShared || ''}`;
    const folderId = await ensureMirrorFolder(accessToken, db);
    if (`${folderId}|true` !== before) await saveDB(db);
    const name = `${Date.now()}_${String(req.body?.name || 'archivo').replace(/[\\/]+/g, '_').slice(0, 160)}`;
    const origin = String(req.headers.origin || '').trim();
    const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': mimeType,
        'X-Upload-Content-Length': String(size),
        ...(/^https?:\/\/[\w.:-]+$/.test(origin) ? { Origin: origin } : {})
      },
      body: JSON.stringify({ name, parents: [folderId] })
    });
    const sessionUrl = r.headers.get('location');
    if (!r.ok || !sessionUrl) {
      const d = await r.json().catch(() => ({}));
      return res.status(502).json({ success: false, error: d?.error?.message || 'Google Drive no pudo preparar la subida.' });
    }
    res.json({ success: true, sessionUrl, name });
  } catch (err) {
    res.status(502).json({ success: false, error: err?.message || 'No se pudo preparar la subida a Google Drive.' });
  }
});

app.post('/api/agency/cloudinary-sign', async (req, res) => {
  if (isCloudinaryDisabled(process.env)) return res.status(409).json({ success: false, disabled: true, error: 'Cloudinary está apagado: los archivos se guardan en la PC y en Drive.' });
  const token = getClientTokenFromReq(req);
  const isAdmin = isValidAdminToken(token);
  let isClient = false;
  if (!isAdmin && token) {
    const db = await readDB().catch(() => ({ clients: [] }));
    isClient = (db.clients || []).some(c => c.token === token);
  }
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

function computeNextReelScheduleIso(client, publishNow = false) {
  if (publishNow) return new Date().toISOString();
  const planned = regimeNextSlots(client, 'reel', 1)[0];
  if (planned) return planned;
  const existingFuture = (client.posts || [])
    .filter(p => p.type === 'reel' && p.scheduledAt && (p.status === 'scheduled' || p.status === 'pending_publish' || p.status === 'pending_approval'))
    .map(p => new Date(p.scheduledAt).getTime())
    .filter(ts => Number.isFinite(ts) && ts > Date.now());
  if (!existingFuture.length) {
    return new Date(Date.now() + 15 * 60_000).toISOString();
  }
  const maxTs = Math.max(...existingFuture);
  return new Date(maxTs + 24 * 60 * 60_000).toISOString();
}

function deriveCloudinaryThumbUrl(url) {
  const s = String(url || '').trim();
  if (!s || !s.includes('res.cloudinary.com') || !s.includes('/video/upload/')) return '';
  return s
    .replace('/video/upload/', '/video/upload/so_1,f_jpg,w_480,q_75/')
    .replace(/\.(mp4|mov|webm|m4v|avi|mkv)(\?.*)?$/i, '.jpg$2');
}

function extractCloudinaryPublicId(url) {
  const s = String(url || '').trim();
  const m = s.match(/res\.cloudinary\.com\/[^/]+\/video\/upload\/(?:v\d+\/)?(.+?)\.[a-z0-9]+(?:\?.*)?$/i);
  return m ? decodeURIComponent(m[1]) : '';
}

async function deleteCloudinaryVideoIfConfigured(url) {
  return deleteCloudinaryAssetIfConfigured(url, { env: process.env });
}

app.post('/api/agency/admin/clients/:id/reels-factory/save-production', express.raw({ type: () => true, limit: '50mb' }), async (req, res) => {
  try {
    const db = await readDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    let jsonPayload = null;
    if (contentType.includes('application/json')) {
      if (Buffer.isBuffer(req.body)) {
        jsonPayload = JSON.parse(req.body.toString('utf8') || '{}');
      } else if (req.body && typeof req.body === 'object') {
        jsonPayload = req.body;
      }
    }

    let finalUrl = '';
    let rawName = '';
    let hook = '';
    let reveal = '';
    let captionHeader = '';
    let hashtags = '';
    let thumbnailUrl = '';
    let autoPublish = true;
    let publishNow = false;
    let pendingApproval = false;
    let ksContentType = '';
    let ksSeriesId = '';
    let ksEpisodeNumber = null;
    // Para el ranking de retención: frases del avatar (en orden) y duración del reel
    let avatarPhrases = parseAvatarPhrasesHeader(req.headers['x-avatar-phrases']);
    let durationSec = Math.min(600, Math.max(0, Number(req.headers['x-duration-sec']) || 0)) || null;
    // Reel o historia (la Fábrica puede producir ambos)
    let outFormat = req.headers['x-format'] === 'story' ? 'story' : 'reel';

    if (jsonPayload && jsonPayload.mediaUrl) {
      if (jsonPayload.format === 'story') outFormat = 'story';
      finalUrl = String(jsonPayload.mediaUrl).trim();
      rawName = String(jsonPayload.filename || `reel_${Date.now()}.webm`).replace(/[^a-zA-Z0-9._-]/g, '_');
      hook = String(jsonPayload.hook || '').trim().slice(0, 140);
      reveal = String(jsonPayload.reveal || '').trim().slice(0, 260);
      captionHeader = String(jsonPayload.caption || '').trim();
      hashtags = String(jsonPayload.hashtags || '').trim();
      thumbnailUrl = String(jsonPayload.thumbnailUrl || '').trim();
      autoPublish = jsonPayload.autoPublish !== false && jsonPayload.autoPublish !== '0';
      publishNow = jsonPayload.publishNow === true || jsonPayload.publishNow === '1';
      pendingApproval = jsonPayload.pendingApproval === true || jsonPayload.pendingApproval === '1';
      ksContentType = String(jsonPayload.contentType || '').trim().slice(0, 40);
      ksSeriesId = String(jsonPayload.seriesId || '').trim().slice(0, 60);
      ksEpisodeNumber = jsonPayload.episodeNumber ? Number(jsonPayload.episodeNumber) || null : null;
      if (Array.isArray(jsonPayload.avatarPhrases)) avatarPhrases = cleanAvatarPhrases(jsonPayload.avatarPhrases);
      if (jsonPayload.durationSec) durationSec = Math.min(600, Math.max(0, Number(jsonPayload.durationSec) || 0)) || null;
    } else {
      const buffer = Buffer.isBuffer(req.body) ? req.body : (typeof req.body === 'string' ? Buffer.from(req.body) : Buffer.alloc(0));
      if (!buffer.length) return res.status(400).json({ success: false, error: 'Video vacío.' });

      rawName = decodeURIComponent(String(req.headers['x-filename'] || `reel_${Date.now()}.webm`)).replace(/[^a-zA-Z0-9._-]/g, '_');
      hook = decodeURIComponent(String(req.headers['x-hook'] || '')).trim().slice(0, 140);
      reveal = decodeURIComponent(String(req.headers['x-reveal'] || '')).trim().slice(0, 260);
      captionHeader = decodeURIComponent(String(req.headers['x-caption'] || '')).trim();
      hashtags = decodeURIComponent(String(req.headers['x-hashtags'] || '')).trim();
      autoPublish = req.headers['x-auto-publish'] !== '0';
      publishNow = req.headers['x-publish-now'] === '1';
      pendingApproval = req.headers['x-pending-approval'] === '1';

      const mime = String(req.headers['content-type'] || 'video/webm').split(';')[0];
      const dataUri = `data:${mime};base64,${buffer.toString('base64')}`;
      const uploaded = await uploadBase64ToCloudinary(dataUri, rawName);
      if (!uploaded?.url) {
        return res.status(502).json({ success: false, error: 'No se pudo subir el Reel exportado a Cloudinary.' });
      }
      finalUrl = uploaded.url;
    }

    if (!thumbnailUrl) thumbnailUrl = deriveCloudinaryThumbUrl(finalUrl);

    const nowIso = new Date().toISOString();
    const stamp = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    const slug = getClientProfileSlugVercel(client);
    const fullCaption = [hook, reveal, captionHeader, hashtags].filter(Boolean).join('\n\n').trim();
    const scheduledAt = computeNextReelScheduleIso(client, publishNow);

    const prodItem = {
      id: `prod_${stamp}`,
      filename: rawName,
      profileFolder: `cloud/profiles/${slug}/reels`,
      url: finalUrl,
      thumbnailUrl,
      hook,
      reveal,
      caption: fullCaption,
      ...(avatarPhrases.length ? { avatarPhrases } : {}),
      createdAt: nowIso
    };
    client.producedReels = Array.isArray(client.producedReels) ? client.producedReels : [];
    client.producedReels.unshift(prodItem);
    client.producedReels = client.producedReels.slice(0, 120);

    const post = {
      id: `post_${stamp}`,
      type: outFormat,
      title: (hook || `${outFormat === 'story' ? 'Historia' : 'Reel'} ${client.businessName}`).slice(0, 80),
      caption: fullCaption,
      mediaUrl: finalUrl,
      mediaUrls: [finalUrl],
      thumbnailUrl,
      producedReelId: prodItem.id,
      scheduledAt,
      autoPublish,
      publishedAt: null,
      status: pendingApproval ? 'pending_approval' : (autoPublish ? 'scheduled' : 'pending_publish'),
      createdByAgent: 'Fábrica de Reels Studio',
      ...(ksContentType ? { contentType: ksContentType } : {}),
      ...(ksSeriesId ? { seriesId: ksSeriesId } : {}),
      ...(ksEpisodeNumber ? { episodeNumber: ksEpisodeNumber } : {}),
      // Gancho y frases del avatar en la publicación (producedReels se recorta a 120): base del ranking de retención
      ...(hook ? { hook } : {}),
      ...(avatarPhrases.length ? { avatarPhrases } : {}),
      ...(durationSec ? { durationSec } : {}),
      likes: 0,
      comments: 0
    };
    client.posts = Array.isArray(client.posts) ? client.posts : [];
    client.posts.unshift(post);
    prodItem.postId = post.id;

    await saveDB(db);
    res.json({ success: true, production: prodItem, post, profileFolder: prodItem.profileFolder, client: sanitizeClient(client) });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/agency/admin/clients/:id/reels-factory/cleanup-published', async (req, res) => {
  try {
    const db = await readDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const publishedPostIds = new Set(
      (client.posts || []).filter(p => p.status === 'published').map(p => p.id)
    );
    let cleanedCount = 0;
    let cloudinaryDeletedCount = 0;

    for (const post of (client.posts || [])) {
      if (post.status !== 'published' || post.videoCleaned) continue;
      const vidUrl = post.mediaUrl || (post.mediaUrls && post.mediaUrls[0]) || '';
      if (!vidUrl || !(/\.(mp4|mov|webm|m4v|avi|mkv)(\?|$)/i.test(vidUrl) || post.type === 'reel')) continue;
      const deleted = await deleteCloudinaryVideoIfConfigured(vidUrl);
      if (deleted) {
        cloudinaryDeletedCount++;
        if (post.thumbnailUrl && post.thumbnailUrl.includes('res.cloudinary.com') && post.thumbnailUrl.includes('/video/upload/')) {
          post.thumbnailUrl = '';
        }
      } else if (!post.thumbnailUrl) {
        post.thumbnailUrl = deriveCloudinaryThumbUrl(vidUrl);
      }
      post.videoCleaned = true;
      post.mediaUrl = '';
      post.mediaUrls = [];
      cleanedCount++;
    }

    const remainingProduced = [];
    for (const prod of (client.producedReels || [])) {
      const isPub = prod.postId && publishedPostIds.has(prod.postId);
      if (isPub) {
        let deleted = false;
        if (prod.url) {
          deleted = await deleteCloudinaryVideoIfConfigured(prod.url);
          if (deleted) cloudinaryDeletedCount++;
        }
        if (deleted && prod.thumbnailUrl && prod.thumbnailUrl.includes('res.cloudinary.com') && prod.thumbnailUrl.includes('/video/upload/')) {
          prod.thumbnailUrl = '';
        } else if (!deleted && !prod.thumbnailUrl && prod.url) {
          prod.thumbnailUrl = deriveCloudinaryThumbUrl(prod.url);
        }
        prod.videoCleaned = true;
        prod.url = '';
        remainingProduced.push(prod);
      } else {
        remainingProduced.push(prod);
      }
    }
    client.producedReels = remainingProduced;

    await saveDB(db);
    res.json({
      success: true,
      cleanedCount,
      cloudinaryDeletedCount,
      cloudinaryDestroyConfigured: hasAnyCloudinaryDestroyCredentials(process.env)
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

async function generateClientReelsIdeasVercel(client, count = 4) {
  const niche = String(client?.niche || client?.businessName || 'marca digital').trim();
  const handle = String(client?.igHandle || client?.businessName || 'marca').replace(/^@+/, '').trim();
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.GOOGLE_AI_API_KEY || '';
  if (key) {
    try {
      const prompt = `Eres un estratega de Reels virales en español para @${handle} (rubro: ${niche}). Genera exactamente ${count} ideas en JSON puro: {"ideas":[{"hook":"...","reveal":"...","description":"...","hashtags":"#tag1 #tag2 #tag3"}]}. Hook máximo 9 palabras con alto impacto, reveal máximo 20 palabras.`;
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.9, responseMimeType: 'application/json' }
        })
      });
      const data = await r.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
      const parsed = JSON.parse(rawText);
      if (Array.isArray(parsed?.ideas) && parsed.ideas.length) {
        return parsed.ideas.slice(0, count);
      }
    } catch {}
  }
  const brand = client?.businessName || `@${handle}`;
  const defaults = [
    { hook: `Lo que casi nadie te cuenta sobre ${niche}`, reveal: `Así trabajamos en ${brand} para lograr resultados reales desde el primer día.`, description: `Descubrí cómo potenciamos tu experiencia en ${brand}.`, hashtags: `#${handle.replace(/[^a-z0-9]/gi, '') || 'reels'} #viral #tendencia` },
    { hook: `3 detalles clave antes de elegir ${niche}`, reveal: `Guardá este reel y compará la diferencia con ${brand}.`, description: `Consejo rápido de ${brand} para tomar la mejor decisión.`, hashtags: `#tips #${handle.replace(/[^a-z0-9]/gi, '') || 'marca'} #reels` },
    { hook: `El error #1 que vemos todos los días`, reveal: `Evitalo fácil aplicando este método de ${brand}.`, description: `Escribinos por DM para asesoramiento personalizado en ${brand}.`, hashtags: `#estrategia #resultados #reelsviral` },
    { hook: `Así se ve un proceso real en ${brand}`, reveal: `Calidad, detalle y enfoque en cada entrega para nuestros clientes.`, description: `Detrás de escena en ${brand}.`, hashtags: `#detrasdeescena #calidad #reels` }
  ];
  return Array.from({ length: count }, (_, idx) => defaults[idx % defaults.length]);
}

app.post('/api/agency/admin/clients/:id/reels-factory/auto-produce', async (req, res) => {
  try {
    const db = await readDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const slug = getClientProfileSlugVercel(client);
    const isSeparateMaterial = (u) => {
      if (!u) return false;
      const fn = String(u.filename || u.url || '');
      return Boolean(
        u.isAvatarHook || u.category === 'avatar' || u.groupId === 'folder_avatar' ||
        u.groupName === 'Avatar' || u.avatarTalkClip || u.avatarTalkVideo ||
        u.avatarPhrase || u.avatarSourceId || /(?:^|[^a-z])avatar(?:-|_|[^a-z]|$)/i.test(fn) ||
        u.isCloneVideo || u.category === 'mi_clon' || u.groupId === 'folder_mi_clon' ||
        u.groupName === 'MI clon' || u.cloneLegacy || u.cloneTalkId ||
        u.cloneTalkTitle || u.clonePhrase || u.cloneType || u.cloneUnit ||
        /(?:^|[^a-z])(?:mi[-_]?clon|clon)(?:-|_|[^a-z]|$)/i.test(fn)
      );
    };
    const videos = (client.uploads || []).filter(u =>
      (u.type === 'video' || /\.(mp4|mov|webm|m4v|avi|mkv)$/i.test(u.filename || u.url || ''))
      && u.status !== 'trashed'
      && !isSeparateMaterial(u)
    );
    if (!videos.length) {
      return res.json({
        success: false,
        needsVideos: true,
        error: 'Este cliente no tiene videos subidos todavía. Subí al menos 1 video para producir Reels.'
      });
    }

    const maxCount = Math.max(1, Math.min(8, Math.trunc(Number(req.body?.maxCount) || 4)));
    const count = Math.min(maxCount, Math.max(1, videos.length));
    const ideas = await generateClientReelsIdeasVercel(client, count);

    res.json({
      success: true,
      mode: 'client-render',
      profileFolder: `cloud/profiles/${slug}/reels`,
      profileSlug: slug,
      videos,
      ideas
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- TIENDACLOUD OPERATIONAL BRIDGE ---
const TIENDACLOUD_CONVEX_SITE_URL = (process.env.TIENDACLOUD_CONVEX_SITE_URL || 'https://rare-pika-277.convex.site').replace(/\/+$/, '');
// Sin valor por defecto: la clave vive solo en las variables de entorno (nunca en el código).
const TIENDACLOUD_BRIDGE_KEY = String(process.env.TIENDACLOUD_AGENCY_BRIDGE_SECRET || '').trim();

async function callTiendaCloudBridge(endpoint, { method = 'GET', body = null } = {}) {
  if (!TIENDACLOUD_BRIDGE_KEY) throw new Error('Falta TIENDACLOUD_AGENCY_BRIDGE_SECRET en el servidor.');
  const url = `${TIENDACLOUD_CONVEX_SITE_URL}${endpoint}`;
  const res = await fetch(url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'x-agency-bridge-key': TIENDACLOUD_BRIDGE_KEY
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(data.error || `TiendaCloud bridge HTTP ${res.status}`);
  }
  return data;
}

app.get('/api/agency/admin/tiendacloud/stores', async (req, res) => {
  try {
    const data = await callTiendaCloudBridge('/api/agency/tiendacloud/stores');
    res.json(data);
  } catch (err) {
    res.status(502).json({ success: false, error: err.message });
  }
});

app.post('/api/agency/admin/tiendacloud/stores', async (req, res) => {
  try {
    const payload = req.body || {};
    const data = await callTiendaCloudBridge('/api/agency/tiendacloud/stores', {
      method: 'POST',
      body: payload
    });
    if (payload.agencyClientId && data.store?.slug) {
      const db = await readDB();
      const client = (db.clients || []).find(c => c.id === payload.agencyClientId);
      if (client) {
        client.tiendacloudSlug = data.store.slug;
        client.enabledPanels = { ...(client.enabledPanels || {}), tienda: true };
        client.socialLinks = {
          ...(client.socialLinks || {}),
          storeUrl: data.store.customDomain
            ? (data.store.customDomain.startsWith('http') ? data.store.customDomain : `https://${data.store.customDomain}`)
            : data.store.vercelUrl
        };
        await saveDB(db);
      }
    }
    res.json(data);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.get('/api/agency/admin/tiendacloud/store/:slug', async (req, res) => {
  try {
    const slug = encodeURIComponent(req.params.slug);
    const data = await callTiendaCloudBridge(`/api/agency/tiendacloud/store?slug=${slug}`);
    res.json(data);
  } catch (err) {
    res.status(404).json({ success: false, error: err.message });
  }
});

app.post('/api/agency/admin/tiendacloud/store/:slug/products', async (req, res) => {
  try {
    const data = await callTiendaCloudBridge('/api/agency/tiendacloud/products/upsert', {
      method: 'POST',
      body: { storeSlug: req.params.slug, product: req.body }
    });
    res.json(data);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/agency/admin/tiendacloud/store/:slug/stock', async (req, res) => {
  try {
    const data = await callTiendaCloudBridge('/api/agency/tiendacloud/products/stock', {
      method: 'POST',
      body: { storeSlug: req.params.slug, ...(req.body || {}) }
    });
    res.json(data);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/agency/admin/tiendacloud/store/:slug/products/:productId', async (req, res) => {
  try {
    const data = await callTiendaCloudBridge('/api/agency/tiendacloud/products/delete', {
      method: 'POST',
      body: { storeSlug: req.params.slug, productId: req.params.productId }
    });
    res.json(data);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/agency/admin/tiendacloud/store/:slug/orders/:orderId/status', async (req, res) => {
  try {
    const data = await callTiendaCloudBridge('/api/agency/tiendacloud/orders/status', {
      method: 'POST',
      body: { storeSlug: req.params.slug, orderId: req.params.orderId, status: req.body?.status }
    });
    res.json(data);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/agency/admin/tiendacloud/clients/:clientId/link', async (req, res) => {
  try {
    const db = await readDB();
    const client = (db.clients || []).find(c => c.id === req.params.clientId);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const { slug, storeUrl } = req.body || {};
    if (!slug) return res.status(400).json({ success: false, error: 'El slug de TiendaCloud es obligatorio' });

    client.tiendacloudSlug = String(slug).trim().toLowerCase();
    client.enabledPanels = { ...(client.enabledPanels || {}), tienda: true };
    client.socialLinks = {
      ...(client.socialLinks || {}),
      storeUrl: storeUrl || `https://tiendacloud-portal.vercel.app/tienda/${client.tiendacloudSlug}`
    };

    try {
      await callTiendaCloudBridge('/api/agency/tiendacloud/stores', {
        method: 'POST',
        body: {
          slug: client.tiendacloudSlug,
          name: client.businessName || client.name,
          agencyManaged: true,
          agencyClientId: client.id
        }
      });
    } catch {
      // Non-blocking if store doesn't exist yet in Convex
    }

    await saveDB(db);
    res.json({ success: true, client: sanitizeClient(client) });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/agency/admin/tiendacloud/clients/:clientId/promote-product', async (req, res) => {
  try {
    const db = await readDB();
    const client = (db.clients || []).find(c => c.id === req.params.clientId);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const { product, storeUrl, type = 'feed', scheduledAt } = req.body || {};
    if (!product || !product.name) {
      return res.status(400).json({ success: false, error: 'Datos del producto requeridos' });
    }

    const priceDisplay = product.priceOffer && Number(product.priceOffer) > 0
      ? `$${Number(product.priceOffer).toLocaleString('es-AR')} (antes $${Number(product.price).toLocaleString('es-AR')})`
      : `$${Number(product.price || 0).toLocaleString('es-AR')}`;

    const badges = [
      product.isFlashDeal ? '⚡ OFERTA FLASH' : '',
      product.isTwoForOne ? '🎁 PROMO 2x1' : '',
      product.isOnSale ? '🏷️ EN PROMOCIÓN' : '',
      product.isNovedad ? '✨ NUEVO INGRESO' : ''
    ].filter(Boolean).join(' · ');

    const link = storeUrl || client.socialLinks?.storeUrl || 'https://tiendacloud-portal.vercel.app';
    const caption = [
      badges ? `${badges}\n` : '',
      `🛒 ${product.name}`,
      product.descriptionShort ? `\n${product.descriptionShort}` : '',
      `\n💳 Precio: ${priceDisplay}`,
      product.stock !== undefined ? `📦 Stock disponible: ${product.stock} u.` : '',
      `\n👉 Comprá directo en nuestra tienda online: ${link}`
    ].filter(Boolean).join('\n');

    const now = new Date().toISOString();
    const post = {
      id: 'post_' + crypto.randomBytes(5).toString('hex'),
      type,
      title: `Producto TiendaCloud: ${product.name}`,
      caption,
      cta: `Comprá online en ${link}`,
      mediaUrl: Array.isArray(product.images) && product.images[0] ? product.images[0] : '',
      mediaUrls: Array.isArray(product.images) ? product.images.filter(Boolean) : [],
      scheduledAt: scheduledAt || new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      status: approvalStatus(client),
      autoPublish: false,
      sourceTiendaCloudProductId: product.id || '',
      createdAt: now
    };

    client.posts = client.posts || [];
    client.posts.unshift(post);
    await saveDB(db);

    res.json({ success: true, post, client: sanitizeClient(client) });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/agency/client/tiendacloud', async (req, res) => {
  try {
    const token = getClientTokenFromReq(req);
    const db = await readDB();
    const client = (db.clients || []).find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const slug = (client.tiendacloudSlug || '').trim();
    if (!slug) {
      return res.json({ success: true, linked: false, store: null });
    }
    const data = await callTiendaCloudBridge(`/api/agency/tiendacloud/store?slug=${encodeURIComponent(slug)}`);
    res.json({ success: true, linked: true, ...data });
  } catch (err) {
    res.json({ success: true, linked: false, error: err.message, store: null });
  }
});

// Manejador final de errores (incluye cuota excedida en Neon HTTP 402 para no colgar la respuesta)
app.use((err, req, res, _next) => {
  const msg = String(err?.message || err || 'Error interno del servidor');
  const isQuota = /\b402\b|quota|exceeded/i.test(msg);
  if (isQuota) {
    return res.status(503).json({
      success: false,
      code: 'DB_QUOTA_EXCEEDED',
      error: 'La base de datos en la nube (Neon) excedió su cuota (HTTP 402). Actualizá el plan de Neon o cambiá DATABASE_URL en Vercel.'
    });
  }
  return res.status(500).json({ success: false, error: msg });
});

// Local dev fallback
if (!process.env.VERCEL && process.argv[1] && process.argv[1].endsWith('index.js')) {
  const publicDir = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public');
  app.use(express.static(publicDir));
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`Karen Studio Vercel dev server on http://localhost:${port}`));
}

export default app;
