import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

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

export const CLOUDINARY_CLOUD_NAME = process.env.CLOUDINARY_CLOUD_NAME || 'dpm4bnral';
export const CLOUDINARY_UPLOAD_PRESET = process.env.CLOUDINARY_UPLOAD_PRESET || 'tradeshare_uploads';

for (const dir of [DATA_DIR, CLIENT_UPLOADS_DIR, BROWSER_PROFILES_DIR]) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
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
    title: 'Estudio Visual IA (10 Creativos)',
    titlePt: 'Estúdio Visual IA (10 Criativos)',
    titleEn: 'AI Visual Studio (10 Assets)',
    description: 'Sesión visual fotorrealista generada para tu marca sin cámara.',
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
  extraPlatformUSD: 40
};

export function calculateQuotePrice(params = {}) {
  const postsPerMonth = Math.max(4, Math.min(60, Number(params.postsPerMonth) || 12));
  const reelsPerMonth = Math.max(0, Math.min(30, Number(params.reelsPerMonth) || 4));
  const storiesPerDay = Math.max(0, Math.min(5, Number(params.storiesPerDay) || 2));
  const contentCreation = PRICING_CONFIG.contentCreationMultiplier[params.contentCreation] !== undefined
    ? params.contentCreation
    : 'hybrid';
  const platforms = Array.isArray(params.platforms) && params.platforms.length > 0
    ? params.platforms
    : ['instagram'];

  const breakdown = {
    baseManagement: PRICING_CONFIG.baseManagementUSD,
    postsCost: postsPerMonth * PRICING_CONFIG.perFeedPostUSD,
    reelsCost: reelsPerMonth * PRICING_CONFIG.perReelUSD,
    storiesCost: storiesPerDay * PRICING_CONFIG.perDailyStorySlotUSD,
    creationCost: PRICING_CONFIG.contentCreationMultiplier[contentCreation],
    communityCost: params.communityManagement ? PRICING_CONFIG.addons.communityManagement : 0,
    dmAutomationCost: params.dmAutomation ? PRICING_CONFIG.addons.dmAutomation : 0,
    growthOutreachCost: params.growthOutreach ? PRICING_CONFIG.addons.growthOutreach : 0,
    extraPlatformsCost: Math.max(0, platforms.length - 1) * PRICING_CONFIG.extraPlatformUSD
  };

  const totalUSD = Object.values(breakdown).reduce((sum, v) => sum + v, 0);

  return {
    totalUSD,
    totalARS: Math.round(totalUSD * PRICING_CONFIG.currencies.ARS.rate),
    totalBRL: Math.round(totalUSD * PRICING_CONFIG.currencies.BRL.rate),
    breakdown
  };
}

function hashPassword(password) {
  return crypto.createHash('sha256').update(String(password || 'karen2026')).digest('hex');
}

function generateId(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
}

