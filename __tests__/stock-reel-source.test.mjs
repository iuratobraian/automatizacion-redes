import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchStockReelClip, videoQueriesForNiche, usedStockReelIds, STOCK_REEL_GROUP, matchesQuery } from '../stock-reel-source.mjs';

const okFetch = async () => ({ ok: true, arrayBuffer: async () => new Uint8Array(200_000).buffer });

test('elige un clip vertical nuevo, de duración razonable', async () => {
  const search = async () => ({ ok: true, items: [
    { id: 'pexels-1', url: 'https://v/1.mp4', width: 1080, height: 1920, duration: 3 },   // muy corto
    { id: 'pexels-2', url: 'https://v/2.mp4', width: 1920, height: 1080, duration: 12 },  // horizontal
    { id: 'pexels-3', url: 'https://v/3.mp4', width: 1080, height: 1920, duration: 12 },  // ya usado
    { id: 'pexels-4', url: 'https://v/4.mp4', urlLight: 'https://v/4-sd.mp4', width: 720, height: 1280, duration: 15, tags: 'person working laptop office team social media business' }
  ] });
  const client = { niche: 'marketing', uploads: [{ groupId: STOCK_REEL_GROUP.id, stockId: 'pexels-3' }] };
  let pedido = '';
  const out = await fetchStockReelClip(client, { env: { PEXELS_API_KEY: 'x' }, searchStockFn: search, fetchImpl: async (u) => { pedido = u; return okFetch(); } });
  assert.equal(out.stockId, 'pexels-4');
  assert.equal(pedido, 'https://v/4-sd.mp4');
  assert.ok(out.filename.endsWith('.mp4'));
});

test('si el nicho no da resultados, prueba con el tema en español', async () => {
  const pedidos = [];
  const search = async (o) => { pedidos.push(o); return o.lang === 'es'
    ? { ok: true, items: [{ id: 'pexels-9', url: 'https://v/9.mp4', width: 1080, height: 1920, duration: 10, pageUrl: 'https://www.pexels.com/video/mujer-ahorrar-dinero-alcancia-123/' }] }
    : { ok: true, items: [] }; };
  const out = await fetchStockReelClip({ niche: 'finanzas' }, { topic: '¿Cómo ahorrar dinero cada mes?', env: { PEXELS_API_KEY: 'x' }, searchStockFn: search, fetchImpl: okFetch });
  assert.equal(pedidos.at(-1).lang, 'es');
  assert.match(pedidos.at(-1).q, /ahorrar dinero/);
  assert.equal(out.stockId, 'pexels-9');
});

test('descarta clips que no muestran lo buscado (caballos para motivación)', () => {
  assert.equal(matchesQuery({ pageUrl: 'https://www.pexels.com/video/horses-running-in-a-field-123/' }, 'calm morning routine'), false);
  assert.equal(matchesQuery({ pageUrl: 'https://www.pexels.com/video/woman-morning-routine-coffee-456/' }, 'calm morning routine'), true);
  assert.equal(matchesQuery({ tags: 'laptop, office, working' }, 'person working laptop'), true);
  assert.equal(matchesQuery({}, 'person working laptop'), false);
});

test('sin claves avisa en vez de fallar', async () => {
  const out = await fetchStockReelClip({}, { env: {} });
  assert.ok(out.error);
});

test('consultas por nicho y clips usados', () => {
  assert.ok(videoQueriesForNiche('trading forex').some(q => /market|trader/.test(q)));
  assert.equal(usedStockReelIds({ autoContentConfig: { stockReelIds: ['a'] }, uploads: [{ groupId: STOCK_REEL_GROUP.id, stockId: 'b' }] }).size, 2);
});
