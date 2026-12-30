/**
 * meta-instagram-api.mjs — Integración directa con la API oficial de Instagram (Meta)
 * ─────────────────────────────────────────────────────────────────────────────
 * Usa "Instagram API with Instagram Login" (graph.instagram.com + api.instagram.com/oauth),
 * por lo que los clientes pueden conectar su cuenta Business o Creator directamente sin
 * necesitar obligatoriamente una Página de Facebook vinculada.
 *
 * Cero dependencias externas: usa `fetch` nativo de Node 18+.
 *
 * Variables de entorno soportadas:
 *   - META_APP_ID (o INSTAGRAM_APP_ID)
 *   - META_APP_SECRET (o INSTAGRAM_APP_SECRET)
 */

const DEFAULT_API_VERSION = 'v22.0';
const OAUTH_AUTHORIZE_URL = 'https://www.instagram.com/oauth/authorize';
const OAUTH_TOKEN_URL = 'https://api.instagram.com/oauth/access_token';
const GRAPH_BASE_URL = 'https://graph.instagram.com';

export const DEFAULT_INSTAGRAM_SCOPES = [
  'instagram_business_basic',
  'instagram_business_content_publish',
  'instagram_business_manage_comments',
  'instagram_business_manage_insights',
  'instagram_business_manage_messages'
];

let pollDelayMultiplier = 1;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms * pollDelayMultiplier));

/**
 * Solo para tests: permite acelerar los reintentos de polling.
 * @param {number} multiplier
 */
export function _setPollDelayMultiplierForTests(multiplier) {
  pollDelayMultiplier = Number.isFinite(multiplier) && multiplier >= 0 ? multiplier : 1;
}

/**
 * Resuelve las credenciales de la App de Meta desde env o settings de la agencia.
 * @param {object} [settings]
 * @returns {{ appId: string, appSecret: string, apiVersion: string }}
 */
export function resolveMetaConfig(settings = {}) {
  const appId = String(
    process.env.META_APP_ID ||
    process.env.INSTAGRAM_APP_ID ||
    settings?.metaAppId ||
    settings?.instagramAppId ||
    ''
  ).trim();

  const appSecret = String(
    process.env.META_APP_SECRET ||
    process.env.INSTAGRAM_APP_SECRET ||
    settings?.metaAppSecret ||
    settings?.instagramAppSecret ||
    ''
  ).trim();

  const apiVersion = String(
    process.env.META_API_VERSION ||
    settings?.metaApiVersion ||
    DEFAULT_API_VERSION
  ).trim();

  return { appId, appSecret, apiVersion };
}

function assertHttpsMediaUrl(url, label = 'URL multimedia') {
  const value = String(url || '').trim();
  if (!/^https:\/\//i.test(value)) {
    throw new Error(`${label} debe ser una URL pública HTTPS accesible por Meta.`);
  }
  return value;
}

async function graphRequest(pathOrUrl, { method = 'GET', accessToken, params, body, form } = {}) {
  const base = pathOrUrl.startsWith('http')
    ? pathOrUrl
    : `${GRAPH_BASE_URL}/${pathOrUrl.replace(/^\/+/, '')}`;

  const url = new URL(base);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') {
        url.searchParams.set(k, String(v));
      }
    }
  }
  if (accessToken && !url.searchParams.has('access_token')) {
    url.searchParams.set('access_token', String(accessToken));
  }

  const headers = {};
  let reqBody;
  if (form) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(form)) {
      if (v !== undefined && v !== null && v !== '') sp.set(k, String(v));
    }
    reqBody = sp.toString();
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    reqBody = JSON.stringify(body);
  }

  // Con tiempo máximo: en Vercel una llamada colgada consumía toda la función y cortaba a mitad de publicar.
  const res = await fetch(url.toString(), { method, headers, body: reqBody, signal: AbortSignal.timeout(30_000) });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  if (!res.ok || data?.error) {
    const errObj = data?.error || {};
    const msg = errObj.message || data?.error_message || `Error HTTP ${res.status} en Meta Graph API`;
    const err = new Error(msg);
    err.status = res.status;
    err.code = errObj.code;
    err.subcode = errObj.error_subcode;
    err.type = errObj.type;
    err.fbtraceId = errObj.fbtrace_id;
    throw err;
  }

  return data;
}

/**
 * 1. Genera la URL de OAuth para que el cliente autorice a la App de la agencia.
 * @param {object} opts
 * @param {string} opts.appId
 * @param {string} opts.redirectUri
 * @param {string} [opts.state]
 * @param {string[]} [opts.scopes]
 * @returns {string}
 */
export function createInstagramOAuthUrl({
  appId,
  redirectUri,
  state = '',
  scopes = DEFAULT_INSTAGRAM_SCOPES
}) {
  const id = String(appId || '').trim();
  const redirect = String(redirectUri || '').trim();
  if (!id) throw new Error('Falta META_APP_ID (o INSTAGRAM_APP_ID).');
  if (!redirect) throw new Error('Falta redirectUri para el flujo OAuth de Instagram.');

  const url = new URL(OAUTH_AUTHORIZE_URL);
  url.searchParams.set('enable_fb_login', '0');
  url.searchParams.set('force_authentication', '1');
  url.searchParams.set('client_id', id);
  url.searchParams.set('redirect_uri', redirect);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', (scopes || DEFAULT_INSTAGRAM_SCOPES).join(','));
  if (state) url.searchParams.set('state', String(state));
  return url.toString();
}

