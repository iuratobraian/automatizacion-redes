// Manejo de anuncios en Meta (Marketing API) desde la sección Publicidad: ver campañas y anuncios en vivo
// con gasto, alcance y clics; promocionar un post de Instagram (boost) y pausar/reanudar.
// Reglas de plata: todo lo que se crea queda PAUSADO; activar o reanudar exige confirm:true (el panel
// muestra antes el monto y la duración). El token es el de la agencia (META_ADS_ACCESS_TOKEN) y para
// escribir necesita el permiso ads_management; nunca aparece en errores ni en URLs.

import { graphGet, normalizeAccountId } from './meta-ads.mjs';
import { ensureAds } from './agency-ads.mjs';

const GRAPH = 'https://graph.facebook.com';
const apiVersion = (env = process.env) => (/^v\d+\.\d+$/.test(String(env?.META_API_VERSION || '')) ? env.META_API_VERSION : 'v22.0');
const INSIGHT_FIELDS = 'spend,reach,impressions,clicks,inline_link_clicks';
// Monedas que Meta maneja sin centavos (el presupuesto va en unidades enteras)
const NO_CENTS = new Set(['CLP', 'COP', 'CRC', 'HUF', 'ISK', 'IDR', 'JPY', 'KRW', 'PYG', 'TWD', 'VND']);
export const BOOST_GOALS = {
  alcance: { label: 'Alcance (que lo vea más gente)', objective: 'OUTCOME_AWARENESS', optimization: 'REACH' },
  interaccion: { label: 'Interacción (me gusta, comentarios, guardados)', objective: 'OUTCOME_ENGAGEMENT', optimization: 'POST_ENGAGEMENT', destination: 'ON_POST' }
};
const MAX_DAYS = 30;

const clean = (s, token) => String(s ?? '').replace(/access_token=[^&\s]+/g, 'access_token=…').split(token && token.length >= 12 ? token : '\u0000').join('…');

/** Traduce un error de la Graph API (escritura) a un mensaje claro, sin el token. */
export function writeError(e = {}, status = 0, token = '') {
  const code = Number(e.code);
  const msg = code === 190 ? 'El token de Meta Ads venció o fue revocado: generá uno nuevo'
    : code === 200 || code === 10 || code === 3 || code === 294 ? 'El token no tiene permiso ads_management sobre esta cuenta: regeneralo con ads_management'
    : code === 17 || code === 80004 || code === 613 ? 'Meta limitó las consultas por un rato: probá de nuevo en unos minutos'
    : [e.error_user_title, e.error_user_msg].filter(Boolean).join(': ') || e.message || `Error ${status} de Meta`;
  const err = new Error(clean(msg, token).slice(0, 300));
  err.status = status; err.code = code || undefined;
  return err;
}

