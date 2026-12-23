// Meta Ads: normalización de cuenta, mapeos, insights, períodos, Graph API y sincronización.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeAccountId, mapObjective, mapStatus, resultFromInsight,
  syncPeriods, graphGet, applyMetaSync, syncClientMetaAds, autoLinkMetaAccounts, knownRate
} from '../karen-agency-vercel/api/_shared/meta-ads.mjs';
import { upsertCampaign, deleteCampaign, addCampaignResult, adMetrics } from '../karen-agency-vercel/api/_shared/agency-ads.mjs';

const NOW = Date.UTC(2026, 2, 15, 15);
const NOW_ISO = new Date(NOW).toISOString();
const metaCampaign = (overrides = {}) => ({
  id: '111222', name: 'Campaña leads', objective: 'OUTCOME_LEADS', effective_status: 'ACTIVE',
  daily_budget: '200000', start_time: '2026-02-01T12:00:00.000Z', ...overrides
});
const leadInsight = (overrides = {}) => ({
  campaign_id: '111222', campaign_name: 'Campaña leads', spend: '10000', impressions: '1000',
  reach: '800', inline_link_clicks: '40', actions: [{ action_type: 'lead', value: '5' }],
  action_values: [], since: '2026-02-01', until: '2026-02-28', ...overrides
});

test('normalizeAccountId: acepta con y sin prefijo act_ y rechaza ids inválidos', () => {
  assert.equal(normalizeAccountId('123456'), 'act_123456');
  assert.equal(normalizeAccountId('act_123456'), 'act_123456');
  for (const bad of ['abc', '', 'act_12']) {
    assert.throws(() => normalizeAccountId(bad), /inválido/);
  }
});

test('mapObjective: traduce cada objetivo de Meta y usa mensajes por defecto', () => {
  assert.equal(mapObjective('OUTCOME_LEADS'), 'leads');
  assert.equal(mapObjective('OUTCOME_SALES'), 'ventas');
  assert.equal(mapObjective('OUTCOME_TRAFFIC'), 'trafico');
  assert.equal(mapObjective('OUTCOME_AWARENESS'), 'alcance');
  assert.equal(mapObjective('OUTCOME_ENGAGEMENT'), 'mensajes');
  assert.equal(mapObjective('POST_ENGAGEMENT'), 'seguidores');
  assert.equal(mapObjective(undefined), 'mensajes');
});

test('mapStatus: activa, pausada, terminada y stop_time pasado', () => {
  assert.equal(mapStatus({ effective_status: 'ACTIVE' }, NOW), 'activa');
  assert.equal(mapStatus({ effective_status: 'PAUSED' }, NOW), 'pausada');
  assert.equal(mapStatus({ effective_status: 'ARCHIVED' }, NOW), 'terminada');
  assert.equal(mapStatus({ effective_status: 'ACTIVE', stop_time: '2026-03-01T12:00:00.000Z' }, NOW), 'terminada');
  assert.equal(mapStatus({ effective_status: 'ACTIVE', stop_time: '2026-04-01T12:00:00.000Z' }, NOW), 'activa');
});

test('resultFromInsight: mensajes cuenta conversaciones y ventas toma omni_purchase sin sumar purchase', () => {
  const msg = resultFromInsight({
    spend: '30', impressions: '1000', reach: '900', inline_link_clicks: '25',
    actions: [{ action_type: 'onsite_conversion.messaging_conversation_started_7d', value: '4' }],
    action_values: []
  }, 'mensajes', 1);
  assert.equal(msg.results, 4);
  assert.equal(msg.clicks, 25);
  assert.equal(msg.spendUSD, 30);

  const sales = resultFromInsight({
    spend: '100', impressions: '1000', reach: '900', inline_link_clicks: '25',
    actions: [
      { action_type: 'omni_purchase', value: '3' },
      { action_type: 'purchase', value: '10' }
    ],
    action_values: [
      { action_type: 'omni_purchase', value: '300' },
      { action_type: 'purchase', value: '999' }
    ]
  }, 'ventas', 1);
  assert.equal(sales.results, 3);
  assert.equal(sales.sales, 3);
  assert.equal(sales.revenueUSD, 300);
});

