// Publicidad paga por cliente: métricas, campañas, importación CSV, asesor y panel de control.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_MARGIN_PCT,
  adMetrics, upsertCampaign, addCampaignResult, parseAdsManagerCsv, importAdsCsv,
  adviseClient, mergeAds, computeAdsControl, updateAdSettings
} from '../karen-agency-vercel/api/_shared/agency-ads.mjs';

const NOW = Date.parse('2026-12-17T15:00:00Z');

test('métricas: CTR, CPC, CPM, frecuencia, costo por resultado, ROAS y ROI con margen 40%', () => {
  const m = adMetrics([
    { spendUSD: 100, impressions: 10000, reach: 5000, clicks: 200, results: 50, sales: 10, revenueUSD: 500 },
    { spendUSD: 50, impressions: 5000, reach: 2500, clicks: 100, results: 25, sales: 5, revenueUSD: 250 }
  ], { marginPct: 40 });
  assert.equal(m.spendUSD, 150);
  assert.equal(m.impressions, 15000);
  assert.equal(m.reach, 7500);
  assert.equal(m.clicks, 300);
  assert.equal(m.results, 75);
  assert.equal(m.sales, 15);
  assert.equal(m.revenueUSD, 750);
  assert.equal(m.ctr, 2);
  assert.equal(m.cpc, 0.5);
  assert.equal(m.cpm, 10);
  assert.equal(m.frequency, 2);
  assert.equal(m.cpr, 2);
  assert.equal(m.roas, 5);
  assert.equal(m.profitUSD, 150); // 750 * 40% - 150
  assert.equal(m.roi, 100);

  const empty = adMetrics([], { marginPct: 40 });
  for (const v of Object.values(empty)) assert.equal(v, 0);
  // Sin datos todo en cero y nunca NaN/Infinity
  for (const [k, v] of Object.entries(adMetrics())) assert.ok(Number.isFinite(v), k);
  // Sin margen cargado se usa el margen mínimo supuesto
  const sup = adMetrics([{ spendUSD: 100, revenueUSD: 1000 }]);
  assert.equal(sup.profitUSD, 1000 * DEFAULT_MARGIN_PCT / 100 - 100);
});

test('upsertCampaign: crea con defaults, edita por id y valida nombre e id', () => {
  const client = {};
  const c = upsertCampaign(client, { name: 'Promo verano' }, { now: NOW });
  assert.match(c.id, /^adc_/);
  assert.equal(c.platform, 'meta');
  assert.equal(c.objective, 'mensajes');
  assert.equal(c.status, 'activa');
  assert.deepEqual(c.results, []);
  assert.equal(c.createdAt, '2026-12-17T15:00:00.000Z');

  const edited = upsertCampaign(client, { id: c.id, name: 'Promo invierno', platform: 'google', objective: 'leads', status: 'pausada' }, { now: NOW + 1000 });
  assert.equal(edited.id, c.id);
  assert.equal(edited.name, 'Promo invierno');
  assert.equal(edited.platform, 'google');
  assert.equal(edited.objective, 'leads');
  assert.equal(edited.status, 'pausada');
  assert.equal(client.ads.campaigns.length, 1);

  assert.throws(() => upsertCampaign({}, {}), /nombre/);
  assert.throws(() => upsertCampaign(client, { id: 'adc_inexistente', name: 'X' }), /no encontrada/);
});

test('addCampaignResult: valida fechas y vacío, y recorta reach a impressions', () => {
  const client = {};
  const c = upsertCampaign(client, { name: 'Promo' }, { now: NOW });
  assert.throws(() => addCampaignResult(client, c.id, { from: '2026-12-17', to: '2026-12-01', spendUSD: 10 }, { now: NOW }), /posterior/);
  assert.throws(() => addCampaignResult(client, c.id, { from: '2026-12-01', to: '2026-12-17' }, { now: NOW }), /al menos/);

  const r = addCampaignResult(client, c.id, { from: '2026-12-01', to: '2026-12-17', spendUSD: 10, impressions: 1000, reach: 1500, clicks: 20, results: 5 }, { now: NOW });
  assert.equal(r.reach, 1000);
  assert.equal(client.ads.campaigns[0].results[0].reach, 1000);
});

test('parseAdsManagerCsv: separador ";" y números "1.234,56"', () => {
  const rows = parseAdsManagerCsv([
    'Nombre de la campaña;Importe gastado;Impresiones;Alcance;Clics;Resultados;Inicio del informe;Fin del informe',
    'Campaña A;1.234,56;2345;1234;56;12;2026-12-01;2026-12-17'
  ].join('\n'));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, 'Campaña A');
  assert.equal(rows[0].spendUSD, 1234.56);
  assert.equal(rows[0].impressions, 2345);
  assert.equal(rows[0].from, '2026-12-01');
  assert.equal(rows[0].to, '2026-12-17');
});

