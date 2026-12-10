import { Composio } from '@composio/core';

/**
 * Resolves the Composio API key from environment variables or agency settings.
 * @param {object} [settings]
 * @returns {string}
 */
export function resolveComposioApiKey(settings = {}) {
  return String(
    process.env.COMPOSIO_API_KEY ||
    settings?.composioApiKey ||
    ''
  ).trim();
}

function createComposioClient(apiKey) {
  const key = String(apiKey || '').trim();
  if (!key) {
    throw new Error('Falta configurar COMPOSIO_API_KEY (en .env o en Configuración de Dirección).');
  }
  return new Composio({ apiKey: key });
}

function unwrapToolResponse(res) {
  if (!res) return null;
  if (res.successful === false) {
    throw new Error(res.error || 'Error ejecutando herramienta en Composio.');
  }
  return res.data?.data ?? res.data ?? res;
}

function extractInsightMetricValue(insightsPayload, metricName) {
  const list = Array.isArray(insightsPayload?.data)
    ? insightsPayload.data
    : Array.isArray(insightsPayload)
      ? insightsPayload
      : [];
  const item = list.find(m => m?.name === metricName);
  if (!item) return null;
  if (item.total_value && Number.isFinite(Number(item.total_value.value))) {
    return Number(item.total_value.value);
  }
  if (Array.isArray(item.values) && item.values.length) {
    const sum = item.values.reduce((acc, v) => acc + (Number(v?.value) || 0), 0);
    return sum;
  }
  return null;
}

/**
 * Checks whether a client already has an active Instagram connection in Composio.
 */
export async function getClientInstagramConnection({ apiKey, userId }) {
  const composio = createComposioClient(apiKey);
  const res = await composio.connectedAccounts.list({
    userIds: [String(userId)],
    toolkitSlugs: ['instagram']
  });
  const items = Array.isArray(res?.items) ? res.items : Array.isArray(res) ? res : [];
  const active = items.find(acc => String(acc?.status || '').toUpperCase() === 'ACTIVE') || items[0] || null;
  return {
    connected: Boolean(active && String(active.status || '').toUpperCase() === 'ACTIVE'),
    status: active?.status || 'NOT_CONNECTED',
    connectionId: active?.id || null,
    createdAt: active?.createdAt || null
  };
}

/**
 * Generates an OAuth connection URL in Composio for an Instagram Business/Creator account.
 */
export async function createInstagramAuthLink({ apiKey, userId, callbackUrl, authConfigId }) {
  const composio = createComposioClient(apiKey);
  const uid = String(userId);
  try {
    if (!authConfigId && composio.create) {
      const session = await composio.create(uid, { toolkits: ['instagram'] });
      if (session?.authorize) {
        const req = await session.authorize('instagram', callbackUrl ? { callbackUrl } : undefined);
        return {
          redirectUrl: req?.redirectUrl || '',
          connectionId: req?.id || null,
          status: req?.status || 'INITIATED'
        };
      }
    }
  } catch (err) {
    // Fallback to toolkits.authorize if session-based authorize is unavailable for this config
    if (!composio.toolkits?.authorize) throw err;
  }
  const req = await composio.toolkits.authorize(uid, 'instagram', authConfigId || undefined);
  return {
    redirectUrl: req?.redirectUrl || '',
    connectionId: req?.id || null,
    status: req?.status || 'INITIATED'
  };
}

/**
 * Fetches official Instagram profile, account insights (28d), recent media, and per-post insights via Composio.
 */
