// Conexión con Meta Ads (Marketing API): lista las cuentas publicitarias que la agencia administra,
// trae campañas e insights por mes y los vuelca en la sección Publicidad de cada cliente.
// El token es de la agencia (usuario del sistema del Business Manager con permiso ads_read sobre
// las cuentas de los clientes) y va en la variable de entorno META_ADS_ACCESS_TOKEN: nunca en el código.
// El login de Instagram que usan los clientes no sirve acá: esa API no da acceso a anuncios.

import { upsertCampaign, addCampaignResult, deleteCampaignResult, ensureAds } from './agency-ads.mjs';
import { localDay } from './agency-finance.mjs';

const GRAPH = 'https://graph.facebook.com';
const ACCOUNT_RE = /^(?:act_)?(\d{5,20})$/;

export function metaAdsToken(env = process.env) {
  return String(env?.META_ADS_ACCESS_TOKEN || env?.META_SYSTEM_USER_TOKEN || '').trim();
}
const apiVersion = (env = process.env) => (/^v\d+\.\d+$/.test(String(env?.META_API_VERSION || '')) ? env.META_API_VERSION : 'v22.0');

/** «act_123…» o «123…» → «act_123…»; cualquier otra cosa es un error. */
export function normalizeAccountId(v) {
  const m = String(v ?? '').trim().match(ACCOUNT_RE);
  if (!m) throw new Error('ID de cuenta publicitaria inválido (tiene que ser act_ seguido de números)');
  return `act_${m[1]}`;
}

/** GET a la Graph API siguiendo la paginación (hasta maxPages). El token nunca va en los errores. */
export async function graphGet(path, params = {}, { token, fetchImpl = globalThis.fetch, env = process.env, maxPages = 20 } = {}) {
  if (!token) throw new Error('Falta configurar META_ADS_ACCESS_TOKEN en el servidor');
  const url = new URL(`${GRAPH}/${apiVersion(env)}/${String(path).replace(/^\/+/, '')}`);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  url.searchParams.set('access_token', token);
  let next = url.toString();
  const data = [];
  let first = null;
  for (let page = 0; next && page < maxPages; page++) {
    let res;
    // Un error de red puede traer la URL (con el token) en el mensaje: nunca se reenvía tal cual
    try { res = await fetchImpl(next); }
    catch (err) { throw new Error(`No se pudo conectar con Meta (${String(err?.message || err).replace(/access_token=[^&\s]+/g, 'access_token=…').split(token.length >= 12 ? token : '\u0000').join('…').slice(0, 160)})`); }
    let body = {};
    try { body = await res.json(); } catch { body = {}; }
    if (!res.ok || body?.error) {
      const e = body?.error || {};
      const msg = e.code === 190 ? 'El token de Meta Ads venció o fue revocado: generá uno nuevo'
        : e.code === 200 || e.code === 10 ? 'El token no tiene permiso ads_read sobre esta cuenta'
        : e.code === 17 || e.code === 80004 ? 'Meta limitó las consultas por un rato: probá de nuevo en unos minutos'
        : (e.message || `Error ${res.status} de Meta`);
      const err = new Error(String(msg).replace(/access_token=[^&\s]+/g, 'access_token=…').split(token.length >= 12 ? token : '\u0000').join('…').slice(0, 300));
      err.status = res.status; err.code = e.code;
      throw err;
    }
    if (!Array.isArray(body?.data)) return body;
    first ||= body;
    data.push(...body.data);
    next = body.paging?.next || '';
  }
  return { ...first, data };
}

/** Cuentas publicitarias a las que llega el token de la agencia. */
export async function listAdAccounts(opts) {
  const r = await graphGet('me/adaccounts', { fields: 'id,name,currency,account_status,business{name}', limit: 100 }, opts);
  return (r.data || []).map(a => ({
    id: a.id, name: a.name || a.id, currency: String(a.currency || 'USD').toUpperCase(),
    active: a.account_status === 1, business: a.business?.name || ''
  }));
}
export async function getAdAccount(accountId, opts) {
  const a = await graphGet(normalizeAccountId(accountId), { fields: 'id,name,currency,account_status' }, opts);
  return { id: a.id, name: a.name || a.id, currency: String(a.currency || 'USD').toUpperCase(), active: a.account_status === 1 };
}