test('parseAdsManagerCsv: separador "," con comillas y números "1,234.56"', () => {
  const rows = parseAdsManagerCsv([
    '"Campaign name","Amount spent","Impressions","Reach","Link clicks","Results","Reporting starts","Reporting ends"',
    '"Campaña B","1,234.56","10,000","8,000","120","30","2026-12-01","2026-12-17"'
  ].join('\n'));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, 'Campaña B');
  assert.equal(rows[0].spendUSD, 1234.56);
  assert.equal(rows[0].impressions, 10000);
  assert.equal(rows[0].clicks, 120);
});

test('parseAdsManagerCsv: error sin columnas de nombre/importe', () => {
  assert.throws(() => parseAdsManagerCsv('Foo,Bar\n1,2'), /columnas/);
  assert.throws(() => parseAdsManagerCsv('Nombre de la campaña;Impresiones\nX;100'), /columnas/);
  assert.throws(() => parseAdsManagerCsv('Campaña;Importe gastado\nX;10'), /columnas/);
});

test('importAdsCsv: suma a la campaña existente por nombre (sin mayúsculas) y no duplica el período', () => {
  const client = {};
  upsertCampaign(client, { name: 'Promo Verano' }, { now: NOW });
  const csv = [
    'Nombre de la campaña;Importe gastado;Impresiones;Alcance;Clics;Resultados;Inicio del informe;Fin del informe',
    'promo verano;25,50;1000;800;20;5;2026-12-01;2026-12-17'
  ].join('\n');

  assert.deepEqual(importAdsCsv(client, csv, { now: NOW }), { rows: 1, created: 0, added: 1, replaced: 0 });
  // El mismo período otra vez reemplaza al anterior (no duplica)
  assert.deepEqual(importAdsCsv(client, csv, { now: NOW }), { rows: 1, created: 0, added: 0, replaced: 1 });

  assert.equal(client.ads.campaigns.length, 1);
  assert.equal(client.ads.campaigns[0].results.length, 1);
  assert.equal(client.ads.campaigns[0].results[0].spendUSD, 25.5);
});

test('adviseClient: sin ticket recomienda mensajes y lo marca como dato faltante', () => {
  const advice = adviseClient({ ads: { settings: { marginPct: 40 } } }, { now: NOW });
  assert.equal(advice.objective, 'mensajes');
  assert.ok(advice.missing.includes('ticket promedio'));
});

test('adviseClient: sin tienda nunca ofrece ventas ni tráfico', () => {
  const advice = adviseClient({ businessName: 'Cliente Prueba', ads: { settings: { avgTicketUSD: 50, marginPct: 40 } } }, { now: NOW });
  assert.ok(!advice.options.some(o => o.objective === 'ventas'));
  assert.ok(!advice.options.some(o => o.objective === 'trafico'));
  assert.ok(advice.options.some(o => o.objective === 'mensajes'));
});

test('adviseClient: 95 mensajes caros con margen bajo entra en fase de ajuste', () => {
  const client = {
    businessName: 'Cliente Prueba',
    ads: {
      settings: { goal: 'mensajes', avgTicketUSD: 30, marginPct: 20 },
      campaigns: [{
        id: 'adc_1', name: 'Mensajes caros', platform: 'meta', objective: 'mensajes', status: 'activa',
        results: [{ id: 'adr_1', from: '2026-12-01', to: '2026-12-17', spendUSD: 950, impressions: 20000, reach: 15000, clicks: 300, results: 95, sales: 0, revenueUSD: 0 }]
      }]
    }
  };
  const advice = adviseClient(client, { now: NOW });
  assert.equal(advice.objective, 'mensajes');
  assert.equal(advice.learnedFromResults, 95);
  assert.equal(advice.phase, 'ajuste');
  assert.ok(advice.breakEvenCpr < advice.expectedCpr, `equilibrio ${advice.breakEvenCpr} < esperado ${advice.expectedCpr}`);
});