export async function fetchComposioInstagramAnalytics({ apiKey, userId, mediaLimit = 12 }) {
  const composio = createComposioClient(apiKey);
  const uid = String(userId);
  const warnings = [];

  const conn = await getClientInstagramConnection({ apiKey, userId: uid });
  if (!conn.connected) {
    throw new Error('La cuenta de Instagram no está conectada en Composio todavía.');
  }

  // 1. Account profile info
  const userInfoRaw = await composio.tools.execute('INSTAGRAM_GET_USER_INFO', {
    userId: uid,
    arguments: {
      ig_user_id: 'me',
      fields: 'id,user_id,username,name,biography,account_type,profile_picture_url,followers_count,follows_count,media_count'
    }
  });
  const profile = unwrapToolResponse(userInfoRaw) || {};

  // 2. Account-level 28-day insights
  const nowSec = Math.floor(Date.now() / 1000);
  const sinceSec = nowSec - 28 * 86400;
  let reach28d = null;
  let profileViews28d = null;
  let accountsEngaged28d = null;
  let totalInteractions28d = null;
  let views28d = null;
  let followerGrowthSeries = [];

  try {
    const insightsRaw = await composio.tools.execute('INSTAGRAM_GET_USER_INSIGHTS', {
      userId: uid,
      arguments: {
        ig_user_id: 'me',
        metric: ['reach', 'profile_views', 'accounts_engaged', 'total_interactions', 'views'],
        period: 'day',
        metric_type: 'total_value',
        since: sinceSec,
        until: nowSec
      }
    });
    const insightsData = unwrapToolResponse(insightsRaw);
    reach28d = extractInsightMetricValue(insightsData, 'reach');
    profileViews28d = extractInsightMetricValue(insightsData, 'profile_views');
    accountsEngaged28d = extractInsightMetricValue(insightsData, 'accounts_engaged');
    totalInteractions28d = extractInsightMetricValue(insightsData, 'total_interactions');
    views28d = extractInsightMetricValue(insightsData, 'views');
  } catch (err) {
    warnings.push(`Insights de cuenta: ${err.message}`);
  }

  try {
    const followersRaw = await composio.tools.execute('INSTAGRAM_GET_USER_INSIGHTS', {
      userId: uid,
      arguments: {
        ig_user_id: 'me',
        metric: ['follower_count'],
        period: 'day',
        metric_type: 'time_series',
        since: sinceSec,
        until: nowSec
      }
    });
    const followersData = unwrapToolResponse(followersRaw);
    const list = Array.isArray(followersData?.data) ? followersData.data : [];
    const fc = list.find(m => m?.name === 'follower_count');
    if (Array.isArray(fc?.values)) {
      followerGrowthSeries = fc.values.map(v => ({
        date: String(v.end_time || '').slice(0, 10),
        delta: Number(v.value || 0)
      })).filter(x => x.date);
    }
  } catch (err) {
    // Meta requires >= 100 followers for follower_count; treat as non-fatal
    warnings.push(`Serie de seguidores: ${err.message}`);
  }

  // 3. Recent media list
  let mediaList = [];
  try {
    const mediaRaw = await composio.tools.execute('INSTAGRAM_GET_IG_USER_MEDIA', {
      userId: uid,
      arguments: {
        ig_user_id: 'me',
        limit: Math.min(25, Math.max(1, Number(mediaLimit) || 12)),
        fields: 'id,caption,media_type,media_product_type,media_url,permalink,thumbnail_url,timestamp,like_count,comments_count'
      }
    });
    const mediaPayload = unwrapToolResponse(mediaRaw);
    mediaList = Array.isArray(mediaPayload?.data)
      ? mediaPayload.data
      : Array.isArray(mediaPayload)
        ? mediaPayload
        : [];
  } catch (err) {
    warnings.push(`Publicaciones recientes: ${err.message}`);
  }

  // 4. Per-media insights in small batches to respect rate limits & speed
  const enrichedPosts = [];
  const batchSize = 4;
  for (let i = 0; i < mediaList.length; i += batchSize) {
    const batch = mediaList.slice(i, i + batchSize);
    const results = await Promise.all(batch.map(async (item) => {
      let reach = null;
      let views = null;
      let saved = null;
      let shares = null;
      let totalInteractions = null;
      try {
        const miRaw = await composio.tools.execute('INSTAGRAM_GET_IG_MEDIA_INSIGHTS', {
          userId: uid,
          arguments: {
            ig_media_id: String(item.id),
            metric: ['reach', 'views', 'saved', 'shares', 'total_interactions']
          }
        });
        const miData = unwrapToolResponse(miRaw);
        reach = extractInsightMetricValue(miData, 'reach');
        views = extractInsightMetricValue(miData, 'views');
        saved = extractInsightMetricValue(miData, 'saved');
        shares = extractInsightMetricValue(miData, 'shares');
        totalInteractions = extractInsightMetricValue(miData, 'total_interactions');
      } catch {
        // Some older or story/restricted media items may not expose all insight metrics
      }
      const likes = Number(item.like_count || 0);
      const comments = Number(item.comments_count || 0);
      const savesNum = Number(saved || 0);
      const sharesNum = Number(shares || 0);
      const engagement = totalInteractions ?? (likes + comments + savesNum + sharesNum);
      const productType = String(item.media_product_type || item.media_type || 'FEED').toUpperCase();
      const format = productType.includes('REEL') ? 'reel'
        : String(item.media_type || '').toUpperCase() === 'CAROUSEL_ALBUM' ? 'carousel'
        : 'feed';

      return {
        id: String(item.id),
        permalink: item.permalink || '',
        mediaType: item.media_type || 'IMAGE',
        format,
        caption: String(item.caption || '').slice(0, 220),
        timestamp: item.timestamp || null,
        thumbnailUrl: item.thumbnail_url || item.media_url || null,
        likes,
        comments,
        reach: reach ?? null,
        views: views ?? null,
        saved: saved ?? null,
        shares: shares ?? null,
        engagement
      };
    }));
    enrichedPosts.push(...results);
  }

  // 5. Aggregate account metrics & format breakdown
  const followers = Number(profile.followers_count || 0);
  const count = Math.max(1, enrichedPosts.length);
  const totalLikes = enrichedPosts.reduce((s, p) => s + p.likes, 0);
  const totalComments = enrichedPosts.reduce((s, p) => s + p.comments, 0);
  const totalSaves = enrichedPosts.reduce((s, p) => s + (p.saved || 0), 0);
  const totalShares = enrichedPosts.reduce((s, p) => s + (p.shares || 0), 0);
  const totalPostReach = enrichedPosts.reduce((s, p) => s + (p.reach || 0), 0);
  const totalPostViews = enrichedPosts.reduce((s, p) => s + (p.views || 0), 0);
  const totalEngagement = enrichedPosts.reduce((s, p) => s + p.engagement, 0);

  const avgEngagementPerPost = enrichedPosts.length ? totalEngagement / count : 0;
  const engagementRate = followers > 0
    ? Number(((avgEngagementPerPost / followers) * 100).toFixed(2))
    : 0;

  const summarizeFormat = (fmt) => {
    const items = enrichedPosts.filter(p => p.format === fmt);
    const n = items.length;
    if (!n) return { count: 0, avgReach: 0, avgLikes: 0, avgEngagement: 0 };
    return {
      count: n,
      avgReach: Math.round(items.reduce((s, p) => s + (p.reach || 0), 0) / n),
      avgLikes: Math.round(items.reduce((s, p) => s + p.likes, 0) / n),
      avgEngagement: Math.round(items.reduce((s, p) => s + p.engagement, 0) / n)
    };
  };

  const topPosts = [...enrichedPosts]
    .sort((a, b) => (b.engagement + (b.reach || 0) * 0.1) - (a.engagement + (a.reach || 0) * 0.1))
    .slice(0, 8);

  return {
    source: 'Composio IG Graph API',
    connectionId: conn.connectionId,
    updatedAt: new Date().toISOString(),
    warnings,
    account: {
      id: profile.id || null,
      username: profile.username || null,
      name: profile.name || null,
      biography: profile.biography || null,
      accountType: profile.account_type || null,
      profilePictureUrl: profile.profile_picture_url || null,
      followers,
      following: Number(profile.follows_count || 0),
      mediaCount: Number(profile.media_count || 0),
      reach28d: reach28d ?? totalPostReach,
      views28d: views28d ?? totalPostViews,
      profileViews28d: profileViews28d ?? 0,
      accountsEngaged28d: accountsEngaged28d ?? 0,
      totalInteractions28d: totalInteractions28d ?? totalEngagement,
      engagementRate,
      avgLikes: Math.round(totalLikes / count),
      avgComments: Math.round(totalComments / count),
      avgSaves: Math.round(totalSaves / count),
      avgShares: Math.round(totalShares / count),
      avgReach: Math.round(totalPostReach / count),
      totalSaves,
      totalShares
    },
    breakdown: {
      reel: summarizeFormat('reel'),
      feed: summarizeFormat('feed'),
      carousel: summarizeFormat('carousel')
    },
    followerGrowthSeries,
    topPosts
  };
}

