import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  nicheKey, normalizeConfig, mentionsIn, scoreInstagramMedia, isViral, emptyNiche, pickAccounts,
  learnFromRun, applyFeedback, mergeItems, huntNiche, createViralStore, dailyDue
} from '../viral-hunter.mjs';
import { viralIdeaFromScript, pickFreeVideo } from '../viral-hunter-routes.mjs';

const NOW = Date.parse('2026-12-23T12:00:00Z');
const iso = d => new Date(NOW - d * 86_400_000).toISOString();
const media = (id, likes, comments, days, extra = {}) => ({ id, like_count: likes, comments_count: comments, timestamp: iso(days), permalink: `https://www.instagram.com/p/${id}/`, media_type: 'VIDEO', media_product_type: 'REELS', ...extra });

test('nicheKey y normalizeConfig limpian entradas', () => {
  assert.equal(nicheKey('Estética & Belleza'), 'estetica-belleza');
  const c = normalizeConfig({ accounts: '@Uno, https://instagram.com/dos/?x=1, uno, !!', hashtags: '#Belleza, #belleza , #uñas', keywords: ['  rutina de skincare '] });
  assert.deepEqual(c.accounts, ['uno', 'dos']);
  assert.deepEqual(c.hashtags, ['belleza', 'unas']);
  assert.deepEqual(c.keywords, ['rutina de skincare']);
  assert.equal(c.youtube, true);
});

test('mentionsIn saca @cuentas sin emails', () => {
  assert.deepEqual(mentionsIn('Gracias @ana.make y @Pepe_1, escribí a hola@mail.com'), ['ana.make', 'pepe_1']);
});

test('scoreInstagramMedia detecta outliers de la cuenta', () => {
  const rows = scoreInstagramMedia([
    media('a', 100, 5, 2), media('b', 110, 4, 5), media('c', 90, 6, 9), media('d', 2000, 150, 1),
    media('e', 95, 2, 30, { media_type: 'IMAGE', media_product_type: 'FEED', media_url: 'https://x/img.jpg' })
  ], { username: 'cuenta', followers: 10_000, source: 'cuenta', now: NOW });
  const d = rows.find(r => r.url.includes('/d/'));
  const e = rows.find(r => r.url.includes('/e/'));
  assert.equal(d.kind, 'reel');
  assert.equal(e.kind, 'post');
  assert.equal(e.thumbnail, 'https://x/img.jpg');
  assert.ok(d.outlier >= 10);
  assert.ok(isViral(d));
  assert.ok(!isViral(rows.find(r => r.url.includes('/a/'))));
  assert.ok(d.viralScore > rows.find(r => r.url.includes('/a/')).viralScore);
});

test('aprendizaje: pesos, candidatas promovidas y feedback', () => {
  const e = emptyNiche('fitness');
  e.config.accounts = ['buena', 'mala', 'noprof'];
  e.candidates = ['nueva'];
  learnFromRun(e, { buena: { virals: 3 }, mala: { virals: 0 }, noprof: { virals: 0, error: 'no-profesional' }, nueva: { virals: 1 } });
  assert.ok(e.weights.buena > 1.5);
  assert.ok(e.weights.mala < 1);
  assert.equal(e.weights.noprof, 0);
  assert.ok(e.config.accounts.includes('nueva'));
  assert.ok(!e.candidates.includes('nueva'));
  assert.ok(!pickAccounts(e).includes('noprof'));
  assert.equal(pickAccounts(e)[0], 'buena');

  e.items = [{ id: 'x', account: 'mala', viralScore: 50 }];
  const before = e.weights.mala;
  assert.ok(applyFeedback(e, 'x', 'create'));
  assert.ok(e.weights.mala > before);
  assert.ok(applyFeedback(e, 'x', 'hide'));
  assert.equal(e.items.length, 0);
  assert.deepEqual(e.hidden, ['x']);
  assert.equal(applyFeedback(e, 'nope', 'hide'), false);
});