test('mergeAds: respeta borrados, une resultados por id y settings gana el más nuevo', () => {
  const a = {
    campaigns: [
      { id: 'adc_del', name: 'Borrada', updatedAt: '2026-12-01T10:00:00Z', results: [] },
      { id: 'adc_keep', name: 'Vieja', updatedAt: '2026-12-01T10:00:00Z', results: [{ id: 'adr_1', to: '2026-12-10', spendUSD: 10 }] }
    ],
    deletedIds: [],
    settings: { avgTicketUSD: 10, updatedAt: '2026-12-01T10:00:00Z' }
  };
  const b = {
    campaigns: [
      { id: 'adc_keep', name: 'Nueva', updatedAt: '2026-12-10T10:00:00Z', results: [{ id: 'adr_2', to: '2026-12-17', spendUSD: 20 }, { id: 'adr_1', to: '2026-12-10', spendUSD: 10 }] }
    ],
    deletedIds: ['adc_del'],
    settings: { avgTicketUSD: 99, updatedAt: '2026-12-10T10:00:00Z' }
  };
  const merged = mergeAds(a, b);
  assert.ok(!merged.campaigns.some(c => c.id === 'adc_del'));
  const keep = merged.campaigns.find(c => c.id === 'adc_keep');
  assert.equal(keep.name, 'Nueva');
  assert.deepEqual(keep.results.map(r => r.id).sort(), ['adr_1', 'adr_2']);
  assert.equal(merged.settings.avgTicketUSD, 99);
  assert.ok(merged.deletedIds.includes('adc_del'));
});

test('computeAdsControl: ignora borrados y demo, y el total es solo del mes pedido', () => {
  const mk = (id, businessName, isDemo, results) => ({
    id, businessName, ...(isDemo ? { isDemo: true } : {}),
    ads: { settings: {}, campaigns: [{ id: `${id}_camp`, name: 'Promo', objective: 'mensajes', status: 'activa', results }] }
  });
  const dec = (spendUSD) => ({ from: '2026-12-01', to: '2026-12-17', spendUSD, impressions: 1000, reach: 800, clicks: 20, results: 10, sales: 0, revenueUSD: 0 });
  const db = {
    deletedClientIds: ['c_del'],
    clients: [
      mk('c_ok', 'Cliente OK', false, [
        { id: 'r_dic', ...dec(100) },
        { id: 'r_nov', from: '2026-11-01', to: '2026-11-30', spendUSD: 999, impressions: 1000, reach: 800, clicks: 20, results: 10, sales: 0, revenueUSD: 0 }
      ]),
      mk('c_del', 'Borrado', false, [{ id: 'r_del', ...dec(5000) }]),
      mk('c_demo', 'Demo', true, [{ id: 'r_demo', ...dec(7000) }])
    ]
  };
  const ctl = computeAdsControl(db, { now: NOW, month: '2026-12' });
  assert.deepEqual(ctl.clients.map(c => c.clientId), ['c_ok']);
  assert.equal(ctl.month, '2026-12');
  assert.equal(ctl.totals.spendUSD, 100);
  assert.equal(ctl.clients[0].metrics.spendUSD, 100);
});

test('correcciones de la revisión: miles con punto, fechas DD/MM, fechas inválidas, análisis IA más nuevo, vaciar datos', () => {
  const rows = parseAdsManagerCsv('Nombre de la campaña;Importe gastado;Impresiones;Inicio del informe;Fin del informe\nX;10,5;12.345;01/12/2026;15/12/2026\nY;3;1.234.567;2026-12-01;2026-12-02');
  assert.equal(rows[0].impressions, 12345);
  assert.equal(rows[1].impressions, 1234567);
  assert.equal(rows[0].from, '2026-12-01');
  assert.equal(rows[0].to, '2026-12-15');

  const c = {};
  const cp = upsertCampaign(c, { name: 'Z' }, { now: NOW });
  assert.throws(() => addCampaignResult(c, cp.id, { from: '2026-99-99', to: '2026-12-01', spendUSD: 1 }, { now: NOW }));
  assert.throws(() => upsertCampaign(c, { id: cp.id, dailyBudgetUSD: -5, name: 'Cambiado' }));
  assert.equal(cp.name, 'Z'); // no se tocó nada si la validación falla
  assert.throws(() => upsertCampaign(c, { name: 'W', startDate: '2026-12-10', endDate: '2026-12-01' }));

  const merged = mergeAds({ campaigns: [], aiAnalysis: { text: 'viejo', at: '2026-12-01T00:00:00Z' } }, { campaigns: [], aiAnalysis: { text: 'nuevo', at: '2026-12-20T00:00:00Z' } });
  assert.equal(merged.aiAnalysis.text, 'nuevo');

  updateAdSettings(c, { avgTicketUSD: 50, marginPct: 30 });
  updateAdSettings(c, { avgTicketUSD: '' });
  assert.equal(c.ads.settings.avgTicketUSD, undefined);
  assert.equal(c.ads.settings.marginPct, 30);
});