/* ─────────────────────────────────────────────────────────────────────────────
 * PUBLICAR POR LA API OFICIAL (vía Composio) — sin navegador, sin bot que simule a una persona.
 * Es lo que usan Later, Metricool o los conectores de Claude: Instagram no lo bloquea porque
 * el dueño de la cuenta dio permiso (OAuth) y la publicación pasa por el sistema de Meta.
 *
 * Pasos de Instagram: 1) crear "contenedor" con el link público del archivo, 2) esperar a que
 * Instagram procese el video, 3) publicar el contenedor. Carrusel = un contenedor por pieza + uno general.
 * Límite de Meta: 100 publicaciones por API cada 24 h por cuenta (el carrusel cuenta como una).
 * Requisitos: cuenta profesional (empresa o creador) conectada en Composio y archivos con link
 * público (https). Las historias por API salen sin stickers (pregunta, música, texto encima).
 * ───────────────────────────────────────────────────────────────────────────── */

// Nombres posibles de cada herramienta (Composio renombra algunas con el tiempo)
const TOOL_CANDIDATES = {
  container: ['INSTAGRAM_POST_IG_USER_MEDIA', 'INSTAGRAM_CREATE_MEDIA_CONTAINER'],
  carousel: ['INSTAGRAM_CREATE_CAROUSEL_CONTAINER', 'INSTAGRAM_POST_IG_USER_MEDIA'],
  publish: ['INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH', 'INSTAGRAM_CREATE_POST'],
  status: ['INSTAGRAM_GET_POST_STATUS'],
  media: ['INSTAGRAM_GET_IG_MEDIA'],
  limit: ['INSTAGRAM_GET_IG_USER_CONTENT_PUBLISHING_LIMIT']
};
// Si la herramienta llama distinto a un dato, se traduce con estos alias
const PARAM_ALIASES = {
  ig_user_id: ['ig_user_id', 'instagram_user_id', 'user_id', 'ig_id'],
  creation_id: ['creation_id', 'container_id', 'ig_container_id', 'media_container_id'],
  children: ['children', 'children_ids', 'child_container_ids', 'media_ids'],
  ig_media_id: ['ig_media_id', 'media_id', 'id'],
  ig_container_id: ['ig_container_id', 'container_id', 'creation_id', 'id']
};