test('resultFromInsight: rate divide spend y revenue, trafico usa inline_link_clicks y alcance redondea reach/1000', () => {
  const inUsd = resultFromInsight({
    spend: '10000', impressions: '1000', reach: '900', inline_link_clicks: '25',
    actions: [{ action_type: 'omni_purchase', value: '2' }],
    action_values: [{ action_type: 'omni_purchase', value: '50000' }]
  }, 'ventas', 1000);
  assert.equal(inUsd.spendUSD, 10);
  assert.equal(inUsd.revenueUSD, 50);
  assert.equal(inUsd.sales, 2);

  const traffic = resultFromInsight({
    impressions: '1000', reach: '900', inline_link_clicks: '42',
    actions: [{ action_type: 'link_click', value: '99' }], action_values: []
  }, 'trafico', 1);
  assert.equal(traffic.clicks, 42);
  assert.equal(traffic.results, 42);

  assert.equal(resultFromInsight({ reach: '1500', actions: [], action_values: [] }, 'alcance', 1).results, 2);
  assert.equal(resultFromInsight({ reach: '1499', actions: [], action_values: [] }, 'alcance', 1).results, 1);
});

test('syncPeriods: últimos 2 meses hasta hoy', () => {
  assert.deepEqual(syncPeriods(2, Date.UTC(2026, 2, 15, 15)), [
    { since: '2026-02-01', until: '2026-02-28' },
    { since: '2026-03-01', until: '2026-03-15' }
  ]);
});

test('syncPeriods: months fuera de rango se acota a 1..12', () => {
  assert.deepEqual(syncPeriods(0, NOW), [{ since: '2026-03-01', until: '2026-03-15' }]);
  assert.deepEqual(syncPeriods(-3, NOW), [{ since: '2026-03-01', until: '2026-03-15' }]);
  const twelve = syncPeriods(99, NOW);
  assert.equal(twelve.length, 12);
  assert.deepEqual(twelve[0], { since: '2025-04-01', until: '2025-04-30' });
  assert.deepEqual(twelve.at(-1), { since: '2026-03-01', until: '2026-03-15' });
});

test('graphGet: sigue paging.next y junta todas las páginas', async () => {
  const urls = [];
  const nextUrl = 'https://graph.facebook.com/v22.0/me/adaccounts?after=xyz';
  const fetchImpl = async (url) => {
    urls.push(String(url));
    if (urls.length === 1) {
      return { ok: true, status: 200, json: async () => ({ data: [{ id: '1' }, { id: '2' }], paging: { next: nextUrl } }) };
    }
    return { ok: true, status: 200, json: async () => ({ data: [{ id: '3' }] }) };
  };
  const r = await graphGet('me/adaccounts', { limit: 100 }, { token: 'tok', fetchImpl });
  assert.deepEqual(r.data, [{ id: '1' }, { id: '2' }, { id: '3' }]);
  assert.equal(urls.length, 2);
  assert.match(urls[0], /access_token=tok/);
  assert.equal(urls[1], nextUrl);
});