// ── Traducción Meta → Publicidad ─────────────────────────────────────────────
const OBJECTIVE_MAP = [
  [/LEAD/, 'leads'],
  [/SALES|CONVERSIONS|CATALOG/, 'ventas'],
  [/TRAFFIC|LINK_CLICKS/, 'trafico'],
  [/AWARENESS|REACH/, 'alcance'],
  [/POST_ENGAGEMENT|PAGE_LIKES|VIDEO_VIEWS/, 'seguidores'],
  [/ENGAGEMENT|MESSAGES/, 'mensajes']
];
export function mapObjective(metaObjective) {
  const o = String(metaObjective || '').toUpperCase();
  return OBJECTIVE_MAP.find(([re]) => re.test(o))?.[1] || 'mensajes';
}
export function mapStatus(c, now = Date.now()) {
  const s = String(c?.effective_status || c?.status || '').toUpperCase();
  if (c?.stop_time && Date.parse(c.stop_time) < now) return 'terminada';
  if (s === 'ACTIVE' || s === 'IN_PROCESS' || s === 'WITH_ISSUES') return 'activa';
  if (s.includes('PAUSED')) return 'pausada';
  return 'terminada';
}

// Qué acción de Meta cuenta como «resultado» según el objetivo (se toma la primera que exista)
const RESULT_ACTIONS = {
  mensajes: ['onsite_conversion.messaging_conversation_started_7d'],
  leads: ['lead', 'onsite_conversion.lead_grouped', 'offsite_conversion.fb_pixel_lead'],
  ventas: ['omni_purchase', 'purchase', 'offsite_conversion.fb_pixel_purchase'],
  seguidores: ['like', 'onsite_conversion.post_net_like']
};
const PURCHASE = RESULT_ACTIONS.ventas;
const n = (v) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? x : 0; };
const actionVal = (list, types) => {
  for (const t of types) { const a = (Array.isArray(list) ? list : []).find(x => x?.action_type === t); if (a) return n(a.value); }
  return 0;
};

/** Una fila de insights de Meta → período de Publicidad, en US$ (rate = unidades de la moneda por US$ 1). */
export function resultFromInsight(row, objective, rate = 1) {
  const clicks = n(row.inline_link_clicks) || actionVal(row.actions, ['link_click']);
  const reach = n(row.reach);
  let results;
  if (objective === 'trafico') results = clicks;
  else if (objective === 'alcance') results = Math.round(reach / 1000);
  else results = actionVal(row.actions, RESULT_ACTIONS[objective] || RESULT_ACTIONS.mensajes);
  return {
    spendUSD: n(row.spend) / rate, impressions: n(row.impressions), reach, clicks, results,
    sales: actionVal(row.actions, PURCHASE), revenueUSD: actionVal(row.action_values, PURCHASE) / rate
  };
}

/** Meses a sincronizar: [{ since, until }] del más viejo al actual (el actual hasta hoy). */
export function syncPeriods(months = 2, now = Date.now()) {
  const today = localDay(now);
  const [y, m] = today.split('-').map(Number);
  const out = [];
  for (let i = Math.min(Math.max(1, months | 0), 12) - 1; i >= 0; i--) {
    const start = new Date(Date.UTC(y, m - 1 - i, 1));
    const end = new Date(Date.UTC(y, m - i, 0));
    const since = start.toISOString().slice(0, 10);
    const until = i === 0 ? today : end.toISOString().slice(0, 10);
    out.push({ since, until });
  }
  return out;
}

/** Trae campañas e insights de una cuenta para los períodos pedidos. */
export async function fetchAccountData(accountId, periods, opts) {
  const act = normalizeAccountId(accountId);
  const campaigns = (await graphGet(`${act}/campaigns`, {
    fields: 'id,name,objective,status,effective_status,daily_budget,lifetime_budget,start_time,stop_time', limit: 200
  }, opts)).data || [];
  const insights = [];
  for (const p of periods) {
    const r = await graphGet(`${act}/insights`, {
      level: 'campaign', time_range: { since: p.since, until: p.until }, limit: 500,
      fields: 'campaign_id,campaign_name,spend,impressions,reach,clicks,inline_link_clicks,actions,action_values'
    }, opts);
    for (const row of r.data || []) insights.push({ ...row, since: p.since, until: p.until });
  }
  return { campaigns, insights };
}