const schemaCache = new Map();
let pollMs = 1; // multiplicador de esperas (las pruebas lo bajan a 0)
const sleepMs = ms => new Promise(r => setTimeout(r, ms * pollMs));

async function toolParams(composio, slug) {
  if (schemaCache.has(slug)) return schemaCache.get(slug);
  let props = null;
  try {
    const raw = await composio.tools.getRawComposioToolBySlug(slug);
    const p = raw?.inputParameters?.properties || raw?.input_parameters?.properties;
    if (p && typeof p === 'object') props = new Set(Object.keys(p));
  } catch { /* sin esquema: se manda todo tal cual */ }
  schemaCache.set(slug, props);
  return props;
}

// Adapta los datos a lo que la herramienta acepta (y descarta lo que no conoce)
function fitArgs(args, props) {
  if (!props) return args;
  const out = {};
  for (const [k, v] of Object.entries(args)) {
    if (v === undefined || v === null || v === '') continue;
    if (props.has(k)) { out[k] = v; continue; }
    const alias = (PARAM_ALIASES[k] || []).find(a => props.has(a));
    if (alias) out[alias] = v;
  }
  return out;
}

async function execTool(composio, userId, kind, args) {
  let lastErr = null;
  for (const slug of TOOL_CANDIDATES[kind]) {
    const props = await toolParams(composio, slug);
    const fitted = fitArgs(args, props);
    for (const skipVersion of [false, true]) {
      try {
        const res = await composio.tools.execute(slug, {
          userId: String(userId), arguments: fitted, ...(skipVersion ? { dangerouslySkipVersionCheck: true } : {})
        });
        return unwrapToolResponse(res);
      } catch (err) {
        lastErr = err;
        const msg = String(err?.message || '');
        if (!skipVersion && /version/i.test(msg)) continue; // reintenta sin chequeo de versión
        if (/not found|no such tool|unknown tool|invalid tool|tool .* does not exist/i.test(msg)) break; // probar otro nombre
        throw err;
      }
    }
  }
  throw lastErr || new Error(`Composio no tiene la herramienta para "${kind}".`);
}

