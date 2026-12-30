/**
 * Business Discovery (API oficial de Meta, Facebook Login): lee los datos públicos de cualquier
 * cuenta PROFESIONAL de Instagram sin abrir el navegador. Lo usa la búsqueda de prospectos.
 *
 * Requiere una cuenta de Instagram profesional vinculada a una página de Facebook y un token de usuario
 * de Facebook con permisos: instagram_basic, pages_show_list, pages_read_engagement (business_management opcional).
 * La configuración vive en db.settings.metaDiscovery = { token, igBusinessId, igUsername, appId, appSecret, expiresAt }.
 * Las cuentas personales (no profesionales) no aparecen en Business Discovery: para esas se lee la página.
 */
import { classifyWebPresence } from './prospect-search-plan.mjs';

export const GRAPH_FB = 'https://graph.facebook.com/v22.0';
export const DISCOVERY_SCOPES = ['instagram_basic', 'pages_show_list', 'pages_read_engagement', 'business_management'];

async function graph(pathOrUrl, params = {}, { fetchImpl = fetch } = {}) {
  const url = new URL(pathOrUrl.startsWith('http') ? pathOrUrl : `${GRAPH_FB}/${pathOrUrl.replace(/^\/+/, '')}`);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(20_000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    const e = new Error(data.error?.error_user_msg || data.error?.message || `Meta respondió ${res.status}`);
    e.code = data.error?.code;
    e.subcode = data.error?.error_subcode;
    throw e;
  }
  return data;
}

/** Cambia un token corto (1-2 h) por uno largo (60 días). Necesita App ID y App Secret de la app de Meta. */
export async function exchangeLongLivedUserToken({ appId, appSecret, token }, opts) {
  const d = await graph('oauth/access_token', { grant_type: 'fb_exchange_token', client_id: appId, client_secret: appSecret, fb_exchange_token: token }, opts);
  return { token: d.access_token, expiresAt: d.expires_in ? new Date(Date.now() + d.expires_in * 1000).toISOString() : '' };
}

/** Código OAuth → token de usuario (y largo si hay secret). */
export async function exchangeOAuthCode({ appId, appSecret, redirectUri, code }, opts) {
  const d = await graph('oauth/access_token', { client_id: appId, client_secret: appSecret, redirect_uri: redirectUri, code }, opts);
  return exchangeLongLivedUserToken({ appId, appSecret, token: d.access_token }, opts);
}

export function facebookOAuthUrl({ appId, redirectUri, state }) {
  const u = new URL('https://www.facebook.com/v22.0/dialog/oauth');
  u.searchParams.set('client_id', appId);
  u.searchParams.set('redirect_uri', redirectUri);
  u.searchParams.set('state', state);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', DISCOVERY_SCOPES.join(','));
  return u.toString();
}

/** Cuentas de Instagram profesionales vinculadas a las páginas de Facebook del token. */
export async function listInstagramBusinessAccounts(token, opts) {
  const d = await graph('me/accounts', { fields: 'name,instagram_business_account{id,username}', limit: 100, access_token: token }, opts);
  return (d.data || []).filter(p => p.instagram_business_account?.id).map(p => ({ pageId: p.id, pageName: p.name, igBusinessId: p.instagram_business_account.id, igUsername: p.instagram_business_account.username || '' }));
}

const FIELDS = 'username,name,biography,website,followers_count,follows_count,media_count,profile_picture_url,media.limit(12){timestamp,like_count,comments_count,media_product_type,media_type}';

/**
 * Datos públicos de una cuenta profesional, con el MISMO formato que readProfile (agency-prospect-hunter.mjs).
 * Devuelve { profile } o { profile: null, reason: 'no-profesional' | 'no-existe' }. Lanza si el token o la config fallan.
 */