test('mergeItems: sin repetidos, sin ocultos, sin viejos, conserva feedback', () => {
  const prev = [{ id: 'a', viralScore: 40, foundAt: iso(1), feedback: 'extract' }, { id: 'old', viralScore: 90, foundAt: iso(30) }];
  const out = mergeItems(prev, [{ id: 'a', viralScore: 60 }, { id: 'b', viralScore: 70 }, { id: 'h', viralScore: 99 }], ['h'], NOW);
  assert.deepEqual(out.map(i => i.id), ['b', 'a']);
  assert.equal(out[1].feedback, 'extract');
  assert.equal(out[1].viralScore, 60);
});

test('huntNiche usa Meta y YouTube, salta hashtags sin permiso y aprende menciones', async () => {
  const e = emptyNiche('Recetas');
  e.config = normalizeConfig({ accounts: ['chef'], hashtags: ['recetas'], keywords: ['receta facil'] });
  const fetchImpl = async (url) => {
    const u = String(url);
    if (u.includes('ig_hashtag_search')) return { ok: false, status: 400, json: async () => ({ error: { code: 10, message: 'Requires Instagram Public Content Access' } }) };
    return { ok: true, status: 200, json: async () => ({ business_discovery: { username: 'chef', followers_count: 5000, media: { data: [
      media('1', 50, 2, 3), media('2', 60, 1, 4), media('3', 55, 3, 6), media('4', 3000, 200, 1, { caption: 'Con @otrochef' })
    ] } } }) };
  };
  const searchViralVideos = async () => ({ videos: [{ id: 'yt1', url: 'https://youtube.com/shorts/yt1', title: 'Receta viral', views: 2e6, viralScore: 70, platform: 'youtube' }] });
  await huntNiche(e, { discovery: { token: 't', igBusinessId: '1' }, fetchImpl, searchViralVideos, now: NOW });
  assert.ok(e.items.some(i => i.url.includes('/p/4/')));
  assert.ok(e.items.some(i => i.id === 'yt_yt1'));
  assert.equal(e.sources.hashtagsBlocked, true);
  assert.ok(e.candidates.includes('otrochef'));
  assert.ok(e.weights.chef > 1);
  assert.ok(e.lastRunAt);
});

test('huntNiche sin Meta avisa y sigue con YouTube; semilla IA una sola vez', async () => {
  const e = emptyNiche('jardinería');
  let calls = 0;
  const geminiJson = async () => { calls++; return { data: { accounts: ['@jardin.pro'], hashtags: ['#jardin'], keywords: ['huerta en casa'] } }; };
  await huntNiche(e, { discovery: null, geminiJson, apiKey: 'k', searchViralVideos: async () => ({ videos: [] }), now: NOW });
  assert.equal(calls, 1);
  assert.deepEqual(e.config.accounts, ['jardin.pro']);
  assert.match(e.lastError, /Meta/);
  await huntNiche(e, { discovery: null, geminiJson, apiKey: 'k', searchViralVideos: async () => ({ videos: [] }), now: NOW });
  assert.equal(calls, 1);
});

test('store guarda por nicho y dailyDue corre una vez por día desde las 7', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vh-')), 'virales.json');
  const s = createViralStore(file);
  const e = s.get('Moda');
  e.items = [{ id: 'z', viralScore: 1 }];
  s.save(e);
  assert.equal(s.get('moda').items.length, 1);
  assert.equal(s.get(''), null);
  assert.equal(dailyDue(null, new Date(2026, 11, 23, 6)), false);
  assert.equal(dailyDue(null, new Date(2026, 11, 23, 8)), true);
  assert.equal(dailyDue(new Date(2026, 11, 23, 7).toISOString(), new Date(2026, 11, 23, 20)), false);
  assert.equal(dailyDue(new Date(2026, 11, 22, 7).toISOString(), new Date(2026, 11, 23, 8)), true);
});