const pickId = d => d?.id || d?.container_id || d?.creation_id || d?.data?.id || d?.media_id || null;
const isVideoUrl = u => /\.(mp4|mov|m4v|webm)(\?|$)/i.test(u) || /\/video\/upload\//.test(u);

async function waitContainerReady(composio, userId, containerId, onLog) {
  // Videos: Instagram los procesa unos segundos o minutos antes de poder publicarlos
  for (let i = 0; i < 40; i++) {
    let code = '';
    try {
      const st = await execTool(composio, userId, 'status', { ig_container_id: containerId, creation_id: containerId, fields: 'status_code,status' });
      code = String(st?.status_code || st?.status || '').toUpperCase();
    } catch { return; } // sin herramienta de estado: el paso de publicar ya espera solo
    if (code === 'FINISHED' || code === 'PUBLISHED') return;
    if (code === 'ERROR' || code === 'EXPIRED') throw new Error(`Instagram no pudo procesar el archivo (${code}). Revisá formato: video MP4 H.264, 3 a 90 s, vertical 9:16.`);
    if (i % 4 === 0) onLog?.(`⏳ Instagram está procesando el video… (${code || 'en curso'})`);
    await sleepMs(10_000);
  }
  throw new Error('Instagram tardó demasiado en procesar el video (más de 6 minutos).');
}

async function publishContainer(composio, userId, igUserId, containerId, onLog) {
  for (let i = 0; i < 12; i++) {
    try {
      return await execTool(composio, userId, 'publish', { ig_user_id: igUserId, creation_id: containerId });
    } catch (err) {
      const msg = String(err?.message || '');
      if (/not ready|in_progress|9007|2207027|media id is not available/i.test(msg) && i < 11) {
        onLog?.('⏳ Todavía procesando, reintento en 15 s…');
        await sleepMs(15_000);
        continue;
      }
      throw err;
    }
  }
  throw new Error('No se pudo publicar: el contenedor nunca quedó listo.');
}

/** ¿Cuántas publicaciones por API le quedan hoy a la cuenta? (null si no se pudo saber) */
export async function getApiPublishingQuota({ apiKey, userId, igUserId = 'me' }) {
  try {
    const composio = createComposioClient(apiKey);
    const d = await execTool(composio, userId, 'limit', { ig_user_id: igUserId, fields: 'quota_usage,config' });
    const row = Array.isArray(d?.data) ? d.data[0] : d;
    return { used: Number(row?.quota_usage ?? NaN), total: Number(row?.config?.quota_total ?? 100) };
  } catch { return null; }
}

/**
 * Publica por la API oficial.
 * @param {{ apiKey, userId, type: 'reel'|'feed'|'story', mediaUrls: string[], caption?: string, onLog?: Function }} opts
 * @returns {Promise<{ mediaId: string, permalink: string }>}
 */