test('graphGet: error 190 avisa token vencido, nunca filtra el token y sin token no llama a fetch', async () => {
  const expired = async () => ({
    ok: false, status: 401,
    json: async () => ({ error: { code: 190, message: 'La sesión access_token=tok expiró' } })
  });
  await assert.rejects(graphGet('me/adaccounts', {}, { token: 'tok', fetchImpl: expired }), (err) => {
    assert.match(err.message, /venció|revocado/);
    assert.equal(err.code, 190);
    assert.ok(!err.message.includes('access_token=tok'));
    assert.ok(!/\btok\b/.test(err.message));
    return true;
  });

  const generic = async () => ({
    ok: false, status: 500,
    json: async () => ({ error: { code: 999, message: 'falla access_token=tok en la cuenta' } })
  });
  await assert.rejects(graphGet('me/adaccounts', {}, { token: 'tok', fetchImpl: generic }), (err) => {
    assert.match(err.message, /falla access_token=…/);
    assert.ok(!err.message.includes('access_token=tok'));
    assert.ok(!/\btok\b/.test(err.message));
    return true;
  });

  let calls = 0;
  const counting = async () => { calls++; return { ok: true, status: 200, json: async () => ({ data: [] }) }; };
  await assert.rejects(graphGet('me/adaccounts', {}, { token: '', fetchImpl: counting }), /META_ADS_ACCESS_TOKEN/);
  await assert.rejects(graphGet('me/adaccounts', {}, { fetchImpl: counting }), /META_ADS_ACCESS_TOKEN/);
  assert.equal(calls, 0);
});

test('applyMetaSync: crea con presupuesto convertido, reemplaza el mismo período sin duplicar y cuenta updated', () => {
  const client = { id: 'c1', ads: { campaigns: [] } };
  const first = applyMetaSync(client, { campaigns: [metaCampaign()], insights: [leadInsight()], rate: 1000 }, { now: NOW });
  assert.deepEqual(first, { created: 1, updated: 0, periods: 1 });
  assert.equal(client.ads.campaigns.length, 1);
  const campaign = client.ads.campaigns[0];
  assert.equal(campaign.metaCampaignId, '111222');
  assert.equal(campaign.objective, 'leads');
  assert.equal(campaign.dailyBudgetUSD, 2); // 200000 / 100 / 1000
  assert.equal(campaign.platform, 'meta');
  assert.equal(campaign.status, 'activa');
  assert.equal(campaign.results.length, 1);
  assert.equal(campaign.results[0].source, 'meta');
  assert.equal(campaign.results[0].from, '2026-02-01');
  assert.equal(campaign.results[0].to, '2026-02-28');
  assert.equal(campaign.results[0].spendUSD, 10);
  assert.equal(campaign.results[0].results, 5);

  const second = applyMetaSync(client, {
    campaigns: [metaCampaign()],
    insights: [leadInsight({ spend: '20000', actions: [{ action_type: 'lead', value: '6' }] })],
    rate: 1000
  }, { now: NOW });
  assert.deepEqual(second, { created: 0, updated: 1, periods: 1 });
  assert.equal(client.ads.campaigns.length, 1);
  assert.equal(client.ads.campaigns[0].results.length, 1);
  assert.equal(client.ads.campaigns[0].results[0].spendUSD, 20);
  assert.equal(client.ads.campaigns[0].results[0].results, 6);

  const zeroClient = { id: 'c1', ads: { campaigns: [] } };
  const zero = applyMetaSync(zeroClient, {
    campaigns: [metaCampaign()],
    insights: [leadInsight({ spend: '0', impressions: '0', reach: '0', inline_link_clicks: '0', actions: [], action_values: [] })],
    rate: 1000
  }, { now: NOW });
  assert.deepEqual(zero, { created: 1, updated: 0, periods: 0 });
  assert.equal(zeroClient.ads.campaigns[0].results.length, 0);
});

test('applyMetaSync: liga una campaña manual por nombre y tras borrarla no la vuelve a crear', () => {
  const client = { id: 'c1', ads: { campaigns: [] } };
  const manual = upsertCampaign(client, { name: 'Campaña leads', objective: 'leads' }, { now: NOW });
  const linked = applyMetaSync(client, { campaigns: [metaCampaign()], insights: [leadInsight()], rate: 1000 }, { now: NOW });
  assert.deepEqual(linked, { created: 0, updated: 1, periods: 1 });
  assert.equal(client.ads.campaigns.length, 1);
  assert.equal(client.ads.campaigns[0].id, manual.id);
  assert.equal(client.ads.campaigns[0].metaCampaignId, '111222');

  deleteCampaign(client, manual.id);
  assert.equal(client.ads.campaigns.length, 0);
  assert.ok(client.ads.ignoredMetaIds.includes('111222'));

  const again = applyMetaSync(client, { campaigns: [metaCampaign()], insights: [leadInsight()], rate: 1000 }, { now: NOW });
  assert.deepEqual(again, { created: 0, updated: 0, periods: 0 });
  assert.equal(client.ads.campaigns.length, 0);
});

