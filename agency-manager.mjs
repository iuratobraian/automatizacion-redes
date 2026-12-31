import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { normalizeNicheDossier } from './karen-agency-vercel/api/_shared/studio-ks-bible.mjs';
import { uploadBase64ToCloudinaryShared } from './karen-agency-vercel/api/_shared/cloudinary.mjs';
import { notifyAdmin } from './karen-agency-vercel/api/_shared/agency-alerts.mjs';
import { applyRetention } from './karen-agency-vercel/api/_shared/db-retention.mjs';
import { isServiceVisible, PLAN_ACCOUNTS } from './karen-agency-vercel/api/_shared/agency-catalog.mjs';
import { prepayQuote } from './karen-agency-vercel/api/_shared/agency-finance.mjs';
import { callFreeLlmApi, extractJsonFromText, checkPromptInjectionWithGuard } from './llm-router.mjs';
import { classifyPrivateMessage } from './gemini-decisions.mjs';
import { buildTrainedSystemPrompt } from './agency-ai-bible.mjs';
import { geminiTextModels, shouldTryNextModel, isRetiredModelError, markModelRetired } from './gemini-models.mjs';
import { stampChangedItems, stampNewPostsOrigin } from './db-change-stamps.mjs';
import { normalizePcId } from './karen-agency-vercel/api/_shared/pc-fleet.mjs';
import { referredByFor, referralNotification } from './karen-agency-vercel/api/_shared/referrals.mjs';

async function callGeminiWithFallback({ apiKey, parts, temperature = 0.65, maxOutputTokens = 500, json = false, timeoutMs = 45_000 }) {
  if (!apiKey) return null;
  const deadline = Date.now() + Math.min(timeoutMs * 2, 90_000);
  for (const model of geminiTextModels()) {
    const remaining = deadline - Date.now();
    if (remaining < 1_500) break;
    try {
      const generationConfig = { temperature, maxOutputTokens };
      if (json) generationConfig.responseMimeType = 'application/json';
      const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts }], generationConfig }),
        signal: AbortSignal.timeout(Math.min(timeoutMs, remaining))
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        const msg = data?.error?.message || '';
        if (isRetiredModelError(resp.status, msg)) markModelRetired(model);
        if (shouldTryNextModel(resp.status, msg)) continue;
        console.warn(`[GEMINI-FALLBACK] ${model} (${resp.status}):`, msg.slice(0, 120));
        break;
      }
      const text = (data?.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
      if (text) return { text, model };
    } catch (e) {
      console.warn(`[GEMINI-FALLBACK] ${model}:`, String(e?.message || e).slice(0, 120));
    }
  }
  return null;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ROOT_CANDIDATE = path.resolve(__dirname, '..');
const PROJECT_ROOT = fs.existsSync(path.join(ROOT_CANDIDATE, '.agent'))
  ? ROOT_CANDIDATE
  : (fs.existsSync(path.join(process.cwd(), '.agent')) ? process.cwd() : __dirname);

export const DATA_DIR = path.join(PROJECT_ROOT, '.agent');
export const AGENCY_DB_PATH = path.join(DATA_DIR, 'agency-db.json');
export const CLIENT_UPLOADS_DIR = path.join(DATA_DIR, 'client-uploads');
export const BROWSER_PROFILES_DIR = path.join(DATA_DIR, 'browser-profiles');
export const PROFILE_MEDIA_ROOT = path.join(__dirname, 'media', 'profiles');

export const CLOUDINARY_CLOUD_NAME = process.env.CLOUDINARY_CLOUD_NAME || 'dpm4bnral';
export const CLOUDINARY_UPLOAD_PRESET = process.env.CLOUDINARY_UPLOAD_PRESET || 'tradeshare_uploads';

// Pasarela de pagos integrada (heredada de TradeShare: Transferencia Bancaria + USDT Cripto)
export const PAYMENT_GATEWAY_CONFIG = {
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
};

for (const dir of [DATA_DIR, CLIENT_UPLOADS_DIR, BROWSER_PROFILES_DIR, PROFILE_MEDIA_ROOT]) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