export async function publishInstagramViaApi({ apiKey, userId, type = 'feed', mediaUrls = [], caption = '', onLog, _composio = null, _pollMs = null }) {
  const urls = (mediaUrls || []).filter(Boolean);
  if (!urls.length) throw new Error('No hay archivo para publicar.');
  const bad = urls.find(u => !/^https:\/\//i.test(u) || /localhost|127\.0\.0\.1/.test(u));
  if (bad) throw new Error(`La API de Instagram necesita un link público (https) y recibió: ${bad.slice(0, 80)}`);
  const composio = _composio || createComposioClient(apiKey);
  if (_pollMs != null) pollMs = _pollMs;
  const accs = await composio.connectedAccounts.list({ userIds: [String(userId)], toolkitSlugs: ['instagram'] });
  const items = Array.isArray(accs?.items) ? accs.items : Array.isArray(accs) ? accs : [];
  if (!items.some(a => String(a?.status || '').toUpperCase() === 'ACTIVE')) {
    throw new Error('La cuenta no está conectada por la API (Composio). Conectala desde Acciones → Instagram → Publicar por API oficial.');
  }

  let igUserId = 'me';
  try {
    const info = unwrapToolResponse(await composio.tools.execute('INSTAGRAM_GET_USER_INFO', { userId: String(userId), arguments: { ig_user_id: 'me', fields: 'id,username,account_type' } }));
    igUserId = info?.id || info?.user_id || 'me';
    onLog?.(`🔗 API oficial · @${info?.username || '?'} (${info?.account_type || 'profesional'})`);
  } catch { /* se sigue con "me" */ }

  const cap = String(caption || '').slice(0, 2200);
  let containerId;
  if (type !== 'story' && urls.length > 1) {
    onLog?.(`🧩 Carrusel de ${Math.min(urls.length, 10)} piezas: creando contenedores…`);
    const children = [];
    for (const u of urls.slice(0, 10)) {
      const video = isVideoUrl(u);
      const child = await execTool(composio, userId, 'container', {
        ig_user_id: igUserId, is_carousel_item: true,
        ...(video ? { video_url: u, media_type: 'VIDEO' } : { image_url: u })
      });
      const cid = pickId(child);
      if (!cid) throw new Error('Instagram no devolvió el contenedor de una pieza del carrusel.');
      if (video) await waitContainerReady(composio, userId, cid, onLog);
      children.push(cid);
    }
    const car = await execTool(composio, userId, 'carousel', { ig_user_id: igUserId, children, caption: cap, media_type: 'CAROUSEL' });
    containerId = pickId(car);
  } else {
    const u = urls[0];
    const video = isVideoUrl(u);
    const media_type = type === 'story' ? 'STORIES' : (video ? 'REELS' : undefined);
    onLog?.(`📦 Creando contenedor (${type === 'story' ? 'historia' : video ? 'reel' : 'foto'})…`);
    const c = await execTool(composio, userId, 'container', {
      ig_user_id: igUserId,
      ...(video ? { video_url: u } : { image_url: u }),
      ...(media_type ? { media_type } : {}),
      ...(type !== 'story' ? { caption: cap } : {}),
      ...(media_type === 'REELS' ? { share_to_feed: true } : {})
    });
    containerId = pickId(c);
    if (containerId && video) await waitContainerReady(composio, userId, containerId, onLog);
  }
  if (!containerId) throw new Error('Instagram no devolvió el contenedor.');

  onLog?.('🚀 Publicando…');
  const pub = await publishContainer(composio, userId, igUserId, containerId, onLog);
  const mediaId = pickId(pub) || String(pub?.media_id || '');
  let permalink = String(pub?.permalink || '');
  if (mediaId && !permalink) {
    try {
      const m = await execTool(composio, userId, 'media', { ig_media_id: mediaId, fields: 'permalink' });
      permalink = String(m?.permalink || '');
    } catch { /* el link es opcional */ }
  }
  onLog?.(`✅ Publicado por la API oficial${permalink ? `: ${permalink}` : ''}`);
  return { mediaId, permalink };
}