/**
 * Vuelca lo traído de Meta en el cliente. Cada campaña de Meta queda ligada por metaCampaignId;
 * cada mes se reemplaza (no se duplica) en cada sincronización. Las campañas borradas a mano
 * en el panel no vuelven.
 */
export function applyMetaSync(client, { campaigns = [], insights = [], rate = 1 }, { now = Date.now() } = {}) {
  const ads = ensureAds(client);
  const ignored = new Set(ads.ignoredMetaIds || []);
  const byMeta = new Map();
  let created = 0, updated = 0, periods = 0;
  const startDay = (t) => (t ? localDay(Date.parse(t)) : '');
  for (const mc of campaigns) {
    if (!mc?.id || ignored.has(String(mc.id))) continue;
    const id = String(mc.id);
    let c = ads.campaigns.find(x => x.metaCampaignId === id)
      || ads.campaigns.find(x => !x.metaCampaignId && String(x.name || '').toLowerCase() === String(mc.name || '').toLowerCase());
    const daily = n(mc.daily_budget) / 100 / rate;
    const startDate = startDay(mc.start_time), endDate = startDay(mc.stop_time);
    const dates = startDate ? { startDate, endDate: endDate && endDate >= startDate ? endDate : '' } : {};
    const base = { status: mapStatus(mc, now), platform: 'meta', ...dates, ...(daily ? { dailyBudgetUSD: Math.round(daily * 100) / 100 } : {}) };
    if (c) {
      // Recién ligada (era manual): toma el objetivo de Meta para contar bien los resultados; el nombre siempre sigue a Meta
      upsertCampaign(client, { id: c.id, ...base, ...(mc.name ? { name: mc.name } : {}), ...(c.metaCampaignId ? {} : { objective: mapObjective(mc.objective) }) }, { now });
      updated++;
    } else {
      c = upsertCampaign(client, { name: mc.name || `Campaña ${id}`, objective: mapObjective(mc.objective), ...base }, { now });
      created++;
    }
    c.metaCampaignId = id;
    byMeta.set(id, c);
  }
  for (const row of insights) {
    const c = byMeta.get(String(row.campaign_id));
    if (!c) continue;
    const r = resultFromInsight(row, c.objective, rate);
    if (!r.spendUSD && !r.impressions && !r.clicks && !r.results) {
      // Período que quedó en cero en Meta: se borra el que había traído antes (lo manual queda)
      for (const old of (c.results || []).filter(x => x.source === 'meta' && x.from === row.since && !x.manualSales && !x.manualRevenueUSD)) deleteCampaignResult(client, c.id, old.id);
      continue;
    }
    // Reemplaza el mes anterior de Meta y lo cargado a mano/CSV dentro de ese mes (si no, se contaría doble)
    const stale = (c.results || []).filter(x => (x.source === 'meta' && x.from === row.since) || (x.source !== 'meta' && x.from >= row.since && x.to <= row.until));
    // Las ventas cerradas por chat las carga el negocio (Meta no las ve): se conservan y se suman
    const carry = c.objective === 'ventas' ? { sales: 0, revenueUSD: 0 } : stale.reduce((t, x) => ({
      sales: t.sales + n(x.source === 'meta' ? x.manualSales : x.sales),
      revenueUSD: t.revenueUSD + n(x.source === 'meta' ? x.manualRevenueUSD : x.revenueUSD)
    }), { sales: 0, revenueUSD: 0 });
    for (const old of stale) deleteCampaignResult(client, c.id, old.id);
    const e = addCampaignResult(client, c.id, { ...r, sales: r.sales + carry.sales, revenueUSD: r.revenueUSD + carry.revenueUSD, from: row.since, to: row.until }, { now });
    e.source = 'meta';
    if (carry.sales || carry.revenueUSD) { e.manualSales = carry.sales; e.manualRevenueUSD = Math.round(carry.revenueUSD * 100) / 100; }
    periods++;
  }
  return { created, updated, periods };
}