test('viralIdeaFromScript y pickFreeVideo', () => {
  assert.equal(viralIdeaFromScript({ hook: '' }), null);
  const idea = viralIdeaFromScript({ hook: 'Gancho', reveal: 'Final', description: 'Texto', hashtags: '#a' });
  assert.equal(idea.viral, true);
  assert.equal(idea.caption, 'Texto');
  assert.equal(idea.delivery, 'Final');
  const client = { uploads: [
    { id: 'u1', type: 'video', status: 'pending', uploadedAt: '2026-12-01' },
    { id: 'u2', type: 'video', status: 'pending', uploadedAt: '2026-12-20' },
    { id: 'u3', type: 'video', status: 'used', uploadedAt: '2026-12-22' },
    { id: 'u4', type: 'video', status: 'pending', uploadedAt: '2026-12-21', category: 'avatar' },
    { id: 'u5', type: 'image', status: 'pending', uploadedAt: '2026-12-23' }
  ] };
  const isMaterial = up => up.category === 'avatar';
  assert.equal(pickFreeVideo(client, { isMaterial }).id, 'u2');
  assert.equal(pickFreeVideo(client, { isMaterial, isReserved: id => id === 'u2' }).id, 'u1');
  assert.equal(pickFreeVideo({ uploads: [] }), null);
});

test('mergeConcurrent no pisa lo que se guardó durante la corrida', async () => {
  const { mergeConcurrent } = await import('../viral-hunter-routes.mjs');
  const ran = { config: { accounts: ['a'] }, weights: { a: 2 }, hidden: [], items: [{ id: '1' }, { id: '2' }] };
  const startCfg = JSON.stringify(ran.config);
  const latest = { config: { accounts: ['a', 'b'] }, weights: { a: 1, b: 1.5 }, hidden: ['2'], items: [{ id: '1', feedback: 'extract' }] };
  const out = mergeConcurrent(ran, latest, startCfg);
  assert.deepEqual(out.config.accounts, ['a', 'b']);
  assert.equal(out.weights.a, 2);
  assert.equal(out.weights.b, 1.5);
  assert.deepEqual(out.items.map(i => i.id), ['1']);
  assert.equal(out.items[0].feedback, 'extract');
});

test('renovación semanal: protege lo manual y lo que rinde, saca lo que no sirve, no repite lo borrado', async () => {
  const { refreshDue, applyRefresh, refreshPrompt } = await import('../viral-hunter.mjs');
  const e = emptyNiche('café');
  e.config = normalizeConfig({ accounts: ['top', 'muerta', 'mia', 'meh'], hashtags: ['cafe', 'barista'], keywords: ['latte art'] });
  e.weights = { top: 3, muerta: 0.1, mia: 0.1, meh: 1 };
  e.manual = { accounts: ['mia'], hashtags: ['barista'], keywords: [] };
  e.dropped = ['vieja'];
  assert.equal(refreshDue(e, NOW), true);
  assert.match(refreshPrompt(e), /MEJOR rinden.*top/);
  const r = applyRefresh(e, { accounts: ['@nueva', 'vieja', 'top'], drop: ['meh', 'top'], hashtags: ['#espresso'], keywords: ['cafe de especialidad'] }, NOW);
  assert.deepEqual(r.added, ['nueva']);
  assert.deepEqual(r.removed.sort(), ['meh', 'muerta']);
  assert.deepEqual(e.config.accounts, ['top', 'mia', 'nueva']);
  assert.deepEqual(e.config.hashtags, ['barista', 'espresso']);
  assert.deepEqual(e.config.keywords, ['cafe de especialidad']);
  assert.ok(e.dropped.includes('muerta'));
  assert.equal(refreshDue(e, NOW + 86_400_000), false);
  assert.equal(refreshDue(e, NOW + 8 * 86_400_000), true);
});

test('huntNiche renueva con IA cuando pasó una semana o se fuerza', async () => {
  const e = emptyNiche('yoga');
  e.config = normalizeConfig({ accounts: ['a'], hashtags: ['yoga'] });
  e.seeded = true;
  e.refsRefreshedAt = iso(2);
  let calls = 0;
  const geminiJson = async () => { calls++; return { data: { accounts: ['yoga.pro'], hashtags: ['yogaencasa'], keywords: ['yoga facil'] } }; };
  const deps = { discovery: null, geminiJson, apiKey: 'k', searchViralVideos: async () => ({ videos: [] }), now: NOW };
  await huntNiche(e, deps);
  assert.equal(calls, 0);
  await huntNiche(e, { ...deps, forceRefresh: true });
  assert.equal(calls, 1);
  assert.ok(e.config.accounts.includes('yoga.pro'));
  e.refsRefreshedAt = iso(8);
  await huntNiche(e, deps);
  assert.equal(calls, 2);
});