test('syncClientMetaAds: sin cuenta ligada y ARS sin usdRate dan error sin tocar la red', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; return { ok: true, status: 200, json: async () => ({ data: [] }) }; };
  await assert.rejects(
    syncClientMetaAds({ id: 'c1', ads: { campaigns: [], meta: { currency: 'USD' } } }, { now: NOW, token: 'tok', fetchImpl }),
    /no tiene una cuenta/
  );
  await assert.rejects(
    syncClientMetaAds({ id: 'c1', ads: { campaigns: [], meta: { accountId: '123456', currency: 'ARS' } } }, { now: NOW, token: 'tok', fetchImpl }),
    /ARS/
  );
  assert.equal(calls, 0);
});

test('syncClientMetaAds: si fetch falla guarda lastError y relanza; si anda guarda lastSyncAt y lastResult', async () => {
  const failing = { id: 'c1', ads: { campaigns: [], meta: { accountId: '123456', currency: 'USD' } } };
  const failingFetch = async () => ({
    ok: false, status: 401,
    json: async () => ({ error: { code: 190, message: 'La sesión expiró access_token=tok' } })
  });
  await assert.rejects(
    syncClientMetaAds(failing, { now: NOW, months: 1, token: 'tok', fetchImpl: failingFetch }),
    /venció|revocado/
  );
  assert.match(failing.ads.meta.lastError, /venció|revocado/);
  assert.equal(failing.ads.meta.lastErrorAt, NOW_ISO);
  assert.equal(failing.ads.meta.accountId, '123456');
  assert.equal(failing.ads.meta.lastSyncAt, undefined);

  const ok = { id: 'c1', ads: { campaigns: [], meta: { accountId: '123456', currency: 'ARS', usdRate: 1000 } } };
  const okFetch = async (url) => {
    const u = String(url);
    if (u.includes('/campaigns')) return { ok: true, status: 200, json: async () => ({ data: [metaCampaign()] }) };
    if (u.includes('/insights')) {
      return {
        ok: true, status: 200,
        json: async () => ({
          data: [{
            campaign_id: '111222', spend: '10000', impressions: '1000', reach: '800',
            inline_link_clicks: '40', actions: [{ action_type: 'lead', value: '5' }], action_values: []
          }]
        })
      };
    }
    throw new Error('URL inesperada');
  };
  const out = await syncClientMetaAds(ok, { now: NOW, months: 1, token: 'tok', fetchImpl: okFetch });
  assert.deepEqual(out, { created: 1, updated: 0, periods: 1 });
  assert.deepEqual(ok.ads.meta.lastResult, { created: 1, updated: 0, periods: 1 });
  assert.equal(ok.ads.meta.lastSyncAt, NOW_ISO);
  assert.equal(ok.ads.meta.lastError, '');
  assert.equal(ok.ads.campaigns.length, 1);
  assert.equal(ok.ads.campaigns[0].metaCampaignId, '111222');
  assert.equal(ok.ads.campaigns[0].dailyBudgetUSD, 2);
  assert.equal(ok.ads.campaigns[0].results[0].spendUSD, 10);
  assert.equal(ok.ads.campaigns[0].results[0].from, '2026-03-01');
  assert.equal(ok.ads.campaigns[0].results[0].to, '2026-03-15');
});

