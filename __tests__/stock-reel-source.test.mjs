import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchStockReelClip, videoQueriesForNiche, usedStockReelIds, STOCK_REEL_GROUP } from '../stock-reel-source.mjs';

const okFetch = async () => ({ ok: true, arrayBuffer: async () => new Uint8Array(200_000).buffer });

test('elige un clip vertical nuevo, de duración razonable', async () => {
  const search = async () => ({ ok: true, items: [
    { id: 'pexels-1', url: 'https://v/1.mp4', width: 1080, height: 1920, duration: 3 },   // muy corto
    { id: 'pexels-2', url: 'https://v/2.mp4', width: 1920, height: 1080, duration: 12 },  // horizontal
    { id: 'pexels-3', url: 'https://v/3.mp4', width: 1080, height: 1920, duration: 12 },  // ya usado
    { id: 'pexels-4', url: 'https://v/4.mp4', urlLight: 'https://v/4-sd.mp4', width: 720, height: 1280, duration: 15 }
  ] });
  const client = { niche: 'marketing', uploads: [{ groupId: STOCK_REEL_GROUP.id, stockId: 'pexels-3' }] };
  let pedido = '';
  const out = await fetchStockReelClip(client, { env: { PEXELS_API_KEY: 'x' }, searchStockFn: search, fetchImpl: async (u) => { pedido = u; return okFetch(); } });
  assert.equal(out.stockId, 'pexels-4');
  assert.equal(pedido, 'https://v/4-sd.mp4');
  assert.ok(out.filename.endsWith('.mp4'));
});

test('busca primero con el tema del reel en español', async () => {
  const pedidos = [];
  const search = async (o) => { pedidos.push(o); return { ok: true, items: [{ id: 'pexels-9', url: 'https://v/9.mp4', width: 1080, height: 1920, duration: 10 }] }; };
  await fetchStockReelClip({ niche: 'finanzas' }, { topic: '¿Cómo ahorrar dinero cada mes?', env: { PEXELS_API_KEY: 'x' }, searchStockFn: search, fetchImpl: okFetch });
  assert.equal(pedidos[0].lang, 'es');
  assert.match(pedidos[0].q, /ahorrar dinero/);
});

test('sin claves avisa en vez de fallar', async () => {
  const out = await fetchStockReelClip({}, { env: {} });
  assert.ok(out.error);
});

test('consultas por nicho y clips usados', () => {
  assert.ok(videoQueriesForNiche('trading forex').some(q => /market|trader/.test(q)));
  assert.equal(usedStockReelIds({ autoContentConfig: { stockReelIds: ['a'] }, uploads: [{ groupId: STOCK_REEL_GROUP.id, stockId: 'b' }] }).size, 2);
});