/** Sincroniza un cliente ligado a una cuenta (ads.meta). Guarda el resultado o el error en ads.meta. */
export async function syncClientMetaAds(client, { months = 2, now = Date.now(), ...opts } = {}) {
  const ads = ensureAds(client);
  const link = ads.meta || {};
  if (!link.accountId) throw new Error('Este cliente no tiene una cuenta de Meta Ads ligada');
  const rate = link.currency === 'USD' ? 1 : n(link.usdRate);
  if (!rate) throw new Error(`La cuenta está en ${link.currency || 'otra moneda'}: cargá cuántos ${link.currency || ''} vale US$ 1 para convertir`);
  try {
    const data = await fetchAccountData(link.accountId, syncPeriods(months, now), opts);
    const out = applyMetaSync(client, { ...data, rate }, { now });
    ads.meta = { ...link, lastSyncAt: new Date(now).toISOString(), lastError: '', lastResult: out, updatedAt: new Date(now).toISOString() };
    return out;
  } catch (err) {
    ads.meta = { ...link, lastError: String(err.message || err).slice(0, 300), lastErrorAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString() };
    throw err;
  }
}

// ── Conexión automática ──────────────────────────────────────────────────────
const handle = (s) => String(s || '').toLowerCase().replace(/^@/, '').trim();
const plainName = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

/** Cuentas de Instagram que puede usar una cuenta publicitaria (para saber de qué cliente es). */
export async function adAccountInstagrams(accountId, opts) {
  try {
    const r = await graphGet(`${normalizeAccountId(accountId)}/instagram_accounts`, { fields: 'id,username', limit: 50 }, { ...opts, maxPages: 2 });
    return (r.data || []).map(x => ({ id: String(x.id || ''), username: handle(x.username) }));
  } catch { return []; }
}

/** Cotización ya cargada para esa moneda en otro cliente (para no pedirla de nuevo). */
export function knownRate(clients, currency) {
  if (currency === 'USD') return 1;
  const c = (clients || []).find(x => x?.ads?.meta?.currency === currency && Number(x.ads.meta.usdRate) > 0);
  return c ? Number(c.ads.meta.usdRate) : 0;
}

export function linkClientAccount(client, acc, { usdRate = 0, by = 'manual', now = Date.now() } = {}) {
  const ads = ensureAds(client);
  const iso = new Date(now).toISOString();
  const same = ads.meta?.accountId === acc.id;
  ads.meta = { ...(same ? ads.meta : {}), accountId: acc.id, accountName: acc.name, currency: acc.currency, usdRate: acc.currency === 'USD' ? 1 : usdRate, linkedBy: by, linkedAt: same ? ads.meta.linkedAt : iso, updatedAt: iso };
  return ads.meta;
}

/**
 * Liga sola cada cuenta publicitaria con su cliente: por la cuenta de Instagram que usa la cuenta
 * publicitaria (mismo @ o mismo id que el Instagram conectado del cliente) o, si no, por nombre igual.
 * No toca clientes ya ligados ni los que se desconectaron a mano.
 */
export async function autoLinkMetaAccounts(clients, opts, { now = Date.now() } = {}) {
  const pending = (clients || []).filter(c => !c?.ads?.meta?.accountId && !c?.ads?.meta?.manualUnlink);
  if (!pending.length) return [];
  const taken = new Set(clients.map(c => c?.ads?.meta?.accountId).filter(Boolean));
  const accounts = (await listAdAccounts(opts)).filter(a => !taken.has(a.id)).slice(0, 60);
  const out = [];
  for (const acc of accounts) {
    const free = pending.filter(c => !c.ads?.meta?.accountId);
    if (!free.length) break;
    const igs = await adAccountInstagrams(acc.id, opts);
    let by = 'instagram';
    // Solo se liga si hay un único cliente con ese Instagram (si dos lo comparten, se elige a mano)
    const byIg = free.filter(c => {
      const h = handle(c.metaInstagram?.username || c.igHandle), id = String(c.metaInstagram?.igUserId || '');
      return igs.some(ig => (h && ig.username === h) || (id && ig.id === id));
    });
    let match = byIg.length === 1 ? byIg[0] : null;
    if (byIg.length > 1) continue;
    if (!match) {
      const n = plainName(acc.name);
      const byName = n.length >= 5 ? free.filter(c => plainName(c.businessName) === n) : [];
      if (byName.length === 1) { match = byName[0]; by = 'nombre'; }
    }
    if (!match) continue;
    linkClientAccount(match, acc, { usdRate: knownRate(clients, acc.currency), by, now });
    out.push({ clientId: match.id, businessName: match.businessName || '', accountId: acc.id, accountName: acc.name, by });
  }
  return out;
}
