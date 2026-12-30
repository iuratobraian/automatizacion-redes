import test from 'node:test';
import assert from 'node:assert/strict';
import { aiCarouselsDoneToday, wantsLocalCarousel, buildStockCarouselFolder, localCarouselsToday } from '../local-carousel-factory.mjs';
import { findPendingCarouselFolders } from '../carousel-director.mjs';

const today = '2026-12-29';
const base = { autoContentConfig: { autoChatgptCarousels: true, productionMode: 'factory_full' } };

test('la IA de navegador está agotada solo si los dos proveedores llegaron al tope o están bloqueados', () => {
  const c = (counts, extra = {}) => ({ autoContentConfig: { ...base.autoContentConfig, dailyAiCarouselCounts: { date: today, ...counts }, ...extra } });
  assert.equal(aiCarouselsDoneToday(c({ chatgpt: 3, meta: 10 }), { today, target: 10, chatgptAuto: true }), false);
  // ChatGPT apagado en automático: alcanza con que Meta AI termine
  assert.equal(aiCarouselsDoneToday(c({ chatgpt: 0, meta: 10 }), { today, target: 10 }), true);
  assert.equal(aiCarouselsDoneToday(c({ chatgpt: 0, meta: 4 }), { today, target: 10 }), false);
  assert.equal(aiCarouselsDoneToday(c({ chatgpt: 10, meta: 2, metaBlockedDate: today }), { today, target: 10 }), true);
  assert.equal(aiCarouselsDoneToday(c({ chatgptBlockedDate: today }, { metaBlockedUntil: '2026-12-30T03:00:00Z' }), { today, target: 10, now: Date.parse('2026-12-29T15:00:00Z') }), true);
  // De otro día no cuenta
  assert.equal(aiCarouselsDoneToday({ autoContentConfig: { ...base.autoContentConfig, dailyAiCarouselCounts: { date: '2026-12-28', chatgpt: 10, meta: 10 } } }, { today, target: 10, chatgptAuto: true }), false);
});

test('carrusel local: respeta el tope diario y solo cuentas en modo fábrica', () => {
  const done = { date: today, chatgptBlockedDate: today, metaBlockedDate: today };
  const c = { autoContentConfig: { ...base.autoContentConfig, dailyAiCarouselCounts: done, localCarouselDate: today, localCarouselCount: 2 } };
  assert.equal(localCarouselsToday(c, today), 2);
  assert.equal(wantsLocalCarousel(c, { today, perDay: 4 }), true);
  assert.equal(wantsLocalCarousel(c, { today, perDay: 2 }), false);
  assert.equal(wantsLocalCarousel({ autoContentConfig: { dailyAiCarouselCounts: done } }, { today }), false);
  assert.equal(wantsLocalCarousel({ ...c, archived: true }, { today }), false);
});

test('arma una carpeta de stock sin repetir fotos y la reconoce el director de carruseles', async () => {
  const fake = async () => ({ ok: true, items: [
    { id: 'pexels-1', url: 'https://img/1.jpg', width: 1080, height: 1350, tags: 'office desk' },
    { id: 'pexels-2', url: 'https://img/2.jpg', width: 2000, height: 1000, tags: 'office desk' }, // apaisada: fuera
    { id: 'pexels-3', url: 'https://img/3.jpg', width: 1080, height: 1920, tags: 'workspace' },
    { id: 'pexels-4', url: 'https://img/4.jpg', width: 1080, height: 1920, tags: 'workspace' },
    { id: 'pexels-5', url: 'https://img/5.jpg', width: 1080, height: 1920, tags: 'workspace' }
  ] });
  const client = { niche: 'marketing', uploads: [{ id: 'u', stockId: 'pexels-4' }], posts: [] };
  const { items, groupId } = await buildStockCarouselFolder(client, { style: 'fotos', count: 5, env: { PEXELS_API_KEY: 'x' }, searchStockFn: fake, cloudflareFn: null, now: 1 });
  const ids = items.map(i => i.stockId);
  assert.ok(!ids.includes('pexels-2'));
  assert.ok(!ids.includes('pexels-4'));
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(items.length >= 2);
  const folders = findPendingCarouselFolders({ uploads: items, posts: [] }, { onlyGroupId: groupId, excludeAiFolders: true });
  assert.equal(folders.length, 1);
  assert.equal(folders[0].items.length, items.length);
});

test('usa Cloudflare primero: 4 imágenes, una por ángulo', async () => {
  const prompts = [];
  const cf = async ({ prompt, format }) => { prompts.push(prompt); assert.equal(format, 'carousel'); return { ok: true, item: { id: String(prompts.length), url: `/media/generated/cloudflare/x${prompts.length}.jpg`, model: 'flux' } }; };
  const { items, source } = await buildStockCarouselFolder({ id: 'c', niche: 'marketing' }, { style: 'fotos', env: { CLOUDFLARE_ACCOUNT_ID: 'a', CLOUDFLARE_API_TOKEN: 'b' }, cloudflareFn: cf, now: 2 });
  assert.equal(source, 'cloudflare');
  assert.equal(items.length, 4);
  assert.equal(new Set(prompts).size, 4);
  assert.ok(items.every(i => i.provider.startsWith('cloudflare')));
});

test('si Cloudflare falla, cae al stock', async () => {
  const fake = async () => ({ ok: true, items: [1, 2, 3, 4].map(n => ({ id: `pexels-${n}`, url: `https://img/${n}.jpg`, width: 1080, height: 1920, tags: 'workspace' })) });
  const { source, items } = await buildStockCarouselFolder({ niche: 'marketing' }, { style: 'fotos', env: { CLOUDFLARE_ACCOUNT_ID: 'a', CLOUDFLARE_API_TOKEN: 'b', PEXELS_API_KEY: 'x' }, cloudflareFn: async () => ({ ok: false }), searchStockFn: fake, now: 3 });
  assert.equal(source, 'stock');
  assert.ok(items.length >= 3);
});

test('sin claves de stock no arma nada', async () => {
  const { items } = await buildStockCarouselFolder({ niche: 'x' }, { style: 'fotos', env: {}, cloudflareFn: null, searchStockFn: async () => ({ ok: true, items: [] }) });
  assert.equal(items.length, 0);
});