test('applyMetaSync: reemplaza lo cargado a mano en el mes sin contar doble y conserva las ventas por chat', () => {
  const client = { id: 'c1', ads: { campaigns: [] } };
  const cp = upsertCampaign(client, { name: 'Promo', objective: 'mensajes' }, { now: NOW });
  addCampaignResult(client, cp.id, { from: '2026-03-01', to: '2026-03-10', spendUSD: 50, results: 40, sales: 6, revenueUSD: 120 }, { now: NOW });
  const data = {
    campaigns: [{ id: '77', name: 'Promo', objective: 'OUTCOME_ENGAGEMENT', effective_status: 'ACTIVE' }],
    insights: [{ campaign_id: '77', spend: '80', impressions: '9000', reach: '4000', inline_link_clicks: '100',
      actions: [{ action_type: 'onsite_conversion.messaging_conversation_started_7d', value: '60' }], since: '2026-03-01', until: '2026-03-15' }]
  };
  applyMetaSync(client, data, { now: NOW });
  let m = adMetrics(client.ads.campaigns[0].results);
  assert.equal(client.ads.campaigns[0].results.length, 1);
  assert.deepEqual([m.spendUSD, m.results, m.sales, m.revenueUSD], [80, 60, 6, 120]);
  // Ventas cargadas solas después, y otra sincronización: se suman y no se pierden las anteriores
  addCampaignResult(client, cp.id, { from: '2026-03-12', to: '2026-03-14', sales: 2, revenueUSD: 40 }, { now: NOW });
  applyMetaSync(client, data, { now: NOW });
  m = adMetrics(client.ads.campaigns[0].results);
  assert.equal(client.ads.campaigns[0].results.length, 1);
  assert.deepEqual([m.spendUSD, m.sales, m.revenueUSD], [80, 8, 160]);
});

test('autoLinkMetaAccounts: liga por Instagram o nombre, reusa la cotización y respeta desconexiones', async () => {
  const fake = async (url) => {
    const u = new URL(url); const ok = (b) => ({ ok: true, status: 200, json: async () => b });
    if (u.pathname.endsWith('/me/adaccounts')) return ok({ data: [
      { id: 'act_11111', name: 'Cuenta Burger', currency: 'ARS', account_status: 1 },
      { id: 'act_22222', name: 'Clínica Sonrisa', currency: 'USD', account_status: 1 },
      { id: 'act_33333', name: 'Otra', currency: 'USD', account_status: 1 },
      { id: 'act_44444', name: 'Ya ligada', currency: 'USD', account_status: 1 } ] });
    if (u.pathname.endsWith('act_11111/instagram_accounts')) return ok({ data: [{ id: '9', username: 'BurgerDemo' }] });
    if (u.pathname.endsWith('/instagram_accounts')) return ok({ data: [] });
    return { ok: false, status: 400, json: async () => ({ error: { message: 'x', code: 100 } }) };
  };
  const clients = [
    { id: 'a', businessName: 'Burger', metaInstagram: { username: 'burgerdemo' }, ads: {} },
    { id: 'b', businessName: 'Clinica Sonrisa', ads: {} },
    { id: 'c', businessName: 'Otra', ads: { meta: { accountId: '', manualUnlink: true } } },
    { id: 'd', businessName: 'Pesos', ads: { meta: { accountId: 'act_44444', currency: 'ARS', usdRate: 1200 } } }
  ];
  const out = await autoLinkMetaAccounts(clients, { token: 'tok', fetchImpl: fake }, { now: NOW });
  assert.deepEqual(out.map(x => [x.clientId, x.accountId, x.by]), [['a', 'act_11111', 'instagram'], ['b', 'act_22222', 'nombre']]);
  assert.equal(clients[0].ads.meta.usdRate, 1200); // cotización ARS tomada de otro cliente
  assert.equal(clients[1].ads.meta.usdRate, 1);
  assert.equal(clients[2].ads.meta.accountId, ''); // desconectado a mano: no se vuelve a ligar
  assert.equal(knownRate(clients, 'EUR'), 0);
});