/** POST a la Graph API (el token va en el cuerpo, no en la URL). */
export async function graphPost(path, params = {}, { token, fetchImpl = globalThis.fetch, env = process.env } = {}) {
  if (!token) throw new Error('Falta configurar META_ADS_ACCESS_TOKEN en el servidor');
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') body.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  body.set('access_token', token);
  let res;
  try { res = await fetchImpl(`${GRAPH}/${apiVersion(env)}/${String(path).replace(/^\/+/, '')}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString() }); }
  catch (err) { throw new Error(`No se pudo conectar con Meta (${clean(err?.message || err, token).slice(0, 160)})`); }
  let out = {};
  try { out = await res.json(); } catch { out = {}; }
  if (!res.ok || out?.error) throw writeError(out?.error || {}, res.status, token);
  return out;
}

/** Permisos del token de la agencia: { ok, granted: [...], missing: [...] }. */
export async function tokenPermissions(opts) {
  const r = await graphGet('me/permissions', { limit: 100 }, opts);
  const granted = (r.data || []).filter(p => p.status === 'granted').map(p => p.permission);
  const missing = ['ads_read', 'ads_management'].filter(p => !granted.includes(p));
  return { ok: !missing.length, granted, missing };
}

/** Moneda → unidades mínimas (centavos) que usa Meta para presupuestos. */
export const toMinor = (amount, currency) => Math.round(Number(amount) * (NO_CENTS.has(String(currency).toUpperCase()) ? 1 : 100));
export const fromMinor = (minor, currency) => { const n = Number(minor); return Number.isFinite(n) && n > 0 ? n / (NO_CENTS.has(String(currency).toUpperCase()) ? 1 : 100) : 0; };

const num = (v) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? x : 0; };
function insightOf(node) {
  const r = node?.insights?.data?.[0] || {};
  return { spend: num(r.spend), reach: num(r.reach), impressions: num(r.impressions), clicks: num(r.inline_link_clicks) || num(r.clicks) };
}

/** Campañas y anuncios de una cuenta con estado y métricas de los últimos N días (en la moneda de la cuenta). */
export async function fetchLiveAccount(accountId, { preset = 'last_30d', ...opts } = {}) {
  const act = normalizeAccountId(accountId);
  const datePreset = ['today', 'last_7d', 'last_30d', 'last_90d', 'maximum'].includes(preset) ? preset : 'last_30d';
  const ins = `insights.date_preset(${datePreset}){${INSIGHT_FIELDS}}`;
  const [acc, camps, ads] = await Promise.all([
    graphGet(act, { fields: 'id,name,currency,account_status,disable_reason' }, opts),
    graphGet(`${act}/campaigns`, { fields: `id,name,objective,status,effective_status,daily_budget,lifetime_budget,start_time,stop_time,${ins}`, limit: 100 }, { ...opts, maxPages: 3 }),
    graphGet(`${act}/ads`, { fields: `id,name,campaign_id,adset_id,status,effective_status,creative{thumbnail_url,instagram_permalink_url},${ins}`, limit: 200 }, { ...opts, maxPages: 3 })
  ]);
  const currency = String(acc.currency || 'USD').toUpperCase();
  const byCamp = new Map();
  for (const a of ads.data || []) {
    const list = byCamp.get(String(a.campaign_id)) || [];
    list.push({ id: a.id, name: a.name || a.id, status: a.status, effectiveStatus: a.effective_status, adsetId: a.adset_id, thumbnail: a.creative?.thumbnail_url || '', permalink: a.creative?.instagram_permalink_url || '', insights: insightOf(a) });
    byCamp.set(String(a.campaign_id), list);
  }
  const campaigns = (camps.data || []).map(c => ({
    id: c.id, name: c.name || c.id, objective: c.objective || '', status: c.status, effectiveStatus: c.effective_status,
    dailyBudget: fromMinor(c.daily_budget, currency), lifetimeBudget: fromMinor(c.lifetime_budget, currency),
    startTime: c.start_time || '', stopTime: c.stop_time || '', insights: insightOf(c), ads: byCamp.get(String(c.id)) || []
  }));
  return {
    account: { id: acc.id, name: acc.name || acc.id, currency, active: acc.account_status === 1, status: acc.account_status },
    preset: datePreset, campaigns
  };
}

/** Comprueba que un objeto (campaña, conjunto o anuncio) pertenece a la cuenta ligada al cliente. */
export async function assertOwned(objectId, accountId, opts) {
  if (!/^\d{5,25}$/.test(String(objectId || ''))) throw new Error('ID de campaña o anuncio inválido');
  const o = await graphGet(String(objectId), { fields: 'account_id,status,effective_status' }, opts);
  if (`act_${String(o.account_id || '').replace(/^act_/, '')}` !== normalizeAccountId(accountId)) throw new Error('Esa campaña no es de la cuenta publicitaria de este cliente');
  return o;
}

/** Valida y arma el plan de un boost. Lanza con un mensaje claro si algo no cierra. */
export function boostPlan(input = {}, { currency = 'USD', now = Date.now() } = {}) {
  const mediaId = String(input.mediaId || '').trim();
  if (!/^\d{5,25}$/.test(mediaId)) throw new Error('Elegí el post de Instagram a promocionar');
  const goal = BOOST_GOALS[input.goal] ? input.goal : 'alcance';
  const daily = Number(String(input.dailyBudget ?? '').replace(',', '.'));
  if (!Number.isFinite(daily) || daily <= 0) throw new Error('Poné un presupuesto diario mayor a cero');
  const days = Math.round(Number(input.days));
  if (!Number.isFinite(days) || days < 1 || days > MAX_DAYS) throw new Error(`La duración tiene que ser de 1 a ${MAX_DAYS} días`);
  const dailyMinor = toMinor(daily, currency);
  if (dailyMinor < 1 || dailyMinor > 1e10) throw new Error('Presupuesto diario fuera de rango');
  // Lo que se confirma es lo que cobra Meta (centavos redondeados) y el total es un tope real (lifetime_budget)
  const dailyReal = fromMinor(dailyMinor, currency);
  const ageMin = Math.min(65, Math.max(18, Math.round(Number(input.ageMin) || 18)));
  const ageMax = Math.min(65, Math.max(ageMin, Math.round(Number(input.ageMax) || 65)));
  const gender = ['1', '2'].includes(String(input.gender)) ? Number(input.gender) : 0;
  const countries = String(input.countries || 'AR').toUpperCase().split(/[\s,;]+/).filter(c => /^[A-Z]{2}$/.test(c)).slice(0, 10);
  if (!countries.length) throw new Error('Poné al menos un país (código de 2 letras, ej: AR)');
  const start = new Date(now + 5 * 60e3);
  const end = new Date(start.getTime() + days * 864e5);
  const targeting = {
    geo_locations: { countries }, age_min: ageMin, age_max: ageMax, ...(gender ? { genders: [gender] } : {}),
    publisher_platforms: ['instagram'], instagram_positions: ['stream', 'story', 'explore', 'reels'],
    targeting_automation: { advantage_audience: 0 }
  };
  const name = String(input.name || '').trim().slice(0, 80) || `Boost post ${mediaId.slice(-6)}`;
  return { mediaId, goal, currency, daily: dailyReal, dailyMinor, days, totalMinor: dailyMinor * days, total: fromMinor(dailyMinor * days, currency), startTime: start.toISOString(), endTime: end.toISOString(), targeting, name, audience: { countries, ageMin, ageMax, gender } };
}

/** Cuenta de Instagram y página que usa la cuenta publicitaria para el cliente. */
export async function boostIdentity(accountId, client, opts) {
  const act = normalizeAccountId(accountId);
  const [igs, pages] = await Promise.all([
    graphGet(`${act}/instagram_accounts`, { fields: 'id,username', limit: 50 }, { ...opts, maxPages: 2 }).then(r => r.data || []).catch(() => []),
    graphGet(`${act}/promote_pages`, { fields: 'id,name', limit: 50 }, { ...opts, maxPages: 2 }).then(r => r.data || []).catch(() => [])
  ]);
  const h = String(client?.metaInstagram?.username || client?.igHandle || '').toLowerCase().replace(/^@/, '');
  const igId = String(client?.metaInstagram?.igUserId || '');
  // Solo se usa «la única cuenta de IG» si el cliente no tiene Instagram propio cargado (si no, podría ser de otro)
  const ig = igs.find(x => (igId && String(x.id) === igId) || (h && String(x.username || '').toLowerCase() === h)) || (!igId && !h && igs.length === 1 ? igs[0] : null);
  return { instagram: ig ? { id: String(ig.id), username: ig.username || '' } : null, page: pages[0] ? { id: String(pages[0].id), name: pages[0].name || '' } : null, instagramOptions: igs.length, pageOptions: pages.length };
}

/**
 * Crea campaña → conjunto → creativo → anuncio, TODO en PAUSED. Si un paso falla, borra la campaña
 * creada para no dejar restos. Devuelve los IDs.
 */
export async function createBoost(accountId, plan, identity, opts) {
  const act = normalizeAccountId(accountId);
  if (!identity?.instagram?.id) throw new Error('La cuenta publicitaria no tiene la cuenta de Instagram del cliente conectada (Business Manager → Cuentas de Instagram → asignala a la cuenta publicitaria)');
  const g = BOOST_GOALS[plan.goal] || BOOST_GOALS.alcance;
  const camp = await graphPost(`${act}/campaigns`, {
    name: plan.name, objective: g.objective, status: 'PAUSED', special_ad_categories: [],
    lifetime_budget: plan.totalMinor, bid_strategy: 'LOWEST_COST_WITHOUT_CAP'
  }, opts);
  try {
    const adset = await graphPost(`${act}/adsets`, {
      name: `${plan.name} · público`, campaign_id: camp.id, status: 'PAUSED', billing_event: 'IMPRESSIONS',
      optimization_goal: g.optimization, ...(g.destination ? { destination_type: g.destination } : {}),
      start_time: plan.startTime, end_time: plan.endTime, targeting: plan.targeting
    }, opts);
    const creative = await graphPost(`${act}/adcreatives`, {
      name: `${plan.name} · post`, instagram_user_id: identity.instagram.id, source_instagram_media_id: plan.mediaId,
      ...(identity.page?.id ? { object_id: identity.page.id } : {})
    }, opts);
    const ad = await graphPost(`${act}/ads`, { name: plan.name, adset_id: adset.id, creative: { creative_id: creative.id }, status: 'PAUSED' }, opts);
    return { campaignId: String(camp.id), adsetId: String(adset.id), creativeId: String(creative.id), adId: String(ad.id) };
  } catch (err) {
    try { await graphPost(String(camp.id), { status: 'DELETED' }, opts); } catch { /* queda pausada: no gasta */ }
    throw err;
  }
}

/** Guarda el boost en el cliente para poder activarlo después con su duración. */
export function recordBoost(client, ids, plan, { now = Date.now() } = {}) {
  const ads = ensureAds(client);
  if (!Array.isArray(ads.boosts)) ads.boosts = [];
  const iso = new Date(now).toISOString();
  const b = { ...ids, mediaId: plan.mediaId, name: plan.name, goal: plan.goal, currency: plan.currency, daily: plan.daily, days: plan.days, audience: plan.audience, status: 'PAUSED', createdAt: iso, updatedAt: iso };
  ads.boosts = [b, ...ads.boosts.filter(x => x.campaignId !== b.campaignId)].slice(0, 200);
  return b;
}

/**
 * Pausa o reanuda. Para un boost creado desde el panel, reanudar activa los tres niveles y corre el fin
 * a hoy + duración (lo que se confirmó). Reanudar exige confirm:true.
 */
export function boostTotal(b) { return fromMinor(toMinor(b.daily, b.currency) * b.days, b.currency); }

export async function setStatus(client, { id, status, confirm = false, confirmTotal = null }, { now = Date.now(), ...opts } = {}) {
  const ads = ensureAds(client);
  const accountId = ads.meta?.accountId;
  if (!accountId) throw new Error('Este cliente no tiene una cuenta de Meta Ads ligada');
  const want = String(status || '').toUpperCase();
  if (!['ACTIVE', 'PAUSED'].includes(want)) throw new Error('Estado inválido (ACTIVE o PAUSED)');
  if (want === 'ACTIVE' && confirm !== true) throw new Error('Reanudar gasta plata: confirmá el monto y la duración');
  const boost = (ads.boosts || []).find(b => b.campaignId === String(id));
  if (boost && want === 'ACTIVE' && Math.abs(Number(confirmTotal) - boostTotal(boost)) > 0.005) throw new Error(`Confirmá el gasto: hasta ${boostTotal(boost)} ${boost.currency} en ${boost.days} días`);
  await assertOwned(id, accountId, opts);
  const iso = new Date(now).toISOString();
  if (boost && want === 'ACTIVE') {
    // Los IDs guardados también tienen que ser de esta cuenta antes de activar nada
    await assertOwned(boost.adsetId, accountId, opts);
    await assertOwned(boost.adId, accountId, opts);
    await graphPost(boost.adsetId, { end_time: new Date(now + boost.days * 864e5).toISOString() }, opts);
    for (const oid of [boost.adId, boost.adsetId, boost.campaignId]) await graphPost(oid, { status: 'ACTIVE' }, opts);
  } else {
    await graphPost(String(id), { status: want }, opts);
  }
  if (boost) Object.assign(boost, { status: want, updatedAt: iso, ...(want === 'ACTIVE' ? { activatedAt: iso } : {}) });
  const local = ads.campaigns.find(c => c.metaCampaignId === String(id));
  if (local) { local.status = want === 'ACTIVE' ? 'activa' : 'pausada'; local.updatedAt = iso; }
  return { id: String(id), status: want };
}

/** Posts publicados del cliente que se pueden promocionar (los que tienen ID de Instagram). */
export function boostablePosts(client, limit = 30) {
  return (client?.posts || [])
    .filter(p => p?.status === 'published' && /^\d{5,25}$/.test(String(p.igMediaId || '')))
    .sort((a, b) => String(b.publishedAt || b.updatedAt || '').localeCompare(String(a.publishedAt || a.updatedAt || '')))
    .slice(0, limit)
    .map(p => ({ mediaId: String(p.igMediaId), caption: String(p.caption || p.title || '').slice(0, 120), publishedAt: p.publishedAt || p.updatedAt || '', permalink: p.igPostUrl || '', thumbnail: p.thumbnailUrl || p.coverUrl || (Array.isArray(p.mediaUrls) ? p.mediaUrls[0] : p.mediaUrl) || '', type: p.type || p.format || '' }));
}
