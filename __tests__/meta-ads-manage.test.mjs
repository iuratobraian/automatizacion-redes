// Meta Ads en vivo: boost siempre en pausa, confirmación para gastar, pausar/reanudar y rutas (fetch simulado).
import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {
  boostPlan, createBoost, setStatus, recordBoost, fetchLiveAccount, graphPost, toMinor, fromMinor, boostablePosts, tokenPermissions
} from '../karen-agency-vercel/api/_shared/meta-ads-manage.mjs';
import { mountAdsRoutes } from '../karen-agency-vercel/api/_shared/agency-ads-routes.mjs';
import { mergeAds } from '../karen-agency-vercel/api/_shared/agency-ads.mjs';

const TOKEN = 'EAAtokenSecreto1234567890';
const NOW = Date.UTC(2026, 11, 29, 15);

/** Fetch falso: responde según método + ruta y guarda cada llamada (con el cuerpo decodificado). */
function fakeMeta(routes) {
  const calls = [];
  const impl = async (url, init = {}) => {
    const u = new URL(url);
    const path = u.pathname.replace(/^\/v\d+\.\d+\//, '');
    const method = init.method || 'GET';
    const body = init.body ? Object.fromEntries(new URLSearchParams(init.body)) : Object.fromEntries(u.searchParams);
    calls.push({ method, path, body });
    const h = routes[`${method} ${path}`];
    const out = typeof h === 'function' ? h(body, calls) : h;
    if (out === undefined) return { ok: false, status: 404, json: async () => ({ error: { message: `sin ruta ${method} ${path}`, code: 100 } }) };
    return { ok: !out.error, status: out.error ? 400 : 200, json: async () => out };
  };
  return { impl, calls };
}
const opts = (impl) => ({ token: TOKEN, fetchImpl: impl, env: {} });
const plan = () => boostPlan({ mediaId: '17900000000001', goal: 'interaccion', dailyBudget: '1500,5', days: 3, ageMin: 25, ageMax: 45, gender: '2', countries: 'ar, uy' }, { currency: 'ARS', now: NOW });

test('boostPlan: valida y arma presupuesto en centavos, fechas y público', () => {
  const p = plan();
  assert.equal(p.dailyMinor, 150050);
  assert.equal(p.total, 4501.5);
  assert.deepEqual(p.targeting.geo_locations.countries, ['AR', 'UY']);
  assert.deepEqual(p.targeting.genders, [2]);
  assert.equal(p.targeting.age_min, 25);
  assert.equal(Date.parse(p.endTime) - Date.parse(p.startTime), 3 * 864e5);
  assert.throws(() => boostPlan({ mediaId: '', dailyBudget: 10, days: 3 }), /post/);
  assert.throws(() => boostPlan({ mediaId: '17900000000001', dailyBudget: 0, days: 3 }), /presupuesto/);
  assert.throws(() => boostPlan({ mediaId: '17900000000001', dailyBudget: 10, days: 31 }), /1 a 30/);
  assert.equal(toMinor(1000, 'CLP'), 1000);
  assert.equal(fromMinor('150050', 'ARS'), 1500.5);
});

test('createBoost: crea campaña, conjunto, creativo y anuncio, todo en PAUSED', async () => {
  const { impl, calls } = fakeMeta({
    'POST act_123456/campaigns': { id: '900001' }, 'POST act_123456/adsets': { id: '900002' },
    'POST act_123456/adcreatives': { id: '900003' }, 'POST act_123456/ads': { id: '900004' }
  });
  const ids = await createBoost('123456', plan(), { instagram: { id: '178400' }, page: { id: '555' } }, opts(impl));
  assert.deepEqual(ids, { campaignId: '900001', adsetId: '900002', creativeId: '900003', adId: '900004' });
  const posts = calls.filter(c => c.method === 'POST');
  assert.equal(posts.length, 4);
  for (const c of posts.filter(c => !c.path.endsWith('adcreatives'))) assert.equal(c.body.status, 'PAUSED');
  assert.equal(posts[0].body.lifetime_budget, '450150');
  assert.equal(posts[0].body.daily_budget, undefined);
  assert.equal(posts[1].body.destination_type, 'ON_POST');
  assert.equal(posts[2].body.source_instagram_media_id, '17900000000001');
  assert.equal(posts[2].body.object_id, '555');
  assert.ok(!calls.some(c => JSON.stringify(c.body).includes('"ACTIVE"')));
});

test('createBoost: si falla un paso borra la campaña creada y el error no trae el token', async () => {
  const { impl, calls } = fakeMeta({
    'POST act_123456/campaigns': { id: '900001' },
    'POST act_123456/adsets': { error: { message: `bad access_token=${TOKEN}`, code: 100 } },
    'POST 900001': { success: true }
  });
  await assert.rejects(createBoost('123456', plan(), { instagram: { id: '178400' } }, opts(impl)), (err) => !err.message.includes(TOKEN));
  assert.deepEqual(calls.at(-1), { method: 'POST', path: '900001', body: { status: 'DELETED', access_token: TOKEN } });
  await assert.rejects(createBoost('123456', plan(), { instagram: null }, opts(impl)), /Instagram/);
});

test('graphPost: permiso faltante → mensaje de ads_management; token va en el cuerpo, no en la URL', async () => {
  let seenUrl = '';
  const impl = async (url) => { seenUrl = url; return { ok: false, status: 403, json: async () => ({ error: { code: 200, message: 'no' } }) }; };
  await assert.rejects(graphPost('act_1/campaigns', {}, opts(impl)), /ads_management/);
  assert.ok(!seenUrl.includes(TOKEN));
});

function clientWith(extra = {}) {
  return { id: 'c1', businessName: 'Café', ads: { campaigns: [], settings: {}, meta: { accountId: 'act_123456', currency: 'ARS', usdRate: 1000 }, ...extra } };
}

test('setStatus: reanudar sin confirm falla; pausar no pide confirmación; otra cuenta se rechaza', async () => {
  const { impl, calls } = fakeMeta({ 'GET 900001': { account_id: '123456', status: 'ACTIVE' }, 'POST 900001': { success: true }, 'GET 777777': { account_id: '999999' } });
  const c = clientWith();
  await assert.rejects(setStatus(c, { id: '900001', status: 'ACTIVE' }, opts(impl)), /confirm/);
  assert.equal(calls.length, 0);
  assert.deepEqual(await setStatus(c, { id: '900001', status: 'PAUSED' }, opts(impl)), { id: '900001', status: 'PAUSED' });
  assert.equal(calls.at(-1).body.status, 'PAUSED');
  await assert.rejects(setStatus(c, { id: '777777', status: 'PAUSED' }, opts(impl)), /no es de la cuenta/);
});

test('setStatus: si el anuncio guardado es de otra cuenta no activa nada', async () => {
  const { impl, calls } = fakeMeta({ 'GET 900001': { account_id: '123456' }, 'GET 900002': { account_id: '123456' }, 'GET 900004': { account_id: '999999' } });
  const c = clientWith();
  recordBoost(c, { campaignId: '900001', adsetId: '900002', creativeId: '900003', adId: '900004' }, plan(), { now: NOW });
  await assert.rejects(setStatus(c, { id: '900001', status: 'ACTIVE', confirm: true, confirmTotal: 4501.5 }, opts(impl)), /no es de la cuenta/);
  assert.equal(calls.filter(x => x.method === 'POST').length, 0);
});

test('setStatus: activar un boost del panel activa los 3 niveles y corre el fin a hoy + duración', async () => {
  const { impl, calls } = fakeMeta({
    'GET 900001': { account_id: '123456' }, 'GET 900002': { account_id: '123456' }, 'GET 900004': { account_id: '123456' },
    'POST 900002': { success: true }, 'POST 900004': { success: true }, 'POST 900001': { success: true }
  });
  const c = clientWith();
  recordBoost(c, { campaignId: '900001', adsetId: '900002', creativeId: '900003', adId: '900004' }, plan(), { now: NOW });
  await assert.rejects(setStatus(c, { id: '900001', status: 'ACTIVE', confirm: true, confirmTotal: 100 }, { now: NOW, ...opts(impl) }), /hasta 4501.5 ARS en 3 días/);
  assert.equal(calls.length, 0);
  await setStatus(c, { id: '900001', status: 'ACTIVE', confirm: true, confirmTotal: 4501.5 }, { now: NOW, ...opts(impl) });
  const posts = calls.filter(x => x.method === 'POST');
  assert.deepEqual(posts.map(p => p.path), ['900002', '900004', '900002', '900001']);
  assert.equal(posts[0].body.end_time, new Date(NOW + 3 * 864e5).toISOString());
  assert.ok(posts.slice(1).every(p => p.body.status === 'ACTIVE'));
  assert.equal(c.ads.boosts[0].status, 'ACTIVE');
  assert.ok(c.ads.boosts[0].activatedAt);
});

test('fetchLiveAccount: campañas con anuncios, presupuesto en moneda y métricas', async () => {
  const ins = (spend) => ({ data: [{ spend, reach: '1000', impressions: '2000', inline_link_clicks: '30' }] });
  const { impl } = fakeMeta({
    'GET act_123456': { id: 'act_123456', name: 'Café Ads', currency: 'ARS', account_status: 1 },
    'GET act_123456/campaigns': { data: [{ id: '900001', name: 'Boost', objective: 'OUTCOME_ENGAGEMENT', status: 'PAUSED', effective_status: 'PAUSED', daily_budget: '150000', insights: ins('500') }] },
    'GET act_123456/ads': { data: [{ id: '900004', name: 'Anuncio', campaign_id: '900001', status: 'PAUSED', effective_status: 'CAMPAIGN_PAUSED', insights: ins('500') }] }
  });
  const live = await fetchLiveAccount('act_123456', { preset: 'raro', ...opts(impl) });
  assert.equal(live.preset, 'last_30d');
  assert.equal(live.campaigns[0].dailyBudget, 1500);
  assert.equal(live.campaigns[0].insights.clicks, 30);
  assert.equal(live.campaigns[0].ads[0].effectiveStatus, 'CAMPAIGN_PAUSED');
});

test('tokenPermissions y boostablePosts', async () => {
  const { impl } = fakeMeta({ 'GET me/permissions': { data: [{ permission: 'ads_read', status: 'granted' }, { permission: 'ads_management', status: 'declined' }] } });
  assert.deepEqual((await tokenPermissions(opts(impl))).missing, ['ads_management']);
  const posts = boostablePosts({ posts: [{ status: 'published', igMediaId: '17900000000001', caption: 'hola', publishedAt: '2026-12-01' }, { status: 'draft', igMediaId: '1790000000' }, { status: 'published' }] });
  assert.deepEqual(posts.map(p => p.mediaId), ['17900000000001']);
});

test('mergeAds conserva los boosts de nube y PC', () => {
  const m = mergeAds({ campaigns: [], boosts: [{ campaignId: '1', updatedAt: '2026-12-02', status: 'ACTIVE' }] }, { campaigns: [], boosts: [{ campaignId: '1', updatedAt: '2026-12-01', status: 'PAUSED' }, { campaignId: '2', updatedAt: '2026-12-01' }] });
  assert.deepEqual(m.boosts.map(b => [b.campaignId, b.status]).sort(), [['1', 'ACTIVE'], ['2', undefined]]);
});

// ── Rutas ────────────────────────────────────────────────────────────────
async function withServer(db, fetchImpl, token, fn) {
  const app = express();
  app.use(express.json());
  mountAdsRoutes(app, { readDB: async () => db, saveDB: async () => {}, metaToken: () => token, fetchImpl });
  const srv = app.listen(0);
  await new Promise(r => srv.once('listening', r));
  const url = `http://127.0.0.1:${srv.address().port}/api/agency/admin/ads`;
  try { await fn(url); } finally { srv.close(); }
}
const json = (r) => r.json();

test('rutas: sin token o sin cuenta dicen qué falta; boost exige confirmar el total exacto', async () => {
  const db = { clients: [clientWith(), { id: 'c2', businessName: 'Sin cuenta' }] };
  const { impl, calls } = fakeMeta({
    'GET act_123456/instagram_accounts': { data: [{ id: '178400', username: 'cafe' }] }, 'GET act_123456/promote_pages': { data: [] },
    'POST act_123456/campaigns': { id: '900001' }, 'POST act_123456/adsets': { id: '900002' }, 'POST act_123456/adcreatives': { id: '900003' }, 'POST act_123456/ads': { id: '900004' }
  });
  await withServer(db, impl, '', async (url) => {
    const r = await fetch(`${url}/c1/meta/live`).then(json);
    assert.equal(r.configured, false);
  });
  await withServer(db, impl, TOKEN, async (url) => {
    assert.equal((await fetch(`${url}/c2/meta/live`).then(json)).linked, false);
    const body = { mediaId: '17900000000001', dailyBudget: 1000, days: 2 };
    const post = (b) => fetch(`${url}/c1/meta/boost`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
    let r = await post(body);
    assert.equal(r.status, 400);
    assert.match((await r.json()).error, /Confirmá el gasto: 2000 ARS en 2 días/);
    r = await post({ ...body, confirm: true, confirmTotal: 1999 });
    assert.equal(r.status, 400);
    assert.equal(calls.filter(c => c.method === 'POST').length, 0);
    r = await post({ ...body, confirm: true, confirmTotal: 2000 }).then(json);
    assert.equal(r.success, true);
    assert.equal(r.boost.status, 'PAUSED');
    assert.equal(db.clients[0].ads.boosts[0].campaignId, '900001');
  });
});