export async function discoverProfile({ igBusinessId, token, username }, opts) {
  try {
    const d = await graph(igBusinessId, { fields: `business_discovery.username(${String(username).toLowerCase()}){${FIELDS}}`, access_token: token }, opts);
    const u = d.business_discovery;
    if (!u) return { profile: null, reason: 'no-existe' };
    return { profile: mapDiscovery(u) };
  } catch (err) {
    // 110 / 2207013: la cuenta no existe o no es profesional (Business Discovery solo ve cuentas profesionales)
    if (err.code === 110 || err.subcode === 2207013 || /cannot be found|not.*business|no se puede encontrar/i.test(err.message)) return { profile: null, reason: 'no-profesional' };
    throw err;
  }
}

/**
 * Fotos públicas recientes de una cuenta profesional, como data URL (para los reels de regalo).
 * Solo imágenes que la API oficial entrega; las que fallan o pesan demasiado se saltean.
 */
export async function discoverPhotos({ igBusinessId, token, username, max = 6 }, { fetchImpl = fetch } = {}) {
  const d = await graph(igBusinessId, { fields: `business_discovery.username(${String(username).toLowerCase()}){media.limit(20){media_type,media_url}}`, access_token: token }, { fetchImpl });
  const urls = (d.business_discovery?.media?.data || []).filter(m => m.media_type !== 'VIDEO' && /^https:\/\//.test(m.media_url || '')).map(m => m.media_url);
  const out = [];
  for (const url of urls) {
    if (out.length >= max) break;
    try {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(15_000) });
      const type = String(res.headers.get('content-type') || '').split(';')[0];
      if (!res.ok || !/^image\/(jpeg|png|webp)$/.test(type)) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 3_000_000) continue;
      out.push(`data:${type};base64,${buf.toString('base64')}`);
    } catch { /* esa foto no se pudo bajar: sigue con las demás */ }
  }
  return out;
}

export function mapDiscovery(u) {
  const items = (u.media?.data || []).map(m => ({
    ts: Math.floor(Date.parse(m.timestamp) / 1000) || 0,
    video: m.media_product_type === 'REELS' || m.media_type === 'VIDEO',
    inter: Number(m.like_count || 0) + Number(m.comments_count || 0)
  })).filter(m => m.ts).sort((a, b) => b.ts - a.ts);
  const followers = Number(u.followers_count || 0);
  const lastTs = items[0]?.ts || null;
  const gaps = items.slice(0, 9).map(m => m.ts).map((t, i, arr) => (i ? (arr[i - 1] - t) / 86400 : null)).filter(v => v !== null);
  const inter = items.map(m => m.inter);
  const avgInteractions = inter.length ? inter.reduce((a, b) => a + b, 0) / inter.length : null;
  const bio = String(u.biography || '').slice(0, 300);
  const externalUrl = u.website || '';
  return {
    username: u.username,
    fullName: u.name || '',
    bio,
    category: '',
    followers,
    following: Number(u.follows_count || 0),
    posts: Number(u.media_count || 0),
    isBusiness: true,
    isPrivate: false,
    externalUrl,
    webPresence: classifyWebPresence(externalUrl, bio),
    highlightCount: null,
    hasContact: false,
    city: '',
    profilePic: u.profile_picture_url || '',
    daysSinceLastPost: lastTs ? Math.floor((Date.now() / 1000 - lastTs) / 86400) : null,
    avgDaysBetweenPosts: gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : null,
    reelsShare: items.length ? items.filter(m => m.video).length / items.length : null,
    avgInteractions: avgInteractions === null ? null : Math.round(avgInteractions),
    engagementRate: avgInteractions !== null && followers > 0 ? Math.round((avgInteractions / followers) * 1000) / 10 : null,
    dataSource: 'api-meta'
  };
}

/** Configuración lista para usar (o null). */
export function discoveryConfig(db) {
  const c = db?.settings?.metaDiscovery;
  if (!c?.token || !c?.igBusinessId) return null;
  if (c.expiresAt && Date.parse(c.expiresAt) < Date.now()) return null;
  return c;
}