export async function uploadBase64ToCloudinary(base64Data, filename = 'asset.jpg') {
  try {
    const isVideo = /\.(mp4|mov|webm|m4v)$/i.test(filename) || String(base64Data).startsWith('data:video/');
    const dataUri = String(base64Data).startsWith('data:')
      ? base64Data
      : `data:${isVideo ? 'video/mp4' : 'image/jpeg'};base64,${base64Data}`;

    const fd = new FormData();
    fd.append('file', dataUri);
    fd.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);
    fd.append('folder', 'karen-studio');

    const endpoint = `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/${isVideo ? 'video' : 'image'}/upload`;
    const res = await fetch(endpoint, { method: 'POST', body: fd });
    const data = await res.json();
    if (data?.secure_url) {
      return { url: data.secure_url, publicId: data.public_id, provider: 'cloudinary' };
    }
    console.warn('[Cloudinary] Respuesta sin secure_url:', data?.error?.message || data);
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

export function readAgencyDB() {
  if (!fs.existsSync(AGENCY_DB_PATH)) {
    const seed = createInitialSeed();
    fs.writeFileSync(AGENCY_DB_PATH, JSON.stringify(seed, null, 2), 'utf-8');
    return seed;
  }
  try {
    const db = JSON.parse(fs.readFileSync(AGENCY_DB_PATH, 'utf-8'));
    // Asegurar compatibilidad con clientes antiguos
    db.clients = (db.clients || []).map(c => ({
      extras: [],
      contentRequests: [],
      ...c
    }));
    return db;
  } catch (e) {
    console.error('[AGENCY-MANAGER] Error leyendo agency-db.json:', e.message);
    return createInitialSeed();
  }
}

export function saveAgencyDB(db) {
  fs.writeFileSync(AGENCY_DB_PATH, JSON.stringify(db, null, 2), 'utf-8');
}

export function sanitizeClientForPublic(client) {
  if (!client) return null;
  const { passwordHash, ...safe } = client;
  return safe;
}

export function createClientFromQuote(payload) {
  const db = readAgencyDB();
  const pricing = calculateQuotePrice(payload.plan || {});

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
  const postsTarget = (Number(payload.plan?.postsPerMonth) || 12) + (Number(payload.plan?.reelsPerMonth) || 4);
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
    passwordHash: hashPassword(payload.password || 'karen2026'),
    token,
    country: payload.country || 'AR',
    language: payload.language || 'es',
    igHandle: cleanHandle,
    igConnected: false,
    browserProfileDir: profDir,
    sessionFile: `instagram_auth_${cleanHandle}.json`,
    brandTone: payload.brandTone || '',
    targetAudience: payload.targetAudience || '',
    niche: payload.niche || '',
    accessNotes: payload.accessNotes || '',
    status: 'pending_setup',
    createdAt: now,
    plan: {
      postsPerMonth: Number(payload.plan?.postsPerMonth) || 12,
      reelsPerMonth: Number(payload.plan?.reelsPerMonth) || 4,
      storiesPerDay: Number(payload.plan?.storiesPerDay) || 2,
      contentCreation: payload.plan?.contentCreation || 'hybrid',
      communityManagement: Boolean(payload.plan?.communityManagement),
      dmAutomation: Boolean(payload.plan?.dmAutomation),
      growthOutreach: Boolean(payload.plan?.growthOutreach),
      platforms: Array.isArray(payload.plan?.platforms) && payload.plan.platforms.length > 0
        ? payload.plan.platforms
        : ['instagram'],
      monthlyPriceUSD: pricing.totalUSD,
      currency: payload.currency || (payload.country === 'BR' ? 'BRL' : 'ARS'),
      acceptedAt: now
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

  db.notifications.unshift({
    id: generateId('notif'),
    clientId,
    clientName: newClient.businessName,
    type: 'new_client',
    message: `${newClient.name} (${newClient.businessName}) aceptó presupuesto de US$ ${pricing.totalUSD}/mes para @${cleanHandle}.`,
    read: false,
    createdAt: now
  });

  saveAgencyDB(db);
  return { client: sanitizeClientForPublic(newClient), token, pricing };
}

export function authenticateClient(email, password) {
  const db = readAgencyDB();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const hash = hashPassword(password);
  const client = db.clients.find(c => c.email === cleanEmail && c.passwordHash === hash);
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

export function addAdminNotification(db, { clientId, clientName, type, message }) {
  db.notifications.unshift({
    id: generateId('notif'),
    clientId,
    clientName,
    type,
    message,
    read: false,
    createdAt: new Date().toISOString()
  });
  if (db.notifications.length > 100) {
    db.notifications = db.notifications.slice(0, 100);
  }
}

export function saveClientUploadFile(clientId, filename, base64Data) {
  const clientDir = path.join(CLIENT_UPLOADS_DIR, clientId);
  if (!fs.existsSync(clientDir)) fs.mkdirSync(clientDir, { recursive: true });

  const safeName = `${Date.now()}_${String(filename || 'asset.jpg').replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const absPath = path.join(clientDir, safeName);
  const cleanBase64 = String(base64Data).replace(/^data:[^;]+;base64,/, '');
  fs.writeFileSync(absPath, Buffer.from(cleanBase64, 'base64'));

  return {
    filename: safeName,
    absPath,
    url: `/agency-uploads/${clientId}/${safeName}`
  };
}