/**
 * 2. Intercambia el `code` del callback OAuth por un token de corta duración (1 hora).
 */
export async function exchangeCodeForToken({ appId, appSecret, redirectUri, code }) {
  if (!appId || !appSecret) throw new Error('Faltan META_APP_ID y META_APP_SECRET.');
  if (!redirectUri) throw new Error('Falta redirectUri.');
  if (!code) throw new Error('Falta el código OAuth (code) devuelto por Instagram.');

  const cleanCode = String(code).replace(/#_$/, '').trim();
  const data = await graphRequest(OAUTH_TOKEN_URL, {
    method: 'POST',
    form: {
      client_id: appId,
      client_secret: appSecret,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
      code: cleanCode
    }
  });

  // Instagram puede devolver { data: [{ access_token, user_id, permissions }] } o directo en la raíz
  const entry = Array.isArray(data?.data) ? data.data[0] : data;
  if (!entry?.access_token) {
    throw new Error('Instagram no devolvió access_token al intercambiar el código.');
  }
  return {
    accessToken: entry.access_token,
    userId: String(entry.user_id || ''),
    permissions: entry.permissions || []
  };
}

/**
 * 3. Convierte el token corto (1h) en un token largo (60 días).
 */
export async function exchangeForLongLivedToken({ appSecret, shortLivedToken }) {
  if (!appSecret) throw new Error('Falta META_APP_SECRET para obtener token de larga duración.');
  if (!shortLivedToken) throw new Error('Falta shortLivedToken.');

  const data = await graphRequest('access_token', {
    method: 'GET',
    params: {
      grant_type: 'ig_exchange_token',
      client_secret: appSecret,
      access_token: shortLivedToken
    }
  });

  const expiresIn = Number(data.expires_in) || 60 * 24 * 3600;
  return {
    accessToken: data.access_token,
    tokenType: data.token_type || 'bearer',
    expiresIn,
    expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString()
  };
}

/**
 * 4. Renueva un token largo vigente por otros 60 días sin molestar al cliente.
 */
export async function refreshLongLivedToken({ accessToken }) {
  if (!accessToken) throw new Error('Falta accessToken para renovar.');
  const data = await graphRequest('refresh_access_token', {
    method: 'GET',
    params: {
      grant_type: 'ig_refresh_token',
      access_token: accessToken
    }
  });

  const expiresIn = Number(data.expires_in) || 60 * 24 * 3600;
  return {
    accessToken: data.access_token,
    tokenType: data.token_type || 'bearer',
    expiresIn,
    expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString()
  };
}

/**
 * Comprueba si appSecret es la clave secreta de la App de Instagram, usando el token de una cuenta ya conectada.
 * Instagram valida el secreto antes que nada en ig_exchange_token: un secreto ajeno (por ejemplo el de la App
 * general de Facebook) responde "Error validating client secret". Sin esto, el canje del código OAuth falla con un
 * engañoso "redirect_uri is identical" aunque la dirección coincida.
 * @returns {Promise<{ ok: boolean|null, reason?: string }>} ok=null cuando no se pudo comprobar.
 */
export async function checkInstagramAppSecret({ appSecret, accessToken }) {
  if (!appSecret) return { ok: false, reason: 'missing_secret' };
  if (!accessToken) return { ok: null, reason: 'no_token' };
  try {
    await graphRequest('access_token', {
      method: 'GET',
      params: { grant_type: 'ig_exchange_token', client_secret: appSecret, access_token: accessToken }
    });
    return { ok: true };
  } catch (err) {
    if (/validating client secret/i.test(String(err?.message || ''))) return { ok: false, reason: 'wrong_secret' };
    return { ok: null, reason: String(err?.message || err).slice(0, 200) };
  }
}

/**
 * Helper completo para el callback OAuth: code -> token corto -> token 60 días -> perfil.
 */
export async function connectWithAuthCode({
  appId,
  appSecret,
  redirectUri,
  code,
  apiVersion = DEFAULT_API_VERSION
}) {
  const shortTok = await exchangeCodeForToken({ appId, appSecret, redirectUri, code });
  const longTok = await exchangeForLongLivedToken({
    appSecret,
    shortLivedToken: shortTok.accessToken
  });
  const profile = await getInstagramProfile({
    accessToken: longTok.accessToken,
    igUserId: 'me',
    apiVersion
  });

  return {
    igUserId: String(profile.user_id || profile.id || shortTok.userId),
    username: profile.username || '',
    name: profile.name || '',
    accountType: profile.account_type || '',
    profilePictureUrl: profile.profile_picture_url || '',
    followersCount: profile.followers_count ?? null,
    accessToken: longTok.accessToken,
    expiresAt: longTok.expiresAt,
    permissions: shortTok.permissions
  };
}

/**
 * Obtiene el perfil oficial de la cuenta conectada.
 */
export async function getInstagramProfile({
  accessToken,
  igUserId = 'me',
  apiVersion = DEFAULT_API_VERSION
}) {
  if (!accessToken) throw new Error('Falta accessToken de Instagram.');
  return graphRequest(`${apiVersion}/${igUserId}`, {
    accessToken,
    params: {
      fields: 'id,user_id,username,name,biography,account_type,profile_picture_url,followers_count,follows_count,media_count'
    }
  });
}

/**
 * Consulta cuántas publicaciones por API quedan disponibles en la ventana móvil de 24h.
 */
export async function getInstagramPublishingLimit({
  accessToken,
  igUserId = 'me',
  apiVersion = DEFAULT_API_VERSION
}) {
  if (!accessToken) throw new Error('Falta accessToken de Instagram.');
  const data = await graphRequest(`${apiVersion}/${igUserId}/content_publishing_limit`, {
    accessToken,
    params: { fields: 'config,quota_usage' }
  });
  const entry = Array.isArray(data?.data) ? data.data[0] : data;
  return {
    quotaUsage: entry?.quota_usage ?? 0,
    quotaTotal: entry?.config?.quota_total ?? 50,
    quotaDuration: entry?.config?.quota_duration ?? 86400
  };
}

function parseInsightValue(insightsPayload, metricName) {
  const list = Array.isArray(insightsPayload?.data) ? insightsPayload.data : [];
  const item = list.find((m) => m?.name === metricName);
  if (!item) return null;
  if (item.total_value && Number.isFinite(Number(item.total_value.value))) {
    return Number(item.total_value.value);
  }
  if (Array.isArray(item.values) && item.values.length) {
    return item.values.reduce((acc, v) => acc + (Number(v?.value) || 0), 0);
  }
  return null;
}

/**
 * Obtiene perfil, métricas de cuenta (28 días) y últimos posts publicados.
 */
export async function getInstagramAnalytics({
  accessToken,
  igUserId = 'me',
  mediaLimit = 25,
  apiVersion = DEFAULT_API_VERSION
}) {
  const profile = await getInstagramProfile({ accessToken, igUserId, apiVersion });
  const resolvedId = String(profile.user_id || profile.id || igUserId);
  const warnings = [];

  let accountInsights = {};
  try {
    const nowSec = Math.floor(Date.now() / 1000);
    const sinceSec = nowSec - 28 * 86400;
    const raw = await graphRequest(`${apiVersion}/${resolvedId}/insights`, {
      accessToken,
      params: {
        metric: 'reach,views,profile_views,accounts_engaged,total_interactions',
        period: 'day',
        metric_type: 'total_value',
        since: sinceSec,
        until: nowSec
      }
    });
    accountInsights = {
      reach28d: parseInsightValue(raw, 'reach'),
      views28d: parseInsightValue(raw, 'views'),
      profileViews28d: parseInsightValue(raw, 'profile_views'),
      accountsEngaged28d: parseInsightValue(raw, 'accounts_engaged'),
      totalInteractions28d: parseInsightValue(raw, 'total_interactions')
    };
  } catch (err) {
    warnings.push(`No se pudieron leer insights de cuenta: ${err.message}`);
  }

  let recentMedia = [];
  try {
    const mediaRes = await graphRequest(`${apiVersion}/${resolvedId}/media`, {
      accessToken,
      params: {
        fields: 'id,caption,media_type,media_product_type,permalink,thumbnail_url,media_url,timestamp,like_count,comments_count',
        limit: Math.min(Math.max(Number(mediaLimit) || 12, 1), 50)
      }
    });
    recentMedia = Array.isArray(mediaRes?.data) ? mediaRes.data : [];
  } catch (err) {
    warnings.push(`No se pudieron leer medios recientes: ${err.message}`);
  }

  // Enriquecer cada post con sus insights reales (reach, views, saved, shares, total_interactions)
  // De a 5 a la vez para no pegarle a Meta con decenas de llamadas juntas; si Meta corta por límite, se deja de pedir.
  let rateLimited = false;
  const isRateLimit = (err) => /rate|limit|too many|429|\(#(4|17|32|613)\)/i.test(String(err?.message || ''));
  const enrich = async (m) => {
      if (!m?.id || rateLimited) return;
      try {
        const ins = await graphRequest(`${apiVersion}/${m.id}/insights`, {
          accessToken,
          params: { metric: 'reach,views,saved,shares,total_interactions' }
        });
        m.insights = {
          reach: parseInsightValue(ins, 'reach'),
          views: parseInsightValue(ins, 'views'),
          saved: parseInsightValue(ins, 'saved'),
          shares: parseInsightValue(ins, 'shares'),
          totalInteractions: parseInsightValue(ins, 'total_interactions')
        };
      } catch (err) {
        if (isRateLimit(err)) { rateLimited = true; m.insights = null; return; }
        // Algunos tipos de media o cuentas nuevas no exponen todas las métricas; intentar subset básico
        try {
          const insFallback = await graphRequest(`${apiVersion}/${m.id}/insights`, {
            accessToken,
            params: { metric: 'reach,saved,shares' }
          });
          m.insights = {
            reach: parseInsightValue(insFallback, 'reach'),
            views: null,
            saved: parseInsightValue(insFallback, 'saved'),
            shares: parseInsightValue(insFallback, 'shares'),
            totalInteractions: null
          };
        } catch {
          m.insights = null;
        }
      }
      // Extras opcionales según el tipo: retención en reels; visitas al perfil y seguidores ganados en el feed.
      // Si Meta no los da para esta publicación, se sigue con lo básico.
      const product = String(m.media_product_type || '').toUpperCase();
      const extra = product === 'REELS' ? 'ig_reels_avg_watch_time,ig_reels_video_view_total_time'
        : product === 'FEED' ? 'profile_visits,follows' : '';
      if (m.insights && extra) {
        try {
          const ex = await graphRequest(`${apiVersion}/${m.id}/insights`, { accessToken, params: { metric: extra } });
          if (product === 'REELS') {
            const avgMs = parseInsightValue(ex, 'ig_reels_avg_watch_time');
            const totalMs = parseInsightValue(ex, 'ig_reels_video_view_total_time');
            m.insights.avgWatchSec = avgMs === null ? null : Math.round(avgMs / 100) / 10;
            m.insights.watchTimeTotalSec = totalMs === null ? null : Math.round(totalMs / 1000);
          } else {
            m.insights.profileVisits = parseInsightValue(ex, 'profile_visits');
            m.insights.follows = parseInsightValue(ex, 'follows');
          }
        } catch (err) {
          if (isRateLimit(err)) rateLimited = true; // los extras son opcionales
        }
      }
  };
  const queue = recentMedia.slice();
  await Promise.all(Array.from({ length: Math.min(5, queue.length) }, async () => {
    while (queue.length) await enrich(queue.shift());
  }));
  if (rateLimited) warnings.push('Meta limitó las consultas: algunas publicaciones quedaron sin métricas en esta sincronización.');

  return {
    profile,
    accountInsights,
    recentMedia,
    warnings
  };
}

async function waitForContainerReady({
  accessToken,
  creationId,
  apiVersion = DEFAULT_API_VERSION,
  maxAttempts = 30,
  intervalMs = 3000
}) {
  for (let i = 0; i < maxAttempts; i++) {
    const statusRes = await graphRequest(`${apiVersion}/${creationId}`, {
      accessToken,
      params: { fields: 'status_code,status' }
    });
    const code = String(statusRes?.status_code || '').toUpperCase();
    if (code === 'FINISHED' || code === 'PUBLISHED') {
      return statusRes;
    }
    if (code === 'ERROR' || code === 'EXPIRED') {
      throw new Error(`Meta rechazó el procesamiento del archivo (${code}): ${statusRes?.status || 'sin detalle'}`);
    }
    await sleep(intervalMs);
  }
  throw new Error('Tiempo agotado esperando que Instagram procese el archivo multimedia.');
}

export function isVideoMediaUrl(url) {
  const s = String(url || '').trim();
  if (!s) return false;
  if (/\.(jpg|jpeg|png|webp|gif)(\?.*)?$/i.test(s)) return false;
  return /\.(mp4|mov|m4v|webm|mkv|avi)(\?.*)?$/i.test(s)
    || /\/video\/upload\//i.test(s)
    || /^https:\/\/lh[3-6]\.googleusercontent\.com\/pw\/[^=]+=dv$/i.test(s);
}

export function ensureMetaCompatibleVideoUrl(url) {
  const s = String(url || '').trim();
  if (!s || !isVideoMediaUrl(s)) return s;
  if (s.includes('res.cloudinary.com') && s.includes('/video/upload/')) {
    const [base, query] = s.split('?');
    const needsMp4 = !/\.mp4$/i.test(base) || /\.(webm|mov|mkv|avi)$/i.test(base);
    const hasTrans = /\/video\/upload\/[^/]*(f_mp4|vc_h264)/i.test(base);
    let next = base;
    if (!hasTrans && needsMp4) {
      next = next.replace('/video/upload/', '/video/upload/f_mp4,vc_h264,ac_aac/');
    }
    if (/\.(webm|mov|mkv|avi|m4v)$/i.test(next)) {
      next = next.replace(/\.(webm|mov|mkv|avi|m4v)$/i, '.mp4');
    }
    return query ? `${next}?${query}` : next;
  }
  return s;
}

async function createSingleContainer({
  accessToken,
  igUserId,
  apiVersion,
  imageUrl,
  videoUrl,
  mediaType,
  caption,
  isCarouselItem = false,
  shareToFeed = true,
  coverUrl,
  thumbOffset
}) {
  const payload = {};

  if (isCarouselItem) {
    payload.is_carousel_item = true;
  } else if (caption) {
    payload.caption = String(caption);
  }

  if (videoUrl) {
    payload.video_url = assertHttpsMediaUrl(videoUrl, 'videoUrl');
    if (mediaType === 'STORIES') {
      payload.media_type = 'STORIES';
    } else if (!isCarouselItem) {
      payload.media_type = 'REELS';
      payload.share_to_feed = Boolean(shareToFeed);
      if (coverUrl) payload.cover_url = assertHttpsMediaUrl(coverUrl, 'coverUrl');
      if (Number.isFinite(Number(thumbOffset))) payload.thumb_offset = Number(thumbOffset);
    } else {
      payload.media_type = 'VIDEO';
    }
  } else if (imageUrl) {
    payload.image_url = assertHttpsMediaUrl(imageUrl, 'imageUrl');
    if (mediaType === 'STORIES' && !isCarouselItem) {
      payload.media_type = 'STORIES';
    }
  } else {
    throw new Error('Cada pieza debe incluir imageUrl o videoUrl.');
  }

  const res = await graphRequest(`${apiVersion}/${igUserId}/media`, {
    method: 'POST',
    accessToken,
    body: payload
  });

  if (!res?.id) {
    throw new Error('Meta no devolvió creation_id al crear el contenedor.');
  }
  return String(res.id);
}

/**
 * Publica contenido en Instagram vía Graph API oficial.
 * Soporta: foto de feed, Reel/video, Historia (imagen o video) y Carrusel (2 a 10 piezas).
 *
 * @param {object} opts
 * @param {string} opts.accessToken
 * @param {string} [opts.igUserId='me']
 * @param {string} [opts.kind='feed'] - 'feed' | 'reel' | 'story' | 'carousel'
 * @param {string} [opts.caption]
 * @param {string} [opts.imageUrl]
 * @param {string} [opts.videoUrl]
 * @param {Array<{imageUrl?: string, videoUrl?: string}>} [opts.items] - Para carrusel
 * @param {boolean} [opts.shareToFeed=true] - Para Reels
 * @param {string} [opts.coverUrl] - Portada opcional para Reels
 * @param {number} [opts.thumbOffset] - Milisegundo de portada para Reels
 * @param {string} [opts.apiVersion='v22.0']
 */
export async function publishToInstagram({
  accessToken,
  igUserId = 'me',
  kind = 'feed',
  caption = '',
  imageUrl = '',
  videoUrl = '',
  items = [],
  shareToFeed = true,
  coverUrl = '',
  thumbOffset,
  apiVersion = DEFAULT_API_VERSION,
  containerAttempts // cuántas veces consultar (cada 3 s) si Instagram terminó de procesar; por defecto 30
}) {
  if (!accessToken) throw new Error('Falta accessToken de Instagram.');

  const normalizedKind = String(kind || 'feed').toLowerCase();
  let topContainerId;

  if (normalizedKind === 'carousel' || (Array.isArray(items) && items.length > 1)) {
    if (!Array.isArray(items) || items.length < 2 || items.length > 10) {
      throw new Error('Un carrusel requiere entre 2 y 10 piezas.');
    }

    const childIds = [];
    for (const item of items) {
      const childId = await createSingleContainer({
        accessToken,
        igUserId,
        apiVersion,
        imageUrl: item.imageUrl,
        videoUrl: item.videoUrl,
        isCarouselItem: true
      });
      await waitForContainerReady({ accessToken, creationId: childId, apiVersion, maxAttempts: containerAttempts });
      childIds.push(childId);
    }

    const carouselRes = await graphRequest(`${apiVersion}/${igUserId}/media`, {
      method: 'POST',
      accessToken,
      body: {
        media_type: 'CAROUSEL',
        children: childIds.join(','),
        ...(caption ? { caption: String(caption) } : {})
      }
    });
    if (!carouselRes?.id) {
      throw new Error('Meta no devolvió ID para el contenedor del carrusel.');
    }
    topContainerId = String(carouselRes.id);
    await waitForContainerReady({ accessToken, creationId: topContainerId, apiVersion, maxAttempts: containerAttempts });
  } else {
    const mediaType = normalizedKind === 'story' ? 'STORIES' : undefined;
    topContainerId = await createSingleContainer({
      accessToken,
      igUserId,
      apiVersion,
      imageUrl,
      videoUrl,
      mediaType,
      caption,
      shareToFeed,
      coverUrl,
      thumbOffset
    });
    await waitForContainerReady({ accessToken, creationId: topContainerId, apiVersion, maxAttempts: containerAttempts });
  }

  const published = await graphRequest(`${apiVersion}/${igUserId}/media_publish`, {
    method: 'POST',
    accessToken,
    body: { creation_id: topContainerId }
  });

  const mediaId = String(published?.id || '');
  let permalink = '';
  if (mediaId) {
    try {
      const info = await graphRequest(`${apiVersion}/${mediaId}`, {
        accessToken,
        params: { fields: 'id,permalink,timestamp' }
      });
      permalink = info?.permalink || '';
    } catch {
      // No es crítico si falla la lectura inmediata del permalink
    }
  }

  return {
    success: true,
    mediaId,
    containerId: topContainerId,
    permalink
  };
}

/**
 * Responde un comentario en un post propio vía API oficial.
 */
export async function replyToComment({
  accessToken,
  commentId,
  message,
  apiVersion = DEFAULT_API_VERSION
}) {
  if (!accessToken) throw new Error('Falta accessToken.');
  if (!commentId) throw new Error('Falta commentId.');
  if (!message) throw new Error('Falta message.');

  return graphRequest(`${apiVersion}/${commentId}/replies`, {
    method: 'POST',
    accessToken,
    body: { message: String(message) }
  });
}

/**
 * Responde un DM entrante dentro de la ventana oficial de 24 horas.
 */
export async function sendInstagramReply({
  accessToken,
  igUserId = 'me',
  recipientId,
  message,
  apiVersion = DEFAULT_API_VERSION
}) {
  if (!accessToken) throw new Error('Falta accessToken.');
  if (!recipientId) throw new Error('Falta recipientId (IGSID del usuario).');
  if (!message) throw new Error('Falta message.');

  return graphRequest(`${apiVersion}/${igUserId}/messages`, {
    method: 'POST',
    accessToken,
    body: {
      recipient: { id: String(recipientId) },
      message: { text: String(message) }
    }
  });
}

/**
 * Lee conversaciones y mensajes recientes de Instagram Direct vía API oficial.
 * Requiere el permiso `instagram_business_manage_messages`.
 */
export async function getInstagramConversations({
  accessToken,
  igUserId = 'me',
  limit = 20,
  messagesPerThread = 15,
  apiVersion = DEFAULT_API_VERSION
}) {
  if (!accessToken) throw new Error('Falta accessToken.');
  const safeLimit = Math.max(1, Math.min(50, Number(limit) || 20));
  const safeMsgs = Math.max(1, Math.min(25, Number(messagesPerThread) || 15));
  const fields = `id,updated_time,participants,messages.limit(${safeMsgs}){id,message,from,to,created_time}`;
  const data = await graphRequest(`${apiVersion}/${igUserId}/conversations`, {
    accessToken,
    query: {
      platform: 'instagram',
      fields,
      limit: safeLimit
    }
  });
  return Array.isArray(data?.data) ? data.data : [];
}

function normalizeIgUrl(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

/** Código de la publicación: es el mismo en /p/X/, /reel/X/ y /usuario/p/X/. */
export function igShortcode(url) {
  const m = String(url || '').match(/instagram\.com\/(?:[A-Za-z0-9._]+\/)?(?:p|reels?|tv)\/([A-Za-z0-9_-]+)/i);
  return m ? m[1] : '';
}

const captionKey = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9ñ]+/g, ' ').trim().slice(0, 90);
const sameKind = (postType, mediaType) => {
  const t = String(postType || 'feed');
  if (mediaType === 'reel') return t === 'reel';
  if (mediaType === 'carousel') return t === 'carousel' || t === 'feed';
  return mediaType === 'feed' && ['feed', 'post', 'image'].includes(t);
};
const LINK_WINDOW_MS = 6 * 3600_000;

/**
 * Publicación propia (la armó la agencia) que salió por Chrome sin guardar el enlace: se reconoce
 * por tipo, fecha real de publicación (±6 h) y el comienzo de la descripción. Pide las tres cosas y
 * un único candidato: si hay dos posts parecidos en esa ventana, no liga ninguno (mejor sin dato que mal ligado).
 */
function findUnlinkedOwnPost(posts, media, mediaType) {
  const key = captionKey(media.caption);
  const at = Date.parse(media.timestamp || '');
  if (key.length < 30 || !Number.isFinite(at)) return null;
  const found = posts.filter(p => {
    if (p.importedFromIg || p.igMediaId || p.status !== 'published' || !sameKind(p.type, mediaType)) return false;
    if (p.igPostUrl && igShortcode(p.igPostUrl)) return false; // ya apunta a otra publicación
    const gap = Math.abs(Date.parse(p.publishedAt || '') - at);
    return gap <= LINK_WINDOW_MS && captionKey(p.caption) === key;
  });
  return found.length === 1 ? found[0] : null;
}

function mapMetaMediaType(mediaType, productType) {
  const mt = String(mediaType || '').toUpperCase();
  const pt = String(productType || '').toUpperCase();
  if (pt === 'REELS' || mt === 'VIDEO') return 'reel';
  if (pt === 'STORY') return 'story';
  if (mt === 'CAROUSEL_ALBUM') return 'carousel';
  return 'feed';
}

/**
 * Aplica los datos reales obtenidos por Meta Graph API al objeto `client` de la agencia:
 * foto de perfil, bio/descripción, métricas de cuenta, insights 28d y posts reales con sus estadísticas.
 */
export function applyMetaAnalyticsToClient(client, analytics) {
  if (!client || !analytics) return client;
  const profile = analytics.profile || {};
  const acc = analytics.accountInsights || {};
  const media = Array.isArray(analytics.recentMedia) ? analytics.recentMedia : [];
  const nowIso = new Date().toISOString();

  client.metrics = client.metrics || {};

  if (profile.username && !client.igHandle) {
    client.igHandle = String(profile.username).replace(/^@+/, '');
  }
  if (profile.profile_picture_url) {
    client.profilePicUrl = profile.profile_picture_url;
  }
  if (profile.biography) {
    if (!client.originalBio) client.originalBio = profile.biography;
    client.currentBio = profile.biography;
  }
  if (Number.isFinite(Number(profile.followers_count))) {
    const followers = Number(profile.followers_count);
    if (!(client.metrics.followersStart > 0)) client.metrics.followersStart = followers;
    client.metrics.followers = followers;
  }
  if (Number.isFinite(Number(profile.follows_count))) {
    client.metrics.following = Number(profile.follows_count);
  }
  if (Number.isFinite(Number(profile.media_count))) {
    client.metrics.igPostsTotal = Number(profile.media_count);
  }

  client.igConnected = true;
  if (client.status === 'pending_setup') client.status = 'active';

  const reach28d = Number(acc.reach28d) || 0;
  const views28d = Number(acc.views28d) || 0;
  const profileViews28d = Number(acc.profileViews28d) || 0;
  const accountsEngaged28d = Number(acc.accountsEngaged28d) || 0;
  const totalInteractions28d = Number(acc.totalInteractions28d) || 0;

  if (reach28d > 0) client.metrics.reachMonthly = reach28d;
  if (views28d > 0) client.metrics.viewsMonthly = views28d;
  if (profileViews28d > 0) client.metrics.profileViewsMonthly = profileViews28d;
  if (accountsEngaged28d > 0) client.metrics.accountsEngagedMonthly = accountsEngaged28d;
  if (totalInteractions28d > 0) client.metrics.totalInteractionsMonthly = totalInteractions28d;

  const followersNum = Number(client.metrics.followers) || 0;
  let engRate = 0;
  if (followersNum > 0 && totalInteractions28d > 0) {
    engRate = Number(((totalInteractions28d / followersNum) * 100).toFixed(2));
  } else if (followersNum > 0 && media.length) {
    const sampleInter = media.reduce((sum, m) => (
      sum + (Number(m.like_count) || 0) + (Number(m.comments_count) || 0)
      + (Number(m.insights?.saved) || 0) + (Number(m.insights?.shares) || 0)
    ), 0);
    if (sampleInter > 0) engRate = Number(((sampleInter / media.length / followersNum) * 100).toFixed(2));
  }
  if (engRate > 0) client.metrics.engagementRate = engRate;

  const deletedSet = new Set((client.deletedPostIds || []).map(x => normalizeIgUrl(x)));
  const deletedCodes = new Set((client.deletedPostIds || []).map(x => igShortcode(x)).filter(Boolean));
  client.posts = Array.isArray(client.posts) ? client.posts : [];

  const postSummaries = [];
  const visiblePosts = [];

  for (const m of media) {
    if (!m?.id) continue;
    const cleanPermalink = normalizeIgUrl(m.permalink);
    const permalinkWithSlash = cleanPermalink ? `${cleanPermalink}/` : '';
    const mediaType = mapMetaMediaType(m.media_type, m.media_product_type);
    const displayUrl = m.thumbnail_url || m.media_url || '';
    const likes = Number(m.like_count) || 0;
    const comments = Number(m.comments_count) || 0;
    const reach = m.insights?.reach ?? null;
    const views = m.insights?.views ?? null;
    const saved = m.insights?.saved ?? null;
    const shares = m.insights?.shares ?? null;
    const totalInteractions = m.insights?.totalInteractions ?? (likes + comments + (Number(saved) || 0) + (Number(shares) || 0));
    const avgWatchSec = m.insights?.avgWatchSec ?? null;
    const profileVisits = m.insights?.profileVisits ?? null;
    const follows = m.insights?.follows ?? null;
    const code = igShortcode(m.permalink);

    postSummaries.push({
      id: String(m.id),
      type: mediaType,
      permalink: permalinkWithSlash || m.permalink || '',
      caption: m.caption || '',
      timestamp: m.timestamp || null,
      likes,
      comments,
      reach,
      views,
      saved,
      shares,
      totalInteractions,
      avgWatchSec,
      profileVisits,
      follows
    });

    if (displayUrl && permalinkWithSlash) {
      visiblePosts.push({
        url: permalinkWithSlash,
        mediaUrl: displayUrl,
        type: mediaType,
        caption: m.caption || ''
      });
    }

    if (deletedSet.has(String(m.id)) || (code && deletedCodes.has(code))
      || (cleanPermalink && (deletedSet.has(cleanPermalink) || deletedSet.has(permalinkWithSlash)))) {
      continue;
    }

    // La misma publicación puede estar guardada con otra forma de URL (/p/ o /reel/, con o sin usuario).
    // Gana la propia de la agencia (tiene tipo A–G, pilar y plantilla) sobre la copia importada.
    const matches = client.posts.filter(p => (
      (p.igMediaId && String(p.igMediaId) === String(m.id))
      || (code && igShortcode(p.igPostUrl) === code)
      || (cleanPermalink && normalizeIgUrl(p.igPostUrl) === cleanPermalink)
    ));
    // Una propia archivada a mano se respeta: no revive ni se lleva las métricas.
    const existing = matches.find(p => !p.importedFromIg && p.status !== 'archived')
      || findUnlinkedOwnPost(client.posts, m, mediaType)
      || matches.find(p => p.status !== 'archived' && String(p.igMediaId || '') === String(m.id))
      || matches.find(p => p.status !== 'archived')
      || matches[0]
      || null;
    // Las demás copias importadas de la misma publicación (otra forma de URL) quedan archivadas como duplicadas
    if (existing && existing.status !== 'archived') {
      for (const dup of matches) {
        if (dup !== existing && dup.importedFromIg && dup.status !== 'archived') {
          dup.status = 'archived';
          dup.duplicateOf = existing.id;
          dup.duplicateOfMediaId = String(m.id);
          delete dup.igMediaId; // un solo post por publicación de Instagram
        }
      }
    }

    if (existing) {
      existing.igMediaId = String(m.id);
      if (permalinkWithSlash) existing.igPostUrl = permalinkWithSlash;
      if (displayUrl && (!existing.mediaUrl || /cdninstagram\.com|fbcdn\.net/i.test(existing.mediaUrl))) {
        existing.mediaUrl = displayUrl;
      }
      if (m.thumbnail_url) existing.thumbnailUrl = m.thumbnail_url;
      if (m.timestamp && !existing.publishedAt) existing.publishedAt = m.timestamp;
      existing.likes = likes;
      existing.comments = comments;
      if (reach !== null) existing.reach = reach;
      if (views !== null) existing.views = views;
      if (saved !== null) existing.saved = saved;
      if (shares !== null) existing.shares = shares;
      if (avgWatchSec !== null) existing.avgWatchSec = avgWatchSec;
      if (profileVisits !== null) existing.profileVisits = profileVisits;
      if (follows !== null) existing.follows = follows;
      if (m.insights) {
        existing.totalInteractions = totalInteractions;
        existing.metricsSource = 'meta_api';
        existing.metricsUpdatedAt = nowIso;
      }
      if (existing.status !== 'archived') existing.status = 'published';
    } else if (displayUrl || permalinkWithSlash) {
      client.posts.push({
        id: `ig_${String(m.id)}`,
        igMediaId: String(m.id),
        type: mediaType,
        title: (m.caption || 'Publicación IG').split('\n')[0].slice(0, 60),
        caption: m.caption || '',
        mediaUrl: displayUrl,
        ...(m.thumbnail_url ? { thumbnailUrl: m.thumbnail_url } : {}),
        igPostUrl: permalinkWithSlash || m.permalink || '',
        status: 'published',
        publishedAt: m.timestamp || nowIso,
        likes,
        comments,
        ...(reach !== null ? { reach } : {}),
        ...(views !== null ? { views } : {}),
        ...(saved !== null ? { saved } : {}),
        ...(shares !== null ? { shares } : {}),
        ...(avgWatchSec !== null ? { avgWatchSec } : {}),
        ...(profileVisits !== null ? { profileVisits } : {}),
        ...(follows !== null ? { follows } : {}),
        totalInteractions,
        ...(m.insights ? { metricsSource: 'meta_api', metricsUpdatedAt: nowIso } : {}),
        importedFromIg: true
      });
    }
  }

  const accountSummary = {
    followers: client.metrics.followers || 0,
    following: client.metrics.following || 0,
    postsTotal: client.metrics.igPostsTotal || 0,
    reach28d,
    views28d,
    profileViews28d,
    accountsEngaged28d,
    totalInteractions28d,
    engagementRate: client.metrics.engagementRate || 0
  };

  client.instagramSnapshot = {
    ...(client.instagramSnapshot || {}),
    handle: profile.username || client.igHandle || '',
    name: profile.name || client.businessName || '',
    bio: profile.biography || client.currentBio || '',
    profilePicUrl: profile.profile_picture_url || client.profilePicUrl || '',
    followers: client.metrics.followers ?? null,
    following: client.metrics.following ?? null,
    postsTotal: client.metrics.igPostsTotal ?? null,
    isLoggedIn: true,
    scrapedAt: nowIso,
    source: 'meta_api',
    visiblePosts,
    insights: {
      account: accountSummary,
      posts: postSummaries
    }
  };

  client.igAnalytics = {
    account: accountSummary,
    posts: postSummaries,
    dmSalesCount: client.metrics.dmSalesCount || 0,
    postsPublishedInternal: client.posts.filter(p => p.status === 'published').length,
    updatedAt: nowIso,
    source: 'meta_api'
  };

  if (client.metaInstagram) {
    client.metaInstagram.username = profile.username || client.metaInstagram.username || '';
    client.metaInstagram.profilePictureUrl = profile.profile_picture_url || client.metaInstagram.profilePictureUrl || '';
    client.metaInstagram.followersCount = profile.followers_count ?? client.metaInstagram.followersCount ?? null;
    client.metaInstagram.lastSyncedAt = nowIso;
  }

  return client;
}