export function getClientProfileSlug(client) {
  const raw = client?.igHandle || client?.businessName || client?.id || 'perfil';
  const clean = String(raw).replace(/^@/, '').toLowerCase().replace(/[^a-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
  return clean || String(client?.id || 'perfil');
}

export function getClientProfileMediaDirs(client) {
  const slug = getClientProfileSlug(client);
  const baseDir = path.join(PROFILE_MEDIA_ROOT, slug);
  const reelsDir = path.join(baseDir, 'reels');
  const uploadsDir = path.join(baseDir, 'uploads');
  for (const d of [baseDir, reelsDir, uploadsDir]) {
    if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
  }
  return {
    slug,
    baseDir,
    reelsDir,
    uploadsDir,
    reelsPublicPrefix: `/media/profiles/${encodeURIComponent(slug)}/reels`
  };
}

// Catálogo de Extras Post-Compra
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

// Catálogo de Servicios Web & Tráfico (Pago por Única Vez / Setup)
export const ONE_TIME_SERVICES_CATALOG = [
  {
    id: 'srv_tiendacloud',
    category: 'ecommerce',
    billingType: 'one_time',
    title: 'Tienda Online Personalizada (TiendaCloud)',
    badge: 'PAGO ÚNICO · TIENDACLOUD',
    description: 'Creación completa de tu tienda online en TiendaCloud con catálogo, carrito, pasarela Transferencia/USDT/MercadoPago, diseño premium y dominio propio de regalo incluido.',
    priceUSD: 240,
    deliveryDays: '7 a 10 días'
  },
  {
    id: 'srv_landingpage',
    category: 'web',
    billingType: 'one_time',
    title: 'Landing Page Personalizada de Alta Conversión',
    badge: 'PAGO ÚNICO · CONVERSIÓN',
    description: 'Página de aterrizaje a medida conectada a tu Instagram, WhatsApp y pixel de medición para captar leads y turnos todos los días. Dominio propio de regalo incluido.',
    priceUSD: 150,
    deliveryDays: '4 a 6 días'
  },
  {
    id: 'srv_meta_google_ads',
    category: 'ads',
    billingType: 'one_time',
    title: 'Configuración & Lanzamiento Meta Ads + Google Ads',
    badge: 'PAUTA PAGA · TRÁFICO',
    description: 'Estructura profesional de campañas en Instagram/Facebook Ads y Google Search, segmentación por intención de compra y seguimiento de conversiones.',
    priceUSD: 130,
    deliveryDays: '3 a 5 días'
  },
  {
    id: 'srv_store_management',
    category: 'management',
    billingType: 'monthly',
    title: 'Administración Integral de Tienda Online & Web',
    badge: 'GESTIÓN MENSUAL · E-COMMERCE & WEB',
    description: 'Mantenemos tu tienda online o página web al día: carga de productos, precios, stock, banners promocionales, SEO técnico y soporte continuo.',
    priceUSD: 140,
    deliveryDays: 'Inicio inmediato (24-48 hs)'
  },
  {
    id: 'srv_google_maps',
    category: 'local',
    billingType: 'monthly',
    title: 'Posicionamiento en Google Maps (negocios con local)',
    badge: 'GESTIÓN MENSUAL · LOCAL FÍSICO',
    description: 'Optimizamos y mantenemos tu perfil de Google Business: datos, categorías, fotos, horarios, publicaciones semanales y respuesta a reseñas, para que te encuentren cuando buscan cerca. Requisito: local con dirección abierta al público.',
    priceUSD: 70,
    deliveryDays: 'Inicio en 48 hs'
  },
  {
    id: 'srv_custom_automation',
    category: 'automation',
    billingType: 'one_time',
    title: 'Sistema o Herramienta a Medida',
    badge: 'DESARROLLO A MEDIDA · CUALQUIER PROYECTO',
    description: 'Nuestro equipo diseña y desarrolla la herramienta que tu negocio necesita: atención de consultas, stock, contactos, reportes o procesos internos.',
    priceUSD: 120,
    deliveryDays: 'Según alcance (desde 3 días)'
  },
  {
    id: 'saas_solo',
    category: 'saas',
    billingType: 'monthly',
    title: 'Panel de Publicación — Plan Personal (1 cuenta)',
    badge: 'SUSCRIPCIÓN MENSUAL · 1 CUENTA',
    description: 'Tu marca personal activa sin perder horas: subís lo que tengas desde el celular y te armamos el contenido del mes (reels, posts, textos y hashtags) listo y programado en tu cuenta.',
    priceUSD: 49,
    deliveryDays: 'Activación inmediata'
  },
  {
    id: 'saas_creator',
    category: 'saas',
    billingType: 'monthly',
    title: 'Panel de Publicación — Plan Creador / Emprendedor (hasta 3 cuentas)',
    badge: 'SUSCRIPCIÓN MENSUAL · HASTA 3 CUENTAS',
    description: 'Panel centralizado para hasta 3 cuentas: calendario, publicaciones programadas, textos y hashtags, y mensajes ordenados.',
    priceUSD: 129,
    deliveryDays: 'Activación inmediata'
  },
  {
    id: 'saas_studio',
    category: 'saas',
    billingType: 'monthly',
    title: 'Panel de Publicación — Plan Estudio / CM (hasta 5 cuentas)',
    badge: 'SUSCRIPCIÓN MENSUAL · HASTA 5 CUENTAS',
    description: 'Para community managers, marketers y negocios multi-marca: métricas, calendario y soporte prioritario.',
    priceUSD: 219,
    deliveryDays: 'Activación inmediata'
  },
  {
    id: 'saas_agency',
    category: 'saas',
    billingType: 'monthly',
    title: 'Panel de Publicación — Plan Agencia / Escala (hasta 10 cuentas)',
    badge: 'SUSCRIPCIÓN MENSUAL · HASTA 10 CUENTAS',
    description: 'Para escalar a varias marcas con publicaciones, mensajes y reportes en un solo lugar.',
    priceUSD: 429,
    deliveryDays: 'Activación inmediata'
  }
];

// Precios competitivos reales de mercado (base USD, con conversión referencial ARS / BRL)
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
  // Planes armados de la portada: el doble de contenido a precio fijo. Se aplican solo si el pedido
  // coincide exacto con el paquete; cualquier ajuste vuelve a la fórmula. Mismos valores en karen-agency-vercel/api/index.js.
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
  return ONE_TIME_SERVICES_CATALOG.map(s => {
    const customPrice = priceOverrides[s.id];
    return {
      ...s,
      priceUSD: Number.isFinite(Number(customPrice)) && Number(customPrice) >= 0 ? Number(customPrice) : s.priceUSD,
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
    // Bot de seguir: EN PRUEBA, no se vende. Solo se prende a mano (ni el plan ni los extras lo habilitan).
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
  return value === undefined || value === null || value === '' || !Number.isFinite(n) ? fallback : n;
}

export function calculateQuotePrice(params = {}, pricingOverride = null) {
  const cfg = pricingOverride || PRICING_CONFIG;
  const postsPerMonth = Math.max(4, Math.min(60, planCount(params.postsPerMonth, 12)));
  const reelsPerMonth = Math.max(0, Math.min(30, planCount(params.reelsPerMonth, 4)));
  const storiesPerDay = Math.max(0, Math.min(5, planCount(params.storiesPerDay, 2)));
  const contentCreation = Object.hasOwn(cfg.contentCreationMultiplier || {}, String(params.contentCreation ?? ''))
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
  const activeServicesCount = [
    params.communityManagement,
    params.dmAutomation,
    params.growthOutreach,
    params.includeWebBundle
  ].filter(Boolean).length;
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

export async function uploadBase64ToCloudinary(base64Data, filename = 'asset.jpg', explicitType = '') {
  try {
    const res = await uploadBase64ToCloudinaryShared(base64Data, filename, explicitType, { folder: 'karen-studio' });
    if (res?.url) {
      return {
        url: res.url,
        publicId: res.publicId,
        cloudName: res.cloudName,
        accountId: res.accountId,
        usedBackup: Boolean(res.usedBackup),
        provider: 'cloudinary'
      };
    }
    console.warn('[Cloudinary] Respuesta sin secure_url:', res?.error || res);
  } catch (err) {
    console.warn('[Cloudinary] Error subiendo:', err.message);
  }
  return null;
}

function createInitialSeed() {
  const now = new Date().toISOString();
  const c1Id = 'cli_palermo_ba';
  const c2Id = 'cli_brisa_rj';

  for (const cid of [c1Id, c2Id]) {
    const profDir = path.join(BROWSER_PROFILES_DIR, cid);
    const upDir = path.join(CLIENT_UPLOADS_DIR, cid);
    if (!fs.existsSync(profDir)) fs.mkdirSync(profDir, { recursive: true });
    if (!fs.existsSync(upDir)) fs.mkdirSync(upDir, { recursive: true });
  }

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
        browserProfileDir: path.join(BROWSER_PROFILES_DIR, c1Id),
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
        extras: [],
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
            url: 'https://res.cloudinary.com/dpm4bnral/image/upload/v1796347541/mjnrwzeix6rkn7u5ljp1.jpg',
            type: 'image',
            processingMode: 'edit',
            notes: 'Foto del nuevo equipo láser, armar carrusel con beneficios y promo del mes.',
            status: 'pending',
            uploadedAt: now
          },
          {
            id: 'up_demo_2',
            filename: 'resultado_glow_listo.jpg',
            url: 'https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?w=600&q=80',
            type: 'image',
            processingMode: 'as_is',
            notes: 'Imagen final aprobada para subir tal cual con copy elegante.',
            status: 'used',
            usedAt: now,
            uploadedAt: now
          }
        ],
        contentRequests: [
          {
            id: 'creq_1',
            topic: 'Mitos sobre la limpieza facial en invierno',
            format: 'carousel',
            description: 'No tenemos fotos nuevas esta semana, queremos un carrusel educativo de 5 placas con estética beige/dorado y CTA a turnos.',
            status: 'pending',
            createdAt: now
          }
        ],
        posts: [
          {
            id: 'post_c1_1',
            type: 'reel',
            title: '3 secretos para una piel luminosa',
            caption: '¿Sentís la piel más seca con el cambio de clima? Guardá estos 3 pasos que aplicamos en Estudio Palermo ✨ Agenda tu diagnóstico por DM.',
            mediaUrl: 'https://images.unsplash.com/photo-1512290923902-8a9f81dc236c?w=600&q=80',
            scheduledAt: now,
            publishedAt: now,
            status: 'published',
            likes: 342,
            comments: 29
          },
          {
            id: 'post_c1_2',
            type: 'feed',
            title: 'Promo Limpieza Profunda + Hidratación',
            caption: 'Cupos limitados esta semana en Palermo Soho. Escribinos "QUIERO" y te enviamos disponibilidad.',
            mediaUrl: 'https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?w=600&q=80',
            scheduledAt: new Date(Date.now() + 86400000).toISOString(),
            publishedAt: null,
            status: 'scheduled',
            likes: 0,
            comments: 0
          },
          {
            id: 'post_c1_3',
            type: 'feed',
            title: 'Ritual Nocturno Glow',
            caption: 'Cuidar tu piel antes de dormir transforma tu luminosidad en 14 días.',
            mediaUrl: 'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?w=600&q=80',
            scheduledAt: now,
            publishedAt: now,
            status: 'published',
            likes: 289,
            comments: 18
          }
        ],
        dms: [
          { id: 'dm_1', direction: 'received', username: 'sofia.mendez', message: 'Hola! Precio de la limpieza facial profunda?', timestamp: now, status: 'auto_replied' },
          { id: 'dm_2', direction: 'sent', username: 'sofia.mendez', message: '¡Hola Sofía! 💖 Gracias por escribirnos. Te paso info y horarios disponibles para esta semana...', timestamp: now, status: 'sent' },
          { id: 'dm_3', direction: 'received', username: 'camila_fit_ba', message: 'Tienen turnos para el sábado a la mañana?', timestamp: now, status: 'unread' }
        ],
        comments: [
          { id: 'com_1', postTitle: '3 secretos para una piel luminosa', username: 'valeria.ok', text: 'Me encantó! Donde están ubicados?', reply: '¡Gracias Vale! Estamos en Palermo Soho, te escribimos por DM 💕', timestamp: now, status: 'replied' },
          { id: 'com_2', postTitle: '3 secretos para una piel luminosa', username: 'martu_g', text: 'Info por favor!', reply: '', timestamp: now, status: 'pending' }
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
        browserProfileDir: path.join(BROWSER_PROFILES_DIR, c2Id),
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
        extras: [],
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
        contentRequests: [],
        posts: [
          {
            id: 'post_b1',
            type: 'reel',
            title: 'Treino funcional na praia de Ipanema',
            caption: 'Energia solar e constância! Salve esse treino para fazer amanhã cedo ☀️💪',
            mediaUrl: 'https://images.unsplash.com/photo-1517836357463-d25dfeac3438?w=600&q=80',
            scheduledAt: now,
            publishedAt: now,
            status: 'published',
            likes: 512,
            comments: 41
          }
        ],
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
        message: 'Lucía Fernández subió "tratamiento_facial_crudo.jpg" (Para Editar).',
        read: false,
        createdAt: now
      },
      {
        id: 'notif_seed_2',
        clientId: c1Id,
        clientName: 'Estudio Palermo Aesthetics',
        type: 'content_request',
        message: 'Lucía solicitó creación de Carrusel: "Mitos sobre la limpieza facial en invierno".',
        read: false,
        createdAt: now
      }
    ]
  };
}

export function formatMonthLabelEs(monthKey) {
  const [y, m] = String(monthKey || '').split('-').map(Number);
  if (!y || !m) return String(monthKey || '');
  const d = new Date(y, m - 1, 1);
  const label = d.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function upsertClientMonthlyStats(client, overrides = {}) {
  if (!client) return null;
  const now = new Date();
  const month = String(overrides.month || now.toISOString().slice(0, 7));
  client.monthlyStats = Array.isArray(client.monthlyStats) ? client.monthlyStats : [];
  const existingIdx = client.monthlyStats.findIndex(x => x.month === month);
  const prevEntry = existingIdx >= 0 ? client.monthlyStats[existingIdx] : null;
  // Find previous chronological month entry to establish baseline followersStart
  const priorMonths = client.monthlyStats
    .filter(x => x.month && x.month < month)
    .sort((a, b) => String(b.month).localeCompare(String(a.month)));
  const fallbackStart = priorMonths[0]?.followersEnd ?? client.metrics?.followersStart ?? client.metrics?.followers ?? 0;

  const followersEnd = overrides.followersEnd !== undefined
    ? Number(overrides.followersEnd)
    : Number(prevEntry?.followersEnd ?? client.metrics?.followers ?? fallbackStart);
  const followersStart = overrides.followersStart !== undefined
    ? Number(overrides.followersStart)
    : Number(prevEntry?.followersStart ?? fallbackStart);
  const followersGain = Number.isFinite(overrides.followersGain)
    ? Number(overrides.followersGain)
    : (followersStart > 0 ? followersEnd - followersStart : 0);
  const followersGoal = overrides.followersGoal !== undefined
    ? Math.max(1, Number(overrides.followersGoal))
    : Math.max(100, Number(prevEntry?.followersGoal || client.metrics?.monthlyFollowersGoal || Math.round(Math.max(followersStart, 500) * 0.12)));

  const monthPosts = (client.posts || []).filter(p => {
    const dt = String(p.publishedAt || p.scheduledAt || '').slice(0, 7);
    return p.status === 'published' && dt === month;
  });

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

function normalizeClientRecord(c) {
  const now = new Date().toISOString();
  const nextMonth = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const startDate = c.billing?.startDate || (c.createdAt ? String(c.createdAt).slice(0, 10) : now.slice(0, 10));
  const dueDate = c.billing?.dueDate || nextMonth;
  const monthlyPriceUSD = c.plan?.monthlyPriceUSD ?? 0;

  const uploads = (c.uploads || []).map(u => ({
    ...u,
    usageCount: Number.isFinite(Number(u.usageCount)) ? Number(u.usageCount) : (u.status === 'used' || u.status === 'published' ? 1 : 0),
    reusable: u.reusable !== false,
    usedInPostIds: Array.isArray(u.usedInPostIds) ? u.usedInPostIds : (u.usedInPostId ? [u.usedInPostId] : [])
  }));

  const dms = (c.dms || []).map(d => ({
    ...d,
    aiSuggestedReply: d.aiSuggestedReply || '',
    replyText: d.replyText || '',
    repliedAt: d.repliedAt || null
  }));

  const normalized = {
    extras: [],
    contentRequests: [],
    statsHistory: [],
    monthlyStats: [],
    calendarAuditLog: [],
    producedReels: [],
    socialAccounts: {
      instagram: { handle: c.igHandle || '', connected: Boolean(c.igConnected) },
      facebook: { handle: '', connected: false },
      threads: { handle: c.igHandle || '', connected: Boolean(c.plan?.platforms?.includes('threads')) },
      tiktok: { handle: '', connected: false },
      x: { handle: '', connected: false },
      youtube: { handle: '', connected: false }
    },
    billing: {
      startDate,
      dueDate,
      nextBillingDate: dueDate,
      amountDueUSD: monthlyPriceUSD,
      currency: c.plan?.currency || 'USD',
      paymentStatus: c.billing?.paymentStatus || 'paid',
      paymentMethod: c.billing?.paymentMethod || 'transfer',
      contractedSummary: c.billing?.contractedSummary || `${c.plan?.postsPerMonth ?? 12} Feed · ${c.plan?.reelsPerMonth ?? 4} Reels · ${c.plan?.storiesPerDay ?? 2} Historias/día`,
      lastPaymentAt: c.billing?.lastPaymentAt || now,
      payments: Array.isArray(c.billing?.payments) ? c.billing.payments : []
    },
    ...c,
    uploads,
    dms,
    monthlyStats: Array.isArray(c.monthlyStats) ? c.monthlyStats : [],
    calendarAuditLog: Array.isArray(c.calendarAuditLog) ? c.calendarAuditLog : [],
    producedReels: Array.isArray(c.producedReels) ? c.producedReels : []
  };
  if (!normalized.monthlyStats.length) {
    upsertClientMonthlyStats(normalized);
  }
  return normalized;
}

function enrichDemoClientIfNeeded(c) {
  if (c.id !== 'cli_palermo_ba') return c;
  const now = new Date().toISOString();
  if ((c.uploads || []).length < 6) {
    c.uploads = [
      { id: 'up_d1', filename: 'hydrafacial_glow_sesion.jpg', url: 'https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?w=600&q=80', type: 'image', processingMode: 'as_is', notes: 'Foto principal tratamiento estrella del mes.', status: 'used', usageCount: 3, reusable: true, usedAt: now, uploadedAt: now },
      { id: 'up_d2', filename: 'serum_vitamina_c_textura.jpg', url: 'https://images.unsplash.com/photo-1608248597279-f99d160bfcbc?w=600&q=80', type: 'image', processingMode: 'edit', notes: 'Armar placa con beneficios antioxidantes.', status: 'used', usageCount: 2, reusable: true, usedAt: now, uploadedAt: now },
      { id: 'up_d3', filename: 'cabina_estetica_palermo.jpg', url: 'https://images.unsplash.com/photo-1616394584738-fc6e612e71b9?w=600&q=80', type: 'image', processingMode: 'as_is', notes: 'Mostrar calidez del consultorio para historias.', status: 'used', usageCount: 2, reusable: true, usedAt: now, uploadedAt: now },
      { id: 'up_d4', filename: 'ritual_limpieza_botanica.jpg', url: 'https://images.unsplash.com/photo-1515377905703-c4788e51af15?w=600&q=80', type: 'image', processingMode: 'as_is', notes: 'Ideal para post educativo de rutina nocturna.', status: 'used', usageCount: 1, reusable: true, usedAt: now, uploadedAt: now },
      { id: 'up_d5', filename: 'resultados_piel_luminosa.jpg', url: 'https://images.unsplash.com/photo-1512290923902-8a9f81dc236c?w=600&q=80', type: 'image', processingMode: 'edit', notes: 'Usar en portada de Reel sobre hidratación.', status: 'used', usageCount: 1, reusable: true, usedAt: now, uploadedAt: now },
      { id: 'up_d6', filename: 'crema_nocturna_detalle.jpg', url: 'https://images.unsplash.com/photo-1617897903246-719242758050?w=600&q=80', type: 'image', processingMode: 'as_is', notes: 'Lista para publicar esta semana.', status: 'pending', usageCount: 0, reusable: true, uploadedAt: now },
      { id: 'up_d7', filename: 'masaje_lifting_facial.jpg', url: 'https://images.unsplash.com/photo-1552693673-1bf958298935?w=600&q=80', type: 'image', processingMode: 'edit', notes: 'Destacar promoción de jueves y viernes.', status: 'pending', usageCount: 0, reusable: true, uploadedAt: now },
      { id: 'up_d8', filename: 'experiencia_spa_relax.jpg', url: 'https://images.unsplash.com/photo-1540555700478-4be289fbecef?w=600&q=80', type: 'image', processingMode: 'as_is', notes: 'Material nuevo disponible para historias.', status: 'pending', usageCount: 0, reusable: true, uploadedAt: now }
    ];
  }
  if ((c.posts || []).length < 8) {
    c.posts = [
      { id: 'p_d1', type: 'reel', title: '3 pasos para recuperar la luminosidad facial', caption: 'Tu piel refleja cómo la cuidás todos los días ✨ Reservá tu diagnóstico en Palermo Soho.', mediaUrl: 'https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?w=600&q=80', status: 'published', publishedAt: now, likes: 486, comments: 42 },
      { id: 'p_d2', type: 'feed', title: 'Activos botánicos que transforman tu rutina', caption: 'Seleccionamos fórmulas nobles para resultados visibles desde la primera sesión.', mediaUrl: 'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?w=600&q=80', status: 'published', publishedAt: now, likes: 364, comments: 28 },
      { id: 'p_d3', type: 'reel', title: 'El secreto detrás del efecto Glow natural', caption: 'Hidratación profunda + aparatología no invasiva. Escribinos para conocer turnos.', mediaUrl: 'https://images.unsplash.com/photo-1512290923902-8a9f81dc236c?w=600&q=80', status: 'published', publishedAt: now, likes: 612, comments: 54 },
      { id: 'p_d4', type: 'feed', title: 'Sérum Vitamina C: cuándo y cómo aplicarlo', caption: 'Guardá esta guía práctica para tu rutina de cada mañana.', mediaUrl: 'https://images.unsplash.com/photo-1596755389378-c31d21fd1273?w=600&q=80', status: 'published', publishedAt: now, likes: 318, comments: 24 },
      { id: 'p_d5', type: 'story', title: 'Agenda abierta esta semana en Palermo Soho', caption: 'Últimos 4 lugares disponibles para jueves y viernes.', mediaUrl: 'https://images.unsplash.com/photo-1616394584738-fc6e612e71b9?w=600&q=80', status: 'published', publishedAt: now, likes: 215, comments: 19 },
      { id: 'p_d6', type: 'reel', title: 'Lifting facial manual: antes y después', caption: 'Relajación muscular y firmeza real en 45 minutos.', mediaUrl: 'https://images.unsplash.com/photo-1552693673-1bf958298935?w=600&q=80', status: 'published', publishedAt: now, likes: 529, comments: 47 },
      { id: 'p_d7', type: 'feed', title: 'Un espacio pensado para pausar y cuidarte', caption: 'Te esperamos en nuestro estudio con atención 1 a 1.', mediaUrl: 'https://images.unsplash.com/photo-1507652313519-d4e9174996dd?w=600&q=80', status: 'published', publishedAt: now, likes: 294, comments: 21 },
      { id: 'p_d8', type: 'feed', title: 'Rutina nocturna reparadora de invierno', caption: 'Programada para salir mañana 19:30 hs.', mediaUrl: 'https://images.unsplash.com/photo-1515377905703-c4788e51af15?w=600&q=80', status: 'scheduled', scheduledAt: now, likes: 0, comments: 0 },
      { id: 'p_d9', type: 'story', title: 'Recordatorio de turnos de sábado', caption: 'Secuencia de historias con link directo a reservas.', mediaUrl: 'https://images.unsplash.com/photo-1540555700478-4be289fbecef?w=600&q=80', status: 'pending_publish', scheduledAt: now, likes: 0, comments: 0 }
    ];
  }
  c.metrics = {
    followers: Math.max(18420, Number(c.metrics?.followers || 0)),
    followersStart: 16950,
    monthlyFollowersGoal: 800,
    reachMonthly: Math.max(64800, Number(c.metrics?.reachMonthly || 0)),
    engagementRate: 5.6,
    postsPublished: Math.max(22, Number(c.metrics?.postsPublished || 0)),
    dmsReceived: 94,
    dmsSent: 91,
    commentsReplied: 148
  };
  if ((c.monthlyStats || []).length < 3) {
    const baseNow = new Date();
    const mkMonth = (offset) => {
      const d = new Date(baseNow.getFullYear(), baseNow.getMonth() + offset, 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    };
    const m0 = mkMonth(0);
    const m1 = mkMonth(-1);
    const m2 = mkMonth(-2);
    c.monthlyStats = [
      { month: m0, label: formatMonthLabelEs(m0), followersStart: 17810, followersEnd: 18420, followersGain: 610, followersGoal: 800, postsPublished: 22, reelsPublished: 8, storiesPublished: 38, reachMonthly: 64800, engagementRate: 5.6, dmSalesCount: 19, updatedAt: now },
      { month: m1, label: formatMonthLabelEs(m1), followersStart: 17320, followersEnd: 17810, followersGain: 490, followersGoal: 500, postsPublished: 20, reelsPublished: 7, storiesPublished: 42, reachMonthly: 54200, engagementRate: 5.1, dmSalesCount: 14, updatedAt: now },
      { month: m2, label: formatMonthLabelEs(m2), followersStart: 16950, followersEnd: 17320, followersGain: 370, followersGoal: 400, postsPublished: 16, reelsPublished: 5, storiesPublished: 30, reachMonthly: 41900, engagementRate: 4.4, dmSalesCount: 9, updatedAt: now }
    ];
  }
  if ((c.objectives || []).length < 4) {
    c.objectives = [
      { id: 'obj_1', title: 'Publicaciones mensuales (Feed + Reels)', target: 24, current: 22, unit: 'posts', status: 'on_track' },
      { id: 'obj_2', title: 'Consultas de turnos por mensaje privado', target: 60, current: 54, unit: 'consultas', status: 'on_track' },
      { id: 'obj_3', title: 'Crecimiento de seguidores orgánicos', target: 1500, current: 1470, unit: 'seguidores', status: 'on_track' },
      { id: 'obj_4', title: 'Reservas confirmadas desde biografía', target: 40, current: 36, unit: 'turnos', status: 'on_track' }
    ];
  }
  if ((c.dms || []).length < 3) {
    c.dms = [
      { id: 'dm_d1', from: '@camila.mendez', message: 'Hola! Quería saber el valor del HydraFacial y si tienen turno para el viernes.', status: 'replied', reply: '¡Hola Camila! El HydraFacial Glow está $45.000 e incluye diagnóstico. El viernes tenemos 15:30 y 17:00 hs. ¿Cuál te queda mejor?', aiSuggestedReply: '¡Hola Camila! El HydraFacial Glow está $45.000. El viernes tenemos 15:30 y 17:00 hs. ¿Te reservo?', createdAt: now },
      { id: 'dm_d2', from: '@sofia.benitez', message: 'Buenas! Hacen envíos del sérum de vitamina C a Belgrano?', status: 'replied', reply: '¡Hola Sofía! Sí, hacemos envíos en el día a todo CABA. Te paso el link directo de nuestra tienda para que lo pidas.', aiSuggestedReply: '¡Hola Sofía! Sí, enviamos en el día a Belgrano.', createdAt: now },
      { id: 'dm_d3', from: '@valentina.r', message: 'Hola, qué duración tiene el lifting facial manual?', status: 'received', reply: '', aiSuggestedReply: '¡Hola Valentina! La sesión dura 45 minutos y los resultados se ven desde el primer día. ¿Querés que veamos disponibilidad esta semana?', createdAt: now }
    ];
  }
  if ((c.comments || []).length < 2) {
    c.comments = [
      { id: 'cm_d1', user: '@julieta.paz', postTitle: 'El secreto detrás del efecto Glow natural', text: 'Fui la semana pasada y me encantó la atención!', reply: '¡Gracias Juli! Te esperamos pronto ✨', createdAt: now },
      { id: 'cm_d2', user: '@martu.gomez', postTitle: '3 pasos para recuperar la luminosidad facial', text: 'Info de turnos porfa 🙌', reply: '¡Te escribimos por privado con los horarios disponibles!', createdAt: now }
    ];
  }
  return c;
}

export const DEFAULT_PORTAL_MUSIC = {
  youtubeUrl: 'https://www.youtube.com/watch?v=lTRiuFIWV54',
  videoId: 'lTRiuFIWV54',
  title: 'Lounge Studio Ambient',
  enabled: true,
  volume: 40
};

export function extractYoutubeVideoId(url) {
  const raw = String(url || '').trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(raw)) return raw;
  const m = raw.match(/(?:youtube\.com\/(?:watch\?.*v=|embed\/|shorts\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : '';
}

/** Un cliente por id: si la sincronización trajo el mismo cliente dos veces, queda el primero. */
export function dedupeClientsById(clients = []) {
  const seen = new Set();
  return clients.filter((c) => {
    if (!c?.id) return true;
    if (seen.has(c.id)) { console.warn(`[AGENCY-MANAGER] Cliente duplicado descartado: ${c.id}`); return false; }
    seen.add(c.id);
    return true;
  });
}

export function readAgencyDB() {
  if (!fs.existsSync(AGENCY_DB_PATH)) {
    const seed = createInitialSeed();
    seed.clients = seed.clients.map(c => enrichDemoClientIfNeeded(normalizeClientRecord(c)));
    seed.portalMusic = { ...DEFAULT_PORTAL_MUSIC };
    seed.supportTickets = [];
    seed.demoLeads = [];
    fs.writeFileSync(AGENCY_DB_PATH, JSON.stringify(seed, null, 2), 'utf-8');
    return seed;
  }
  try {
    let db;
    try {
      db = JSON.parse(fs.readFileSync(AGENCY_DB_PATH, 'utf-8'));
    } catch (readError) {
      // Nunca reemplazar clientes reales por la demo: intentar la última copia de seguridad.
      try {
        const corruptCopy = AGENCY_DB_PATH.replace(/\.json$/, `.ilegible-${Date.now()}.json`);
        fs.copyFileSync(AGENCY_DB_PATH, corruptCopy); // conservar el archivo dañado para recuperarlo a mano
      } catch {}
      const backup = readLatestAgencyBackup();
      if (!backup) throw readError;
      console.error('[AGENCY-MANAGER] agency-db.json ilegible; usando copia de seguridad:', backup.file);
      db = backup.db;
    }
    db.clients = dedupeClientsById(db.clients || []).map(c => enrichDemoClientIfNeeded(normalizeClientRecord(c)));
    if (typeof db.adminNotes !== 'string') db.adminNotes = '';
    if (!Array.isArray(db.supportTickets)) db.supportTickets = [];
    if (!Array.isArray(db.demoLeads)) db.demoLeads = [];
    if (!db.portalMusic || typeof db.portalMusic !== 'object' || db.portalMusic.videoId === 'jfKfPfyJRdk') {
      db.portalMusic = { ...DEFAULT_PORTAL_MUSIC };
    }
    return db;
  } catch (e) {
    console.error('[AGENCY-MANAGER] Error leyendo agency-db.json:', e.message);
    // Datos de emergencia marcados: saveAgencyDB se niega a guardarlos para no pisar los clientes reales.
    const fallback = createInitialSeed();
    Object.defineProperty(fallback, '__unsafeFallback', { value: true, enumerable: false });
    return fallback;
  }
}

const AGENCY_BACKUP_DIR = path.join(DATA_DIR, 'backups');
const AGENCY_BACKUP_KEEP = 72; // una copia por hora → ~3 días

function readLatestAgencyBackup() {
  try {
    // Solo las copias por hora y la más nueva primero: ordenando por nombre ganaban copias manuales viejas
    // ("agency-db-pre-limpieza-…" va después de "agency-db-2026-…") y se restauraba un estado de hace horas.
    const files = fs.readdirSync(AGENCY_BACKUP_DIR)
      .filter(f => /^agency-db-\d{4}-\d{2}-\d{2}-\d{2}\.json$/.test(f))
      .map(f => ({ f, t: fs.statSync(path.join(AGENCY_BACKUP_DIR, f)).mtimeMs }))
      .sort((a, b) => b.t - a.t)
      .map(x => x.f);
    for (const file of files) {
      try {
        return { file, db: JSON.parse(fs.readFileSync(path.join(AGENCY_BACKUP_DIR, file), 'utf-8')) };
      } catch {}
    }
  } catch {}
  return null;
}

/** Guarda como mucho una copia por hora del archivo actual antes de reemplazarlo. */
function backupAgencyDBHourly() {
  try {
    if (!fs.existsSync(AGENCY_DB_PATH)) return;
    const stamp = new Date().toISOString().slice(0, 13).replace('T', '-'); // AAAA-MM-DD-HH
    const target = path.join(AGENCY_BACKUP_DIR, `agency-db-${stamp}.json`);
    if (fs.existsSync(target)) return;
    const current = fs.readFileSync(AGENCY_DB_PATH, 'utf-8');
    JSON.parse(current); // solo respaldar un archivo válido
    fs.mkdirSync(AGENCY_BACKUP_DIR, { recursive: true });
    fs.writeFileSync(target, current, 'utf-8');
    const old = fs.readdirSync(AGENCY_BACKUP_DIR).filter(f => /^agency-db-.*\.json$/.test(f)).sort();
    for (const f of old.slice(0, Math.max(0, old.length - AGENCY_BACKUP_KEEP))) {
      try { fs.unlinkSync(path.join(AGENCY_BACKUP_DIR, f)); } catch {}
    }
  } catch (error) {
    console.warn('[AGENCY-MANAGER] No se pudo crear la copia de seguridad:', error.message);
  }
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

// Archivo local de lo que sale de la base viva por antigüedad: una línea JSON por publicación, por cliente.
// Se guarda una sola vez por id aunque una copia vieja de la nube la vuelva a traer.
export const AGENCY_ARCHIVE_DIR = path.join(DATA_DIR, 'archivo');
const archivedIdsByFile = new Map();
function archivedIdsFor(file) {
  if (archivedIdsByFile.has(file)) return archivedIdsByFile.get(file);
  const ids = new Set();
  try {
    for (const m of fs.readFileSync(file, 'utf-8').matchAll(/"id":"(post_[^"]+)"/g)) ids.add(m[1]);
  } catch {}
  archivedIdsByFile.set(file, ids);
  return ids;
}
export function archiveRetiredPosts(retired = []) {
  const byClient = new Map();
  for (const { clientId, post } of retired) {
    if (!post?.id) continue;
    const safe = String(clientId || 'sin-cliente').replace(/[^a-z0-9_-]/gi, '');
    if (!byClient.has(safe)) byClient.set(safe, []);
    byClient.get(safe).push(post);
  }
  if (!byClient.size) return;
  fs.mkdirSync(AGENCY_ARCHIVE_DIR, { recursive: true });
  for (const [safe, posts] of byClient) {
    const file = path.join(AGENCY_ARCHIVE_DIR, `publicaciones-${safe}.jsonl`);
    const ids = archivedIdsFor(file);
    const lines = [];
    for (const p of posts) {
      if (ids.has(p.id)) continue;
      ids.add(p.id);
      lines.push(JSON.stringify({ ...p, archivedLocallyAt: new Date().toISOString() }));
    }
    if (lines.length) fs.appendFileSync(file, lines.join('\n') + '\n', 'utf-8');
  }
}

/**
 * Compacta la base de la agencia para evitar saturar disco, red o base en la nube:
 * - Elimina miniaturas base64 (`data:image/...`) de posts (reemplaza por URL liviana de Cloudinary o limpia)
 * - Recorta historiales largos (DMs, comentarios, auditoría, estadísticas y notificaciones)
 */
export function compactAgencyDb(db) {
  if (!db || typeof db !== 'object') return db;
  // Lo viejo (descartadas >3 días, archivadas >30, publicadas >60) sale de la base viva y va al archivo local.
  // El freno de pérdidas masivas sabe que estas salidas son a propósito (__retiredPostIds).
  try {
    const { retired, retiredPostIds } = applyRetention(db);
    if (retired.length) archiveRetiredPosts(retired);
    Object.defineProperty(db, '__retiredPostIds', { value: retiredPostIds, enumerable: false, configurable: true, writable: true });
  } catch (e) { console.warn('[RETENCION]', e.message); }
  if (Array.isArray(db.notifications) && db.notifications.length > 80) {
    db.notifications = db.notifications.slice(0, 80);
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
    // Lo más nuevo va adelante (unshift): antes slice(-150) guardaba los 150 más viejos y borraba cada DM nuevo.
    if (Array.isArray(c.dms) && c.dms.length > 150) c.dms = c.dms.filter((d, i) => i < 150 || d?.status === 'queued_reply');
    if (Array.isArray(c.comments) && c.comments.length > 150) c.comments = c.comments.filter((d, i) => i < 150 || d?.status === 'queued_reply');
    if (Array.isArray(c.calendarAuditLog) && c.calendarAuditLog.length > 60) c.calendarAuditLog = c.calendarAuditLog.slice(0, 60);
    if (Array.isArray(c.statsHistory) && c.statsHistory.length > 90) c.statsHistory = c.statsHistory.slice(-90);
    if (Array.isArray(c.monthlyStats) && c.monthlyStats.length > 36) c.monthlyStats = c.monthlyStats.slice(0, 36);
  }
  return db;
}

// ── Guardado sin pisar cambios ajenos ─────────────────────────────────────────────────────────────
// Las rondas de DMs y comentarios leen la base, trabajan varios minutos con el navegador y antes guardaban su copia
// entera: borraban lo que el puente o el panel escribieron mientras tanto (un prospecto marcado "contactado" volvía
// atrás y se le mandaba el DM otra vez). Ahora se compara contra la copia leída al empezar (`base`) y se aplica sobre
// la base actual solo lo que ese proceso cambió.
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isPlainObj = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const listHasIds = list =>Array.isArray(list) && list.some(item => item && typeof item === 'object' && item.id);

/** Une una lista por id en tres vías: lo nuevo de este proceso, lo que cambió él y todo lo demás como está ahora. */
export function mergeListById(base = [], working = [], fresh = []) {
  const baseJson = new Map(base.filter(item => item?.id).map(item => [item.id, JSON.stringify(item)]));
  const workingById = new Map(working.filter(item => item?.id).map(item => [item.id, item]));
  const freshIds = new Set(fresh.filter(item => item?.id).map(item => item.id));
  const added = working.filter(item => item?.id && !baseJson.has(item.id) && !freshIds.has(item.id));
  const merged = [];
  for (const item of fresh) {
    if (!item?.id) { merged.push(item); continue; }
    const mine = workingById.get(item.id);
    if (mine && baseJson.has(item.id) && baseJson.get(item.id) !== JSON.stringify(mine)) merged.push(mine);
    else if (!mine && baseJson.has(item.id)) continue; // este proceso lo sacó
    else merged.push(item);
  }
  // Las listas con lo más nuevo adelante (unshift) reciben lo agregado adelante; las demás, al final.
  const prepend = added.length && working[0] && added.includes(working[0]);
  return prepend ? [...added, ...merged] : [...merged, ...added];
}

function mergeObjectChanges(base = {}, working = {}, fresh = {}, { numericDelta = false } = {}) {
  const out = { ...fresh };
  for (const key of new Set([...Object.keys(working || {}), ...Object.keys(base || {})])) {
    const b = base?.[key];
    const w = working?.[key];
    const f = fresh?.[key];
    if (sameJson(b, w)) continue; // este proceso no lo tocó: queda lo actual
    if (Array.isArray(w) && (listHasIds(w) || listHasIds(b) || listHasIds(f))) out[key] = mergeListById(Array.isArray(b) ? b : [], w, Array.isArray(f) ? f : []);
    // Métrica como diferencia; si no existía en la foto de este proceso cuenta como 0 (no se pisa lo que sumó otro).
    else if (numericDelta && typeof w === 'number' && (b === undefined || typeof b === 'number') && (f === undefined || typeof f === 'number')) out[key] = (f ?? 0) + (w - (b ?? 0));
    else if (key === 'metrics' && w && typeof w === 'object' && !Array.isArray(w)) out[key] = mergeObjectChanges(b || {}, w, f || {}, { numericDelta: true });
    // Objeto anidado que también existe en las otras copias (p. ej. avatarConfig): se unen sus claves. Antes ganaba el
    // objeto entero de este proceso y se perdían los looks que otro proceso agregó mientras tanto.
    else if (isPlainObj(w) && isPlainObj(b) && isPlainObj(f)) out[key] = mergeObjectChanges(b, w, f);
    else if (w === undefined) delete out[key];
    else out[key] = w;
  }
  return out;
}

/** Función pura (para tests): aplica sobre `fresh` lo que cambió entre `base` y `working`. */
export function mergeAgencyDbChanges(base, working, fresh) {
  const { clients: baseClients = [], ...baseRest } = base || {};
  const { clients: workingClients = [], ...workingRest } = working || {};
  const { clients: freshClients = [], ...freshRest } = fresh || {};
  const out = mergeObjectChanges(baseRest, workingRest, freshRest);
  const baseById = new Map(baseClients.filter(c => c?.id).map(c => [c.id, c]));
  const workingById = new Map(workingClients.filter(c => c?.id).map(c => [c.id, c]));
  const freshIds = new Set(freshClients.filter(c => c?.id).map(c => c.id));
  out.clients = freshClients.map(freshClient => {
    const mine = workingById.get(freshClient?.id);
    const before = baseById.get(freshClient?.id);
    if (!mine || !before || sameJson(before, mine)) return freshClient;
    return mergeObjectChanges(before, mine, freshClient);
  });
  for (const mine of workingClients) {
    if (mine?.id && !baseById.has(mine.id) && !freshIds.has(mine.id)) out.clients.push(mine);
  }
  return out;
}

const UNSAFE_FALLBACK_ERROR = 'Base de clientes ilegible: no se guardan datos de emergencia para no pisar los clientes reales. Revisá .agent/agency-db.json o restaurá una copia de .agent/backups/.';

/** Corre `fn` con el candado de la base tomado (entre procesos: puente, bots, herramientas). */
function withAgencyDbLock(fn) {
  const lockPath = `${AGENCY_DB_PATH}.lock`;
  const startedAt = Date.now();
  let lockFd;
  try {
    while (!lockFd) {
      try {
        lockFd = fs.openSync(lockPath, 'wx');
      } catch (error) {
        if (error.code !== 'EEXIST' || Date.now() - startedAt > 2_000) throw error;
        try {
          if (Date.now() - fs.statSync(lockPath).mtimeMs > 30_000) fs.unlinkSync(lockPath);
        } catch {}
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
      }
    }
    return fn();
  } finally {
    if (lockFd !== undefined) {
      try { fs.closeSync(lockFd); } catch {}
      try { fs.unlinkSync(lockPath); } catch {}
    }
  }
}

/**
 * Freno contra pérdidas masivas: el 29-dic una escritura con una copia de horas atrás borró ~400 publicaciones de golpe.
 * Si al guardar desaparecen más de MASS_LOSS_LIMIT publicaciones que no fueron borradas a propósito (sin lápida en
 * deletedPostIds), no se escribe: se guarda la copia rechazada en backups/ con quién la mandó y se lanza un error.
 * Para una limpieza grande intencional: KS_ALLOW_DB_SHRINK=1.
 */
const MASS_LOSS_LIMIT = 20;

/**
 * Une dos listas por id sin perder nada (sincronización PC ↔ nube): lo que está en una sola copia queda; si está en
 * las dos gana la publicada o la de fecha más nueva (updatedAt / publishedAt / finishedAt…), y ante empate la de la PC.
 */
export function unionByIdKeepNewest(local = [], incoming = []) {
  const ts = x => Math.max(...['updatedAt', 'publishedAt', 'finishedAt', 'approvedAt', 'rescheduledAt', 'captionRepairedAt', 'discardedAt', 'reviewedAt'].map(k => Date.parse(x?.[k] || 0) || 0));
  const incById = new Map(incoming.filter(x => x?.id).map(x => [x.id, x]));
  const out = [];
  const pos = new Map();
  for (const inc of incoming) {
    if (!inc?.id) { out.push(inc); continue; }
    if (pos.has(inc.id)) continue;
    pos.set(inc.id, out.push(inc) - 1);
  }
  for (const loc of local) {
    if (!loc?.id) continue;
    if (!pos.has(loc.id)) { pos.set(loc.id, out.push(loc) - 1); continue; }
    const inc = incById.get(loc.id);
    // Empate: gana la PC (es la que produce y publica). Si ganaba la entrante, una copia del panel tomada un
    // momento antes deshacía descartes y textos reparados que no llevan fecha (29-dic).
    const localWins = (loc.status === 'published' && inc.status !== 'published') || ts(loc) >= ts(inc);
    if (localWins) out[pos.get(loc.id)] = loc;
  }
  return out;
}
export function findMassPostLoss(currentText, nextDb, limit = MASS_LOSS_LIMIT) {
  const currentIds = new Set();
  for (const m of String(currentText || '').matchAll(/"id":\s*"(post_[^"]+)"/g)) currentIds.add(m[1]);
  if (currentIds.size <= limit) return null;
  const keep = new Set();
  for (const c of nextDb?.clients || []) {
    for (const p of c?.posts || []) if (p?.id) keep.add(p.id);
    for (const id of c?.deletedPostIds || []) keep.add(String(id || '').trim());
  }
  // Retiradas por antigüedad (db-retention): salen a propósito y quedan en el archivo local
  for (const id of nextDb?.__retiredPostIds || []) keep.add(id);
  const lost = [...currentIds].filter(id => !keep.has(id));
  return lost.length > limit ? { lost: lost.length, before: currentIds.size, sample: lost.slice(0, 5) } : null;
}

function guardAgainstMassLoss(nextDb) {
  if (process.env.KS_ALLOW_DB_SHRINK === '1' || !fs.existsSync(AGENCY_DB_PATH)) return;
  let currentText = '';
  try { currentText = fs.readFileSync(AGENCY_DB_PATH, 'utf-8'); } catch { return; }
  const loss = findMassPostLoss(currentText, nextDb);
  if (!loss) return;
  const who = (new Error().stack || '').split('\n').slice(2, 9).map(s => s.trim()).join(' | ');
  try {
    fs.mkdirSync(AGENCY_BACKUP_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    fs.writeFileSync(path.join(AGENCY_BACKUP_DIR, `rechazada-${stamp}.json`), JSON.stringify({ loss, who, pid: process.pid, argv: process.argv.slice(1, 3), db: nextDb }));
  } catch {}
  console.error(`[AGENCY-MANAGER] 🛑 Guardado rechazado: borraría ${loss.lost} de ${loss.before} publicaciones sin marcarlas como eliminadas. Origen: ${who}`);
  throw new Error(`Guardado rechazado: se perderían ${loss.lost} publicaciones de golpe (copia vieja de la base). La base actual quedó intacta.`);
}

/**
 * Lo que cambió en esta PC lleva la hora actual (ver db-change-stamps.mjs): sin esto, la copia vieja de la otra
 * PC empataba en fecha y ganaba al sincronizar. Llamarla solo con el candado tomado.
 */
function stampChangesAgainstDisk(nextDb) {
  if (!fs.existsSync(AGENCY_DB_PATH)) return;
  try {
    const prev = JSON.parse(fs.readFileSync(AGENCY_DB_PATH, 'utf-8'));
    stampChangedItems(prev, nextDb);
    if (!pcStampPaused) stampNewPostsOrigin(prev, nextDb, normalizePcId(process.env.KS_PC_ID));
  } catch {}
}

// Lo que llega de la nube no lo creó esta PC: mientras se importa no se marca con esta PC.
let pcStampPaused = 0;
export function withoutPcStamp(fn) {
  pcStampPaused++;
  try { return fn(); } finally { pcStampPaused--; }
}

/** Escribe el archivo de forma atómica. Llamarla solo con el candado tomado. */
function writeAgencyDbFile(serialized) {
  const tempPath = `${AGENCY_DB_PATH}.${process.pid}.tmp`;
  try {
    backupAgencyDBHourly();
    fs.writeFileSync(tempPath, serialized, 'utf-8');
    fs.renameSync(tempPath, AGENCY_DB_PATH);
  } finally {
    try { if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath); } catch {}
  }
}

/**
 * Relee la base y guarda solo los cambios de este proceso (ver arriba). Devuelve la base guardada.
 * Releer, mezclar y escribir van dentro del candado: si no, dos guardados a la vez podían mezclar sobre la misma
 * foto y el segundo pisaba al primero.
 */
export function saveAgencyDbChanges(base, working) {
  return withAgencyDbLock(() => {
    const fresh = readAgencyDB();
    // La marca es no enumerable y la mezcla no la copia: sin este control se guardaba la copia de emergencia.
    if (fresh?.__unsafeFallback) throw new Error(UNSAFE_FALLBACK_ERROR);
    const merged = mergeAgencyDbChanges(base, working, fresh);
    compactAgencyDb(merged);
    guardAgainstMassLoss(merged);
    stampChangesAgainstDisk(merged);
    writeAgencyDbFile(JSON.stringify(merged, null, 2));
    return merged;
  });
}

export function saveAgencyDB(db) {
  if (db && db.__unsafeFallback) throw new Error(UNSAFE_FALLBACK_ERROR);
  compactAgencyDb(db);
  withAgencyDbLock(() => { guardAgainstMassLoss(db); stampChangesAgainstDisk(db); writeAgencyDbFile(JSON.stringify(db, null, 2)); });
}

/**
 * Actualiza la base de forma atómica (lee la versión fresca, aplica la función y escribe)
 * todo dentro del mismo candado: evita que dos bots o pedidos simultáneos se pisen entre sí.
 */
export function updateAgencyDB(mutator) {
  return withAgencyDbLock(() => {
    const fresh = readAgencyDB();
    if (fresh?.__unsafeFallback) throw new Error(UNSAFE_FALLBACK_ERROR);
    const out = mutator(fresh);
    compactAgencyDb(fresh);
    guardAgainstMassLoss(fresh);
    stampChangesAgainstDisk(fresh);
    writeAgencyDbFile(JSON.stringify(fresh, null, 2));
    return out;
  });
}

export function sanitizeClientForPublic(client) {
  if (!client) return null;
  const { passwordHash, igCredential, metaInstagram, ...safe } = client;
  safe.igCredentialSaved = Boolean(igCredential?.data);
  safe.igCredentialSavedAt = igCredential?.savedAt || null;
  safe.metaInstagramConnected = Boolean(metaInstagram?.accessToken);
  safe.metaInstagramUsername = metaInstagram?.username || null;
  safe.metaInstagramId = metaInstagram?.igUserId || null;
  safe.metaInstagramExpiresAt = metaInstagram?.expiresAt || null;
  safe.igApiProvider = client.igApiProvider || 'auto';
  safe.metaTesterStatus = client.metaTester?.status || null;
  safe.metaTesterInvitedAt = client.metaTester?.invitedAt || null;
  safe.metaTesterHandle = client.metaTester?.handle ? String(client.metaTester.handle).replace(/^@+/, '').trim() : null;
  safe.enabledPanels = computeClientEnabledPanels(client);
  safe.botConfig = computeClientBotConfig(client);
  return safe;
}

export function createClientFromQuote(payload) {
  const db = readAgencyDB();
  const pricing = calculateQuotePrice(payload.plan || {}, getEffectivePricingConfig(db));

  const clientId = generateId('cli');
  const cleanHandle = String(payload.igHandle || payload.businessName || 'cliente')
    .replace(/^@/, '')
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .toLowerCase() || clientId;

  const profDir = path.join(BROWSER_PROFILES_DIR, clientId);
  const upDir = path.join(CLIENT_UPLOADS_DIR, clientId);
  fs.mkdirSync(profDir, { recursive: true });
  fs.mkdirSync(upDir, { recursive: true });

  const token = `tok_${crypto.randomBytes(16).toString('hex')}`;
  const now = new Date().toISOString();

  const objectives = [];
  const postsTarget = (planCount(payload.plan?.postsPerMonth, 12)) + (planCount(payload.plan?.reelsPerMonth, 4));
  objectives.push({
    id: generateId('obj'),
    title: payload.language === 'pt' ? 'Publicações mensais contratadas' : 'Publicaciones mensuales contratadas',
    target: postsTarget,
    current: 0,
    unit: 'posts',
    status: 'on_track'
  });

  if (Array.isArray(payload.objectives) && payload.objectives.length > 0) {
    for (const obj of payload.objectives) {
      if (!obj || !obj.title) continue;
      objectives.push({
        id: generateId('obj'),
        title: String(obj.title).slice(0, 120),
        target: Number(obj.target) || 100,
        current: 0,
        unit: String(obj.unit || '%').slice(0, 20),
        status: 'on_track'
      });
    }
  } else if (payload.primaryGoal) {
    objectives.push({
      id: generateId('obj'),
      title: String(payload.primaryGoal).slice(0, 120),
      target: 100,
      current: 0,
      unit: '%',
      status: 'on_track'
    });
  }

  const newClient = {
    id: clientId,
    name: String(payload.name || 'Cliente').trim(),
    businessName: String(payload.businessName || 'Mi Marca').trim(),
    email: String(payload.email || '').trim().toLowerCase(),
    passwordHash: hashPassword(payload.password),
    token,
    country: payload.country || 'AR',
    language: payload.language || 'es',
    igHandle: cleanHandle,
    igConnected: false,
    browserProfileDir: profDir,
    sessionFile: `instagram_auth_${cleanHandle}.json`,
    brandTone: payload.brandTone || '',
    targetAudience: payload.targetAudience || '',
    category: payload.category || '',
    accountType: payload.accountType === 'personal' ? 'personal' : (payload.accountType === 'business' ? 'business' : (String(payload.category || '').trim().toLowerCase() === 'marca personal' ? 'personal' : '')),
    niche: payload.niche || '',
    nicheDossier: payload.nicheDossier ? normalizeNicheDossier(payload.nicheDossier, { niche: payload.niche || '' }) : null,
    referredBy: referredByFor(db.clients, payload.referralCode, { exceptEmail: payload.email }),
    accessNotes: payload.accessNotes || '',
    status: 'pending_setup',
    createdAt: now,
    plan: {
      postsPerMonth: planCount(payload.plan?.postsPerMonth, 12),
      reelsPerMonth: planCount(payload.plan?.reelsPerMonth, 4),
      storiesPerDay: planCount(payload.plan?.storiesPerDay, 2),
      contentCreation: Object.hasOwn(getEffectivePricingConfig(db).contentCreationMultiplier || {}, String(payload.plan?.contentCreation ?? ''))
        ? payload.plan.contentCreation
        : 'hybrid',
      communityManagement: Boolean(payload.plan?.communityManagement),
      dmAutomation: Boolean(payload.plan?.dmAutomation),
      growthOutreach: Boolean(payload.plan?.growthOutreach),
      includeWebBundle: Boolean(payload.plan?.includeWebBundle),
      platforms: Array.isArray(payload.plan?.platforms) && payload.plan.platforms.length > 0
        ? payload.plan.platforms
        : ['instagram'],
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
    enabledPanels: {
      redes: false,
      dms: false,
      tienda: false,
      landing: false,
      ads: false,
      automation: false
    },
    extras: [],
    objectives,
    metrics: {
      followers: Number(payload.currentFollowers) || 0,
      followersStart: Number(payload.currentFollowers) || 0,
      reachMonthly: 0,
      engagementRate: 0,
      postsPublished: 0,
      dmsReceived: 0,
      dmsSent: 0,
      commentsReplied: 0
    },
    uploads: [],
    contentRequests: [],
    posts: [],
    dms: [],
    comments: []
  };

  db.clients.unshift(newClient);
  db.quotes.unshift({
    id: generateId('quo'),
    clientId,
    businessName: newClient.businessName,
    email: newClient.email,
    pricing,
    status: 'accepted',
    createdAt: now
  });

  addAdminNotification(db, {
    clientId,
    clientName: newClient.businessName,
    type: 'new_client',
    message: `${newClient.name} (${newClient.businessName}) aceptó presupuesto de US$ ${pricing.totalUSD}/mes para @${cleanHandle}.${newClient.email ? ` Email: ${newClient.email}.` : ''} Falta el pago.`,
    createdAt: now
  });
  const refNotice = referralNotification(newClient);
  if (refNotice) addAdminNotification(db, { ...refNotice, createdAt: now });

  saveAgencyDB(db);
  return { client: sanitizeClientForPublic(newClient), token, pricing };
}

export function authenticateClient(email, password) {
  const db = readAgencyDB();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const client = db.clients.find(c => c.email === cleanEmail);
  if (!client || !verifyPassword(password, client.passwordHash)) return null;
  if (!String(client.passwordHash || '').startsWith('scrypt$')) {
    client.passwordHash = hashPassword(password);
    saveAgencyDB(db);
  }
  if (!client) return null;
  if (!client.token) {
    client.token = `tok_${crypto.randomBytes(16).toString('hex')}`;
    saveAgencyDB(db);
  }
  return { client: sanitizeClientForPublic(client), token: client.token };
}

export function getClientByToken(token) {
  if (!token) return null;
  const db = readAgencyDB();
  return db.clients.find(c => c.token === token) || null;
}

// Notificación en el admin + aviso a Telegram para altas, pagos y comprobantes.
// Acepta (db, { clientId, clientName, type, message }) y la forma vieja (db, type, title, message).
export function addAdminNotification(db, input, title, message) {
  const { notification } = notifyAdmin(db, input, { max: 100, title, message });
  return notification;
}

const ALLOWED_CLIENT_UPLOAD_EXTS = new Set([
  '.jpg', '.jpeg', '.png', '.webp', '.gif',
  '.mp4', '.mov', '.webm', '.m4v',
  '.mp3', '.wav', '.m4a', '.ogg',
  '.pdf'
]);

function resolveSafeClientUploadPath(clientId, filename, fallbackName) {
  const safeClientId = String(path.basename(String(clientId || ''))).replace(/[^a-zA-Z0-9._-]/g, '');
  if (!safeClientId || safeClientId === '.' || safeClientId === '..') {
    throw new Error('Identificador de cliente inválido para subir archivos.');
  }
  const baseRoot = path.resolve(CLIENT_UPLOADS_DIR);
  const clientDir = path.resolve(baseRoot, safeClientId);
  if (!clientDir.startsWith(baseRoot + path.sep)) {
    throw new Error('Ruta de cliente no permitida.');
  }
  const cleaned = path.basename(String(filename || fallbackName)).replace(/[^a-zA-Z0-9._-]/g, '_');
  const ext = path.extname(cleaned).toLowerCase();
  if (!ALLOWED_CLIENT_UPLOAD_EXTS.has(ext)) {
    throw new Error(`Tipo de archivo no permitido (${ext || 'sin extensión'}). Solo se aceptan imágenes, videos, audios o PDF.`);
  }
  if (!fs.existsSync(clientDir)) fs.mkdirSync(clientDir, { recursive: true });
  const safeName = `${Date.now()}_${cleaned}`;
  const absPath = path.resolve(clientDir, safeName);
  if (!absPath.startsWith(clientDir + path.sep)) {
    throw new Error('Ruta de archivo no permitida.');
  }
  return { safeClientId, safeName, absPath, url: `/agency-uploads/${safeClientId}/${safeName}` };
}

export function saveClientUploadFile(clientId, filename, base64Data) {
  const { safeName, absPath, url } = resolveSafeClientUploadPath(clientId, filename, 'asset.jpg');
  const cleanBase64 = String(base64Data).replace(/^data:[^;]+;base64,/, '');
  fs.writeFileSync(absPath, Buffer.from(cleanBase64, 'base64'));
  return { filename: safeName, absPath, url };
}

/** Texto de relleno que la IA a veces devuelve copiando el ejemplo del prompt ("primera frase natural"…): se descarta. */
const SCHEMA_ECHO_RE = /^(primera frase (natural|gancho)|descripci[oó]n completa lista para instagram|frase cta|t[ií]tulo|gancho|caption|hook)\.?$/i;
export function notSchemaEcho(value) {
  const v = String(value || '').trim();
  if (!v) return '';
  if (SCHEMA_ECHO_RE.test(v) || /primera frase natural|descripci[oó]n completa lista para instagram/i.test(v)) return '';
  return v;
}

export function saveRawClientUploadFile(clientId, filename, buffer) {
  const { safeName, absPath, url } = resolveSafeClientUploadPath(clientId, filename, 'video.mp4');
  fs.writeFileSync(absPath, buffer);
  return { filename: safeName, absPath, sizeBytes: buffer.length, url };
}

export function generateAiDmReply(client, incomingMessage, senderUsername = '') {
  const msg = String(incomingMessage || '').toLowerCase();
  const biz = client?.businessName || 'nuestro estudio';
  const lang = client?.language === 'pt' ? 'pt' : client?.language === 'en' ? 'en' : 'es';
  const nameHint = senderUsername ? `@${String(senderUsername).replace(/^@/, '')}` : '';

  if (lang === 'pt') {
    if (/pre[çc]o|valor|quanto|custa|plano/i.test(msg)) {
      return `Olá ${nameHint}! ✨ Na ${biz} temos opções personalizadas para o seu objetivo. Quer que eu te envie os detalhes e horários disponíveis hoje?`;
    }
    if (/hor[aá]rio|agend|turno|dispon/i.test(msg)) {
      return `Oi ${nameHint}! 📅 Temos horários disponíveis esta semana na ${biz}. Qual dia e período ficam melhores para você?`;
    }
    return `Olá ${nameHint}! 💖 Obrigado por entrar em contato com a ${biz}. Como podemos ajudar você hoje?`;
  }

  if (lang === 'en') {
    if (/price|cost|how much|plan|rate/i.test(msg)) {
      return `Hi ${nameHint}! ✨ At ${biz} we tailor every option to your goals. Would you like me to share our current availability and packages?`;
    }
    if (/book|schedule|appointment|time|slot/i.test(msg)) {
      return `Hey ${nameHint}! 📅 We have open slots this week at ${biz}. Which day works best for you?`;
    }
    return `Hi ${nameHint}! 💖 Thanks for reaching out to ${biz}. How can we help you today?`;
  }

  if (/precio|cu[aá]nto|valor|sale|info|plan|promo/i.test(msg)) {
    return `¡Hola ${nameHint}! ✨ Gracias por escribir a ${biz}. Tenemos disponibilidad y promos vigentes esta semana. ¿Te paso las opciones y valores por acá?`;
  }
  if (/turno|horario|s[aá]bado|disponib|agend|reserv/i.test(msg)) {
    return `¡Hola ${nameHint}! 📅 Sí, contamos con turnos disponibles en ${biz}. ¿Qué día y franja horaria te queda más cómoda para reservarte?`;
  }
  if (/ubic|d[oó]nde|direcci[oó]n|zona/i.test(msg)) {
    return `¡Hola ${nameHint}! 📍 Estamos atendiendo en ${biz} con cita previa. ¿Querés que te pase la ubicación exacta y horarios disponibles?`;
  }
  return `¡Hola ${nameHint}! 💖 Gracias por contactarte con ${biz}. Contanos qué estás buscando y te asesoramos personalmente al instante.`;
}

export function generateAccountGrowthAudit(client) {
  const snap = client?.instagramSnapshot || {};
  const handle = String(client?.igHandle || snap.handle || '').replace(/^@/, '').trim();
  const biz = client?.businessName || 'Tu Marca';
  const niche = client?.niche || 'Servicios Profesionales';
  const currentName = snap.profileName || biz;
  const currentBio = snap.bio || '';
  const followers = Number(snap.followers ?? client?.metrics?.followers ?? 0);
  const following = Number(snap.following ?? 0);
  const postsTotal = Number(snap.postsTotal ?? client?.metrics?.postsPublished ?? 0);
  const engagement = Number(client?.metrics?.engagementRate ?? 0);

  // 1. Evaluación de Nombre / @handle
  const dotCount = (handle.match(/[._]/g) || []).length;
  const hasNumbers = /\d{2,}/.test(handle);
  const nameHasNicheKeyword = currentName.toLowerCase().includes(niche.split(' ')[0].toLowerCase()) || currentName.includes('|') || currentName.includes('·');
  const needsNameChange = dotCount >= 2 || hasNumbers || !nameHasNicheKeyword;

  const cleanSlug = biz.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '').slice(0, 16);
  const nicheKey = niche.split(/[&,]/)[0].trim();

  const nameRecommendations = [
    `${biz} | ${nicheKey}`,
    `${biz} · Especialistas en ${nicheKey}`,
    hasNumbers || dotCount >= 2 ? `Sugerencia @handle: @${cleanSlug}.ok o @${cleanSlug}oficial` : `Mantener @${handle} y optimizar el Nombre visible con "${biz} | ${nicheKey}"`
  ];

  // 2. Evaluación de Descripción / Bio
  const bioIssues = [];
  if (!currentBio || currentBio.length < 25) bioIssues.push('Falta una biografía clara visible en el escaneo o es demasiado breve.');
  if (!/dm|mensaje|turnos|link|wa\.me|whatsapp|tienda|compr/i.test(currentBio)) bioIssues.push('No tiene un Llamado a la Acción (CTA) claro hacia DM o Link.');
  if (!/env[ií]o|argentina|brasil|caba|palermo|online|100%|años|especial/i.test(currentBio)) bioIssues.push('Falta diferenciador geográfico o propuesta de valor específica.');

  const isSalesNiche = /tienda|venta|ropa|moda|indumentaria|est[eé]tica|cosmet|ecom|producto|fit|shop|store|calzado|accesor/i.test(`${niche} ${biz}`);
  const recommendedBio = isSalesNiche
    ? `✨ ${nicheKey} con identidad propia\n🚀 Calidad premium · Atención personalizada\n🛒 Comprá online 24/7 o consultanos por stock\n👇 Pedí catálogo / asesoría por DM o en el link`
    : `✨ Ayudamos a lograr resultados reales en ${nicheKey}\n🎯 Método probado + acompañamiento profesional\n📍 Atención presencial y online\n👇 Escribinos "INFO" por DM o reservá tu lugar abajo`;

  // 3. Score de Salud & Diagnóstico de Crecimiento
  let score = 52;
  if (followers >= 1000) score += 10;
  if (followers >= 10000) score += 8;
  if (engagement >= 3) score += 10;
  if (postsTotal >= 12) score += 8;
  if (client?.igConnected) score += 7;
  if (!needsNameChange) score += 5;
  score = Math.min(98, score);

  const bottlenecks = [];
  if (!client?.igConnected) bottlenecks.push('La sesión de Instagram aún no está conectada en el perfil de navegador local.');
  if (following > followers && followers > 0) bottlenecks.push(`Relación seguidos/seguidores desbalanceada (${following} seguidos vs ${followers} seguidores): conviene priorizar contenido de descubrimiento (Reels).`);
  if (postsTotal < 15) bottlenecks.push('Bajo volumen histórico de piezas publicadas: aumentar cadencia a 4 Reels + 3 Feed semanales.');
  if (bioIssues.length) bottlenecks.push(...bioIssues);

  const growthRoadmap = [
    `1. Optimización de Perfil: ${needsNameChange ? 'Actualizar Nombre visible con palabra clave del rubro + aplicar la Bio recomendada.' : 'Aplicar CTA directo a DM en la Bio.'}`,
    `2. Motor de Alcance (Reels): Publicar 3-4 Reels/semana con gancho en los primeros 2 segundos y palabra clave en DM.`,
    `3. Captura & Conversión: ${isSalesNiche ? 'Implementar Tienda Online en TiendaCloud + catálogo conectado al link de la bio.' : 'Conectar una Landing Page personalizada para convertir visitas del perfil en turnos/leads.'}`,
    `4. Aceleración Paga: Activar Meta Ads (tráfico a DM / Landing) + Google Ads de búsqueda local para multiplicar consultas.`
  ];

  const today = new Date().toISOString().slice(0, 10);
  const allPosts = Array.isArray(client?.posts) ? client.posts : [];
  const publishedPosts = allPosts.filter(p => p.status === 'published');
  const publishedToday = publishedPosts.filter(p => String(p.publishedAt || '').startsWith(today)).length;
  const weekAgoMs = Date.now() - 7 * 86400_000;
  const publishedLast7d = publishedPosts.filter(p => new Date(p.publishedAt || 0).getTime() >= weekAgoMs).length;
  const allDms = Array.isArray(client?.dms) ? client.dms : [];
  const dmsRepliedToday = allDms.filter(d => d.direction === 'sent' && String(d.timestamp || '').startsWith(today)).length;
  const unreadDmsCount = allDms.filter(d => d.direction === 'received' && (d.status === 'unread' || d.status === 'ai_drafted')).length;
  const followersStart = Number(client?.metrics?.followersStart || followers || 0);
  const followersGain = followersStart > 0 ? (followers - followersStart) : 0;
  const dmSalesCount = Number(client?.metrics?.dmSalesCount || allDms.filter(d => d.saleGenerated).length || 0);
  const statsDaysCount = Array.isArray(client?.statsHistory) ? client.statsHistory.length : 0;
  const consistencyPct = Math.min(100, Math.round(((Math.min(publishedLast7d, 5) / 5) * 60) + ((unreadDmsCount === 0 ? 1 : 0.4) * 20) + ((statsDaysCount >= 3 ? 1 : statsDaysCount / 3) * 20)));

  const dailyProgress = [
    { label: 'Publicaciones Hoy', current: publishedToday, target: 1, unit: 'post' },
    { label: 'Constancia Semanal (7d)', current: publishedLast7d, target: 5, unit: 'posts' },
    { label: 'DMs Respondidos Hoy', current: dmsRepliedToday, target: Math.max(1, dmsRepliedToday + unreadDmsCount), unit: 'DMs' },
    { label: 'Ventas por DM (Mes)', current: dmSalesCount, target: 10, unit: 'ventas' }
  ];

  return {
    scannedAt: new Date().toISOString(),
    score,
    consistencyPct,
    followersStart,
    followersGain,
    dailyProgress,
    handle,
    currentName,
    currentBio: currentBio || '(Sin bio detectada — ejecutá "Recolectar Datos de IG" con sesión activa para leerla en vivo)',
    followers,
    following,
    postsTotal: publishedPosts.length,
    igPostsTotal: Number(snap.postsTotal ?? client?.metrics?.igPostsTotal ?? 0),
    needsNameChange,
    nameReason: needsNameChange
      ? 'El nombre visible o @usuario no incluye palabra clave buscable del rubro o contiene separadores/números que restan claridad.'
      : 'El @usuario es limpio; solo conviene reforzar el Nombre visible con tu palabra clave principal.',
    nameRecommendations,
    bioIssues,
    recommendedBio,
    bottlenecks,
    growthRoadmap,
    recommendedUpsell: isSalesNiche ? 'srv_tiendacloud' : 'srv_landingpage'
  };
}

export function computeWalletSummary(db) {
  const clients = db?.clients || [];
  let totalCollectedUSD = 0;
  let pendingCollectionUSD = 0;
  let overdueCount = 0;
  const recentPayments = [];
  const upcomingDueDates = [];
  const pendingPayments = [];
  const completedSales = [];

  for (const c of clients) {
    const b = c.billing || {};
    const amt = Number(b.amountDueUSD ?? c.plan?.monthlyPriceUSD ?? 0);
    if (b.paymentStatus === 'paid') totalCollectedUSD += amt;
    else {
      pendingCollectionUSD += amt;
      if (b.paymentStatus === 'overdue') overdueCount++;
    }
    if (b.dueDate) {
      upcomingDueDates.push({
        clientId: c.id,
        businessName: c.businessName,
        dueDate: b.dueDate,
        amountUSD: amt,
        paymentStatus: b.paymentStatus || 'pending'
      });
    }
    for (const p of b.payments || []) {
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
      if (p.status === 'pending_verification') {
        pendingPayments.push(entry);
      } else if (p.status === 'approved' || p.status === 'paid') {
        completedSales.push(entry);
      }
    }
  }

  // Sumar extras / servicios / órdenes públicas
  for (const q of db?.quotes || []) {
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

  recentPayments.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  pendingPayments.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  completedSales.sort((a, b) => String(b.approvedAt || b.createdAt || '').localeCompare(String(a.approvedAt || a.createdAt || '')));
  upcomingDueDates.sort((a, b) => String(a.dueDate || '').localeCompare(String(b.dueDate || '')));

  return {
    totalCollectedUSD,
    pendingCollectionUSD,
    overdueCount,
    totalMRR: clients.reduce((s, c) => s + Number(c.billing?.amountDueUSD ?? c.plan?.monthlyPriceUSD ?? 0), 0),
    recentPayments: recentPayments.slice(0, 8),
    upcomingDueDates: upcomingDueDates.slice(0, 8),
    pendingPayments,
    completedSales: completedSales.slice(0, 50)
  };
}

export function loadAuroraEnvKey(name) {
  if (process.env[name]) return process.env[name].trim();
  const envPaths = [
    path.resolve(__dirname, '.env.local'),
    path.resolve(__dirname, '../.env.local'),
    path.resolve(__dirname, '../aurora-os/.env.aurora'),
    path.resolve(__dirname, '../../aurora-os/.env.aurora')
  ];
  for (const p of envPaths) {
    if (!fs.existsSync(p)) continue;
    const raw = fs.readFileSync(p, 'utf-8');
    const m = raw.match(new RegExp(`^${name}=(.+)$`, 'm'));
    if (m && m[1]?.trim()) return m[1].trim().replace(/^(['"])(.*)\1$/, '$2');
  }
  return '';
}

const VISION_CACHE_FILE = path.join(DATA_DIR, 'vision-copy-cache.json');

function readVisionCache() {
  try {
    if (fs.existsSync(VISION_CACHE_FILE)) return JSON.parse(fs.readFileSync(VISION_CACHE_FILE, 'utf-8'));
  } catch {}
  return {};
}

function saveVisionCache(cache) {
  try { fs.writeFileSync(VISION_CACHE_FILE, JSON.stringify(cache, null, 2)); } catch {}
}

async function resolveImageToBase64(imageUrl) {
  const cleanUrl = String(imageUrl || '').trim();
  if (cleanUrl.startsWith('/agency-uploads/')) {
    const rel = cleanUrl.replace(/^\/agency-uploads\//, '');
    const abs = path.join(CLIENT_UPLOADS_DIR, rel);
    if (fs.existsSync(abs)) {
      const ext = path.extname(abs).toLowerCase();
      const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      return { mime, base64: fs.readFileSync(abs).toString('base64') };
    }
  }
  if (/^https?:\/\//i.test(cleanUrl)) {
    const resp = await fetch(cleanUrl);
    if (resp.ok) {
      const mime = resp.headers.get('content-type')?.split(';')[0] || 'image/jpeg';
      const buf = Buffer.from(await resp.arrayBuffer());
      return { mime, base64: buf.toString('base64') };
    }
  }
  return null;
}

export function isPersonalAccount(client = {}) {
  if (client?.accountType === 'personal') return true;
  if (client?.accountType === 'business') return false;
  const cat = String(client?.category || '').trim().toLowerCase();
  return cat === 'marca personal' || cat === 'cuenta personal' || cat === 'personal';
}

export async function analyzeImageAndDraftCopy({ imageUrl, client, format = 'feed', notes = '' }) {
  const isPersonal = isPersonalAccount(client);
  const cacheKey = crypto.createHash('sha256').update(`${client?.id}|${isPersonal ? 'p' : 'b'}|${format}|${imageUrl}|${notes}|${client?.niche || ''}|${client?.aiContentBrief || ''}`).digest('hex').slice(0, 16);
  const cache = readVisionCache();
  if (cache[cacheKey]) {
    return { ...cache[cacheKey], cached: true };
  }

  const geminiKey = loadAuroraEnvKey('GEMINI_API_KEY');
  const biz = client?.businessName || (isPersonal ? 'esta cuenta personal' : 'nuestra marca');
  const category = client?.category || (isPersonal ? 'Marca personal' : (client?.niche || 'servicios'));
  const niche = String(client?.niche || '').trim() || (isPersonal ? '' : 'servicios');
  const tone = client?.brandTone || (isPersonal ? 'natural, cercano y auténtico en primera persona' : 'cercano, elegante y profesional');
  const lang = client?.language === 'pt' ? 'portugués' : client?.language === 'en' ? 'inglés' : 'español rioplatense/neutro';
  const aiBrief = client?.aiContentBrief ? ` Instrucciones permanentes de la cuenta: ${client.aiContentBrief}.` : '';

  let result = null;
  if (geminiKey) {
    try {
      const img = await resolveImageToBase64(imageUrl);
      const promptText = isPersonal
        ? `Sos redactor de contenido para la CUENTA PERSONAL "${biz}" (tipo: cuenta personal / no comercial, tono: ${tone}, idioma: ${lang}, formato: ${format})${niche ? `. Temas habituales declarados: ${niche}` : ''}. ${notes ? `Indicaciones: ${notes}.` : ''}${aiBrief}
Reglas obligatorias:
- Escribí en primera persona, natural y auténtico, acorde EXCLUSIVAMENTE a lo que se ve en la imagen y las indicaciones.
- NO hables de estética, clínica, tratamientos, servicios ni vendas nada salvo que la imagen o las indicaciones lo pidan explícitamente.
- NO pongas CTA comercial de venta ni "escribinos por DM y te asesoramos".
Respondé SOLO JSON válido: {"visualSummary":"qué se ve en la foto en 1 frase","title":"título corto","caption":"descripción breve y natural en primera persona acorde a la foto + pregunta opcional para conversar","ctaDm":""}`
        : `Sos el Director Creativo de Marketing de Karen Studio. Analizá la imagen adjunta para el cliente "${biz}" (categoría: ${category}, rubro: ${niche}, tono: ${tone}, idioma: ${lang}, formato: ${format}). ${notes ? `Indicaciones: ${notes}.` : ''}${aiBrief} Respondé SOLO JSON válido: {"visualSummary":"qué se ve en la foto en 1 frase","title":"título corto","caption":"copy persuasivo de 3 párrafos breves acorde a lo que muestra la foto + CTA directo a DM","ctaDm":"frase CTA a DM"}`;

      const parts = [{ text: promptText }];
      if (img?.base64) parts.push({ inline_data: { mime_type: img.mime, data: img.base64 } });

      const gemRes = await callGeminiWithFallback({ apiKey: geminiKey, parts, temperature: 0.65, maxOutputTokens: 450, json: true });
      if (gemRes?.text) {
        const parsed = extractJsonFromText(gemRes.text);
        if (parsed?.caption) {
          result = { ...parsed, engine: `Aurora Vision Agent (${gemRes.model})`, cached: false };
        }
      }
    } catch (e) {
      console.warn('[VISION-AGENT] Fallback por error:', e.message);
    }
  }

  if (!result) {
    result = isPersonal
      ? {
          visualSummary: notes ? `Momento personal: ${notes}` : `Publicación personal de ${biz}`,
          title: notes ? notes.slice(0, 65) : `Un momento con ${biz}`,
          caption: notes ? `${notes} ✨` : `Un nuevo momento compartido con ustedes ✨`,
          ctaDm: '',
          engine: 'Aurora CMO Fallback',
          cached: false
        }
      : {
          visualSummary: notes ? `Pieza visual del cliente sobre: ${notes}` : `Contenido visual de ${biz} (${niche}) listo para publicar`,
          title: notes ? notes.slice(0, 65) : `Claves y resultados en ${niche}`,
          caption: `Cada detalle habla por ${biz} ✨\n\n${notes ? notes + '\n\n' : ''}Cuando trabajás con constancia y propósito, tu marca se vuelve la primera opción en ${niche}.\n\n💬 Escribinos por DM y te asesoramos personalmente.`,
          ctaDm: '💬 Escribinos por DM y te asesoramos personalmente.',
          engine: 'Aurora CMO Fallback',
          cached: false
        };
  }

  cache[cacheKey] = result;
  saveVisionCache(cache);
  return result;
}

export async function runTrainedMarketingAgent({ client, prompt, format = 'feed' }) {
  const cleanPrompt = String(prompt || '').trim();
  const cacheKey = crypto.createHash('sha256').update(`mkt|${client?.id}|${format}|${cleanPrompt}`).digest('hex').slice(0, 16);
  const cache = readVisionCache();
  if (cache[cacheKey]) {
    return { ...cache[cacheKey], cached: true };
  }

  const geminiKey = loadAuroraEnvKey('GEMINI_API_KEY');
  const isPersonal = isPersonalAccount(client);
  const biz = client?.businessName || (isPersonal ? 'esta cuenta personal' : 'la marca');
  const category = client?.category || (isPersonal ? 'Marca personal' : (client?.niche || 'marketing y ventas'));
  const niche = String(client?.niche || '').trim() || (isPersonal ? 'cuenta personal' : 'marketing y ventas');
  const tone = client?.brandTone || (isPersonal ? 'natural, cercano y auténtico' : 'estratégico, elegante y cercano');
  const audience = client?.targetAudience || (isPersonal ? 'seguidores y comunidad' : 'clientes ideales');
  const aiBrief = client?.aiContentBrief ? ` Instrucciones permanentes de la cuenta: ${client.aiContentBrief}.` : '';

  const systemPrompt = isPersonal
    ? `Sos el Asistente de Contenido de Karen Studio. Esta es una CUENTA PERSONAL (no comercial): ${biz} | Categoría: ${category} | Temas: ${niche} | Tono: ${tone} | Comunidad: ${audience} | Formato foco: ${format}.${aiBrief} No propongas ventas, turnos ni mensajes de estética/servicios que no correspondan a la cuenta.`
    : buildTrainedSystemPrompt('marketing_consultant', {
        niche,
        client,
        extraRules: `Cliente actual: ${biz} | Categoría: ${category} | Rubro: ${niche} | Tono: ${tone} | Público: ${audience} | Formato foco: ${format}.${aiBrief} Sé conciso, accionable y enfocado en conversión a DM y crecimiento real.`
      });
  const sysPrompt = `${systemPrompt}\n\nPedido del admin: ${cleanPrompt}`;

  const pooled = await callFreeLlmApi({ systemPrompt, userPrompt: cleanPrompt, profile: 'marketing', temperature: 0.6, maxTokens: 500 });
  if (pooled?.text) {
    const out = { answer: pooled.text, engine: `FreeLLMAPI Pool (${pooled.model})`, cached: false };
    cache[cacheKey] = out;
    saveVisionCache(cache);
    return out;
  }

  if (geminiKey) {
    try {
      const gemRes = await callGeminiWithFallback({ apiKey: geminiKey, parts: [{ text: sysPrompt }], temperature: 0.6, maxOutputTokens: 500 });
      if (gemRes?.text) {
        const out = { answer: gemRes.text, engine: `Aurora Marketing Specialist (${gemRes.model})`, cached: false };
        cache[cacheKey] = out;
        saveVisionCache(cache);
        return out;
      }
    } catch (e) {
      console.warn('[MARKETING-AGENT] Fallback:', e.message);
    }
  }
  throw new Error(geminiKey
    ? 'La IA de marketing no respondió en este momento (cuota o demora). Probá de nuevo en unos segundos.'
    : 'La IA de marketing no está disponible. Configurá GEMINI_API_KEY para usar este consultor.');
}

export async function generateCopyAndCtaWithAI({ client, topic = '', format = 'feed', brief = '', imageUrl = '' }) {
  const geminiKey = loadAuroraEnvKey('GEMINI_API_KEY');
  const isPersonal = isPersonalAccount(client);
  const biz = client?.businessName || (isPersonal ? 'esta cuenta personal' : 'nuestra marca');
  const category = client?.category || (isPersonal ? 'Marca personal' : (client?.niche || 'servicios'));
  const niche = String(client?.niche || '').trim() || (isPersonal ? '' : 'servicios');
  const tone = client?.brandTone || (isPersonal ? 'natural, cercano y auténtico en primera persona' : 'estratégico, elegante y cercano');
  const lang = client?.language === 'pt' ? 'portugués' : client?.language === 'en' ? 'inglés' : 'español rioplatense/neutro';
  const aiBrief = client?.aiContentBrief ? ` Instrucciones permanentes de la cuenta: ${client.aiContentBrief}.` : '';
  const targetTopic = String(topic || niche || biz).replace(/^(REEL|FEED|STORY|HISTORIA):\s*/i, '').trim();

  const promptText = isPersonal
    ? `Sos redactor de captions para la CUENTA PERSONAL "${biz}" (tipo: cuenta personal / NO comercial, categoría: ${category}, tono: ${tone}, idioma: ${lang}, formato: ${format})${niche ? `. Temas habituales declarados: ${niche}` : ''}. ${targetTopic && !/\.(jpg|jpeg|png|webp|mp4|mov)$/i.test(targetTopic) ? `Contexto: "${targetTopic}".` : ''} ${brief ? `Indicaciones: ${brief}.` : ''}${aiBrief}
Reglas obligatorias:
- Escribí en primera persona, natural y humano, conectando directamente con lo que se ve en la imagen y las indicaciones.
- NO menciones estética, clínica, tratamientos, servicios ni vendas nada salvo que la imagen o las indicaciones lo pidan explícitamente.
- NO uses frases comerciales ni CTAs de venta/turnos/DM como "escribinos por DM y te asesoramos".
- Podés cerrar con una pregunta natural para conversar en comentarios y entre 3 y 5 hashtags relevantes a lo que realmente muestra el post.
- NO uses nombres de archivo ni pongas título/prefijos como "FEED:" o "REEL:".
Respondé SOLO JSON válido con las claves title, hook (la primera frase real del post, escrita por vos), caption (el texto completo listo para Instagram, en primera persona) y ctaDm (vacío). Nunca copies estas instrucciones como valor.`
    : `Sos el Director Creativo de Marketing de Karen Studio. Mirá la imagen adjunta (si la hay) y redactá una descripción única para Instagram de "${biz}" (categoría: ${category}, rubro: ${niche}, tono: ${tone}, idioma: ${lang}, formato: ${format}). ${targetTopic && !/\.(jpg|jpeg|png|webp|mp4|mov)$/i.test(targetTopic) ? `Contexto: "${targetTopic}".` : ''} ${brief ? `Indicaciones: ${brief}.` : ''}${aiBrief}
Reglas obligatorias:
- Describí o conectá directamente con lo que se ve en la imagen.
- Incluí una pregunta natural al final para hacer participar a los seguidores en los comentarios.
- Agregá entre 4 y 6 hashtags relevantes al final.
- NO uses nombres de archivo ni pongas título/prefijos como "FEED:" o "REEL:".
Respondé SOLO JSON válido con las claves title, hook (la primera frase gancho real, escrita por vos), caption (el texto completo listo para Instagram, con pregunta para comentarios y hashtags al final) y ctaDm (una frase de llamado a la acción). Nunca copies estas instrucciones como valor.`;

  // Si no hay imagen que analizar, usar el perfil de IA exacto de cada especialista (ahorra cuota de Gemini Flash)
  if (!imageUrl) {
    const copyProfile = /reel|video/i.test(String(format)) ? 'script' : (/carrusel|carousel/i.test(String(format)) ? 'design_copy' : 'creative');
    const pooled = await callFreeLlmApi({ userPrompt: promptText, profile: copyProfile, temperature: 0.75, maxTokens: 650, json: true });
    const parsed = pooled?.json;
    if (typeof parsed?.caption === 'string' && parsed.caption.trim() && notSchemaEcho(parsed.caption)) {
      return {
        auroraEngine: `FreeLLMAPI Pool (${pooled.model}) · Karen Studio AI`,
        title: String(parsed.title || targetTopic).replace(/^(REEL|FEED|STORY|HISTORIA):\s*/i, '').slice(0, 80),
        hook: notSchemaEcho(parsed.hook),
        ctaDm: notSchemaEcho(parsed.ctaDm),
        caption: parsed.caption.trim()
      };
    }
  }

  if (geminiKey) {
    try {
      const parts = [{ text: promptText }];
      if (imageUrl) {
        const img = await resolveImageToBase64(imageUrl).catch(() => null);
        if (img?.base64) parts.push({ inline_data: { mime_type: img.mime, data: img.base64 } });
      }
      const gemRes = await callGeminiWithFallback({ apiKey: geminiKey, parts, temperature: 0.75, maxOutputTokens: 650, json: true });
      if (gemRes?.text) {
        const parsed = extractJsonFromText(gemRes.text);
        if (parsed?.caption && notSchemaEcho(parsed.caption)) {
          return {
            auroraEngine: `${gemRes.model} · Karen Studio AI`,
            title: String(parsed.title || targetTopic).replace(/^(REEL|FEED|STORY|HISTORIA):\s*/i, '').slice(0, 80),
            hook: notSchemaEcho(parsed.hook),
            ctaDm: notSchemaEcho(parsed.ctaDm),
            caption: parsed.caption
          };
        }
      }
    } catch (e) {
      console.warn('[AURORA-GEN] Gemini fallback:', e.message);
    }
  }

  // Fallback multi-proveedor (estilo TradeShare Bitácora: Groq -> OpenRouter)
  const textRaw = await callTradeShareMultiAI({
    systemPrompt: isPersonal
      ? 'Sos redactor de captions para una cuenta personal (no comercial). Escribí en primera persona, sin vender servicios ni asumir rubros como estética. Respondé SOLO JSON válido sin markdown.'
      : 'Sos el Director Creativo de Marketing de Karen Studio. Respondé SOLO JSON válido sin markdown.',
    userPrompt: isPersonal
      ? `Generá un caption natural en primera persona para la cuenta personal "${biz}" (categoría: ${category}, tono: ${tone}, idioma: ${lang}, formato: ${format}${niche ? `, temas habituales: ${niche}` : ''}). Tema: "${targetTopic}". ${brief ? `Brief: ${brief}.` : ''}${aiBrief} NO vendas servicios ni pongas CTA comercial a DM. JSON: {"title":"título corto sin prefijos FEED/REEL","hook":"primera frase","caption":"descripción personal natural","ctaDm":""}`
      : `Generá una pieza para "${biz}" (categoría: ${category}, rubro: ${niche}, tono: ${tone}, idioma: ${lang}, formato: ${format}). Tema: "${targetTopic}". ${brief ? `Brief: ${brief}.` : ''}${aiBrief} JSON: {"title":"título corto atractivo sin prefijos FEED/REEL","hook":"gancho","caption":"copy persuasivo con CTA a DM","ctaDm":"CTA a DM"}`,
    temperature: 0.75,
    maxTokens: 550,
    json: true
  });
  if (textRaw) {
    try {
      const cleaned = textRaw.replace(/^```json\s*|\s*```$/g, '').trim();
      const parsed = JSON.parse(cleaned);
      if (parsed?.caption) {
        return {
          auroraEngine: 'TradeShare Multi-AI (Groq/OpenRouter)',
          title: String(parsed.title || targetTopic).replace(/^(REEL|FEED|STORY|HISTORIA):\s*/i, '').slice(0, 80),
          hook: parsed.hook || '',
          ctaDm: parsed.ctaDm || '',
          caption: parsed.caption
        };
      }
    } catch {}
  }
  return null;
}

/**
 * Cadena multi-proveedor inspirada en bitacoraAgent.ts de TradeShare:
 * Groq (llama-3.3-70b-versatile) -> Gemini 2.0 Flash -> OpenRouter (openrouter/free).
 */
export async function callTradeShareMultiAI({ systemPrompt = '', userPrompt = '', temperature = 0.75, maxTokens = 450, json = false } = {}) {
  const pooled = await callFreeLlmApi({ systemPrompt, userPrompt, profile: 'fast', temperature, maxTokens, json });
  if (json && pooled?.json) return JSON.stringify(pooled.json);
  if (!json && pooled?.text) return pooled.text;

  const groqKey = loadAuroraEnvKey('GROQ_API_KEY');
  if (groqKey) {
    try {
      const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${groqKey}` },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          messages: [
            ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
            { role: 'user', content: userPrompt }
          ],
          temperature,
          max_tokens: maxTokens
        })
      });
      if (resp.ok) {
        const data = await resp.json();
        const txt = data?.choices?.[0]?.message?.content?.trim();
        if (txt) return txt;
      }
    } catch {}
  }

  const geminiKey = loadAuroraEnvKey('GEMINI_API_KEY') || loadAuroraEnvKey('GOOGLE_API_KEY');
  if (geminiKey) {
    const gemRes = await callGeminiWithFallback({
      apiKey: geminiKey,
      parts: [{ text: `${systemPrompt ? systemPrompt + '\n\n' : ''}${userPrompt}` }],
      temperature,
      maxOutputTokens: maxTokens,
      json
    });
    if (gemRes?.text) return gemRes.text;
  }

  const openRouterKey = loadAuroraEnvKey('OPENROUTER_API_KEY');
  if (openRouterKey) {
    try {
      const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${openRouterKey}` },
        body: JSON.stringify({
          model: 'openrouter/free',
          messages: [
            ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
            { role: 'user', content: userPrompt }
          ],
          temperature,
          max_tokens: maxTokens
        })
      });
      if (resp.ok) {
        const data = await resp.json();
        const txt = data?.choices?.[0]?.message?.content?.trim();
        if (txt) return txt;
      }
    } catch {}
  }

  return null;
}

/**
 * Agente anti-spam para respuestas DM: genera siempre un mensaje distinto y humano.
 * Si el cliente no tiene TiendaCloud contratada, actúa como primer eslabón de conexión
 * (cálido, abre conversación sin presionar venta). Si tiene TiendaCloud, orienta a catálogo/cierre.
 */
function buildDeterministicDmReply({ biz, senderUsername = '', hasTiendaCloud = false }) {
  const firstName = String(senderUsername || '').replace(/^@/, '').split(/[._\s]/)[0] || '';
  const greetings = ['¡Hola', '¡Buenas', 'Qué tal', 'Holaaa', 'Cómo estás'];
  const closings = hasTiendaCloud
    ? [
        'Si querés te paso el link directo de nuestra tienda para que veas opciones.',
        '¿Querés que te envíe el catálogo actualizado de la tienda?',
        'Contame qué estás buscando así te guío rápido en la tienda.'
      ]
    : [
        'Contame un poquito más qué te gustaría saber y te lo pasamos por acá 😊',
        '¿Qué te llamó más la atención? Así seguimos charlando por acá.',
        '¡Gracias por escribirnos! ¿En qué te podemos dar una mano hoy?',
        'Decime cómo te podemos ayudar y lo vemos juntos ✨'
      ];
  const g = greetings[Math.floor(Math.random() * greetings.length)];
  const c = closings[Math.floor(Math.random() * closings.length)];
  return `${g}${firstName ? ` ${firstName}` : ''}! Recibimos tu mensaje en ${biz}. ${c}`;
}

export async function generateUniqueAiDmReply({ client, incomingText = '', senderUsername = '', displayName = '', threadHistory = [], recentReplies = [] }) {
  const biz = client?.businessName || 'nuestro equipo';
  const niche = client?.niche || 'servicios';
  const tone = client?.brandTone || 'cercano, cálido y humano';
  const hasTiendaCloud = Boolean(
    client?.hasTiendaCloud ||
    client?.socialLinks?.storeUrl ||
    (client?.extras || []).some(e => e.serviceId === 'srv_tiendacloud')
  );
  const avoidList = (recentReplies || []).filter(Boolean).slice(-6).map((r, i) => `${i + 1}. "${r.slice(0, 120)}"`).join('\n');
  const historyBlock = (Array.isArray(threadHistory) ? threadHistory : []).slice(-6)
    .map(m => `${m.direction === 'sent' ? 'Nosotros' : `@${senderUsername}`}: "${String(m.text || '').replace(/\s+/g, ' ').slice(0, 180)}"`)
    .join('\n');

  const roleGoal = hasTiendaCloud
    ? 'Sos un SETTER DE VENTAS consultivo: el cliente tiene tienda online. Respondé con calidez, confirmá qué necesita exactamente y guialo con claridad al catálogo/compra sin sonar robot.'
    : 'Sos un SETTER DE VENTAS consultivo: tu meta es convertir la charla en oportunidad real (diagnóstico rápido, propuesta o llamada) SIN presionar ni tirar precios de golpe. Validá su mensaje, aportá claridad en 1 línea y hacé 1 pregunta corta que califique (qué venden, cómo consiguen clientes hoy o qué necesitan priorizar). Si pregunta precio/turno/contratar, respondé claro y proponé el siguiente paso concreto. Si duda o dice "lo pienso"/"está caro", validá con empatía, enfocá el beneficio y dejá la puerta abierta.';

  const nameHint = displayName && displayName !== senderUsername ? ` (se muestra como "${displayName}")` : '';
  const aiReply = await callTradeShareMultiAI({
    systemPrompt: `Sos el SETTER HUMANO real de "${biz}" (rubro: ${niche}, tono: ${tone}) respondiendo un DM de Instagram a @${senderUsername}${nameHint}. ${roleGoal} REGLAS SETTER + ANTI-SPAM: 1 a 2 oraciones cortas (máximo 280 caracteres), escritura natural sin frases hechas de vendedor ni exceso de emojis (máximo 1), una sola pregunta final clara y fácil de responder, completamente distinta a mensajes previos. Devolvé solo el texto listo para enviar, sin comillas.`,
    userPrompt: `${historyBlock ? `Últimos mensajes del hilo:\n${historyBlock}\n\n` : ''}Mensaje recibido de @${senderUsername}: "${incomingText}"\n${avoidList ? `NO repitas frases ni inicios similares a estos envíos anteriores:\n${avoidList}` : ''}\nRespuesta única y natural:`,
    temperature: 0.85,
    maxTokens: 180
  });

  if (aiReply) {
    return aiReply.replace(/^["'“”]+|["'“”]+$/g, '').trim().slice(0, 420);
  }

  // Fallback variado sin repetición ni llamadas externas
  return buildDeterministicDmReply({ biz, senderUsername, hasTiendaCloud });
}

const HOT_LEAD_RE = /\b(precio|precios|cu[aá]nto|valor|sale|turno|turnos|agend[aeo]|horario|disponib|link|cat[aá]logo|contratar|presupuesto|cotizaci[oó]n|comprar|quiero|me interesa|reservar|seña|transfer|alias|cbu)\b/i;

/**
 * Analiza un DM entrante y redacta una respuesta humana única, detectando si la persona
 * está lista para cerrar (lead caliente) para avisar al dueño sin esperar.
 */
export async function analyzeAndReplyDm({
  client,
  incomingText = '',
  senderUsername = '',
  displayName = '',
  threadHistory = [],
  recentReplies = [],
  coachingHint = '',
  fetchImpl = fetch,
  apiKey
} = {}) {
  const cleanIncoming = String(incomingText || '').trim();
  const biz = client?.businessName || 'nuestro equipo';

  // 🛡️ Escudo anti-manipulación (Groq Llama Prompt Guard 2 86M) + clasificación rápida (Gemini Decisions) en paralelo
  const [guard, decision] = await Promise.all([
    checkPromptInjectionWithGuard(cleanIncoming, { fetchImpl, apiKey }),
    classifyPrivateMessage(cleanIncoming, {
      channel: 'instagram_dm',
      niche: client?.niche || 'servicios',
      history: threadHistory,
      fetchImpl,
      apiKey
    }).catch(() => null)
  ]);
  if (guard.blocked || (decision?.isSpamOrAbuse && decision.spamScore >= 85)) {
    return {
      reply: `Gracias por escribirnos a ${biz}. Para ayudarte bien con tu consulta, en breve te responde una persona de nuestro equipo.`,
      hotLead: false,
      blockedInjection: true,
      guardScore: guard.blocked ? guard.score : (decision?.spamScore || 0) / 100,
      intent: decision?.intent || 'revisión humana',
      urgency: decision?.urgency || 'baja',
      needsHuman: true,
      summary: guard.blocked
        ? 'Mensaje frenado preventivamente por el escudo de seguridad.'
        : 'Mensaje marcado como spam o sospechoso por el clasificador.',
      engine: guard.blocked ? `groq/${guard.model || 'llama-prompt-guard-2-86m'}` : (decision?.engine || 'decisions')
    };
  }
  const niche = client?.niche || 'servicios';
  const tone = client?.brandTone || 'cercano, cálido y humano';
  const hasTiendaCloud = Boolean(
    client?.hasTiendaCloud ||
    client?.socialLinks?.storeUrl ||
    (client?.extras || []).some(e => e.serviceId === 'srv_tiendacloud')
  );
  const avoidList = (recentReplies || []).filter(Boolean).slice(-6).map((r, i) => `${i + 1}. "${String(r).slice(0, 120)}"`).join('\n');
  const historyBlock = (Array.isArray(threadHistory) ? threadHistory : []).slice(-6)
    .map(m => `${m.direction === 'sent' ? 'Nosotros' : `@${senderUsername}`}: "${String(m.text || '').replace(/\s+/g, ' ').slice(0, 180)}"`)
    .join('\n');
  const roleGoal = hasTiendaCloud
    ? 'Sos SETTER DE VENTAS consultivo: el cliente tiene tienda online. Resolvé la duda, validá interés y acercá el link o el siguiente paso para concretar.'
    : 'Sos SETTER DE VENTAS consultivo: progresá la charla (conexión → diagnóstico/dolor → calificación → puente a propuesta o llamada de 10 min) SIN presión ni spam. Si hay objeción ("lo pienso", "ahora no", "está caro"), validá sin discutir, reencuadrá el resultado y hacé 1 pregunta suave. Si hay intención clara de compra/turno/precio, marcá hotLead=true y guiá a un siguiente paso simple.';

  const nameHint = displayName && displayName !== senderUsername ? ` (nombre visible: "${displayName}")` : '';
  const systemPrompt = buildTrainedSystemPrompt('dm_assistant', {
    niche,
    client,
    extraRules: [
      `Sos el asistente humano real de "${biz}" (rubro: ${niche}, tono: ${tone}) respondiendo un DM de Instagram a @${senderUsername}${nameHint}. ${roleGoal}`,
      `- "reply": 1 solo mensaje breve (1 a 2 oraciones, máximo 280 caracteres), natural, cálido, máximo 1 emoji, sin repetir saludos ni frases de mensajes previos. Cerrá con 1 sola pregunta corta y fácil de responder.`,
      coachingHint ? `- ASESORAMIENTO Y APRENDIZAJE: ${String(coachingHint).slice(0, 420)}` : '',
      `- "hotLead": true solo si la persona pregunta por precio, turno, disponibilidad, link de compra, presupuesto o muestra interés claro en avanzar/contratar.`,
      `- "intent": etiqueta corta en español (ej. "consulta precio", "quiere turno", "interés general", "saludo", "duda producto").`,
      `- "summary": frase de 5 a 10 palabras resumiendo qué necesita.`,
      `Respondé SOLO JSON válido: {"reply":"...","hotLead":false,"intent":"...","summary":"..."}`
    ].join('\n')
  });

  const userPrompt = [
    historyBlock ? `Últimos mensajes del hilo:\n${historyBlock}` : '',
    `Nuevo mensaje de @${senderUsername}: "${cleanIncoming}"`,
    avoidList ? `NO repitas frases ni inicios de estos envíos previos:\n${avoidList}` : ''
  ].filter(Boolean).join('\n\n');

  const pooled = await callFreeLlmApi({
    systemPrompt,
    userPrompt,
    profile: 'support',
    json: true,
    temperature: 0.85,
    maxTokens: 280,
    timeoutMs: 25_000,
    fetchImpl,
    apiKey
  });

  if (pooled?.json && typeof pooled.json.reply === 'string' && pooled.json.reply.trim().length >= 8) {
    const reply = pooled.json.reply.replace(/^["'“”]+|["'“”]+$/g, '').trim().slice(0, 420);
    return {
      reply,
      hotLead: Boolean(pooled.json.hotLead || decision?.hotLead),
      intent: String(decision?.intent || pooled.json.intent || '').slice(0, 60),
      urgency: decision?.urgency || (pooled.json.hotLead ? 'alta' : 'media'),
      needsHuman: Boolean(decision?.needsHuman),
      confidence: decision?.confidence ?? null,
      summary: String(pooled.json.summary || '').slice(0, 120),
      engine: `freellmapi/${pooled.model}`,
      classifierEngine: decision?.engine || null
    };
  }

  const fallbackReply = buildDeterministicDmReply({ biz, senderUsername, hasTiendaCloud });
  const isHot = decision ? Boolean(decision.hotLead) : HOT_LEAD_RE.test(cleanIncoming);
  return {
    reply: fallbackReply,
    hotLead: isHot,
    intent: decision?.intent || (isHot ? 'posible interés de compra' : 'conversación'),
    urgency: decision?.urgency || (isHot ? 'alta' : 'media'),
    needsHuman: Boolean(decision?.needsHuman),
    confidence: decision?.confidence ?? null,
    summary: cleanIncoming.slice(0, 80),
    engine: decision?.engine || 'fallback',
    classifierEngine: decision?.engine || null
  };
}




