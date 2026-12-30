import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { adConfigOf, sanitizeAdConfig, fallbackAdIdea, writeAdIdea } from '../ad-reel-writer.mjs';
import { planAdReels, pendingAdMaterial, mountAdReelsRoutes } from '../routes/ad-reels-routes.mjs';
import { createContentQueue } from '../content-queue.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'adreels-'));

test('adConfigOf y sanitizeAdConfig', () => {
  const d = adConfigOf({});
  assert.equal(d.enabled, false);
  assert.equal(d.auto, true);
  const prev = { enabled: true, brief: 'Vendemos café', cta: 'Escribinos', auto: false };
  const s = sanitizeAdConfig({ brief: 'x'.repeat(900), cta: 'y'.repeat(300) }, prev);
  assert.equal(s.enabled, true);
  assert.equal(s.auto, false);
  assert.equal(s.brief.length, 600);
  assert.equal(s.cta.length, 90);
  const keep = sanitizeAdConfig({ enabled: false }, prev);
  assert.equal(keep.enabled, false);
  assert.equal(keep.brief, 'Vendemos café');
  assert.equal(keep.cta, 'Escribinos');
  assert.equal(keep.auto, false);
});

test('fallbackAdIdea es publicitario y usa el cta', () => {
  const a = fallbackAdIdea({ businessName: 'Luna', adReels: { cta: 'Reservá hoy' } });
  assert.equal(a.pillar, 'publicitario');
  assert.equal(a.cta, 'Reservá hoy');
  assert.ok(a.caption.includes('Reservá hoy'));
  assert.equal(fallbackAdIdea({ businessName: 'Luna' }).pillar, 'publicitario');
});

test('writeAdIdea valida la respuesta de la IA', async () => {
  const client = { businessName: 'Luna', niche: 'Café', adReels: { enabled: true, brief: 'Café de especialidad', cta: 'Escribinos' } };
  const good = { gancho: 'Tu café merece más', beneficio: 'Granos tostados a diario', cta: 'Pedí el tuyo', descripcion: 'Probalo hoy', hashtags: '#cafe' };
  const ok = await writeAdIdea(client, { llm: async () => ({ json: good }) });
  assert.equal(ok.hook, 'Tu café merece más');
  assert.equal(ok.caption, 'Probalo hoy');
  assert.equal(ok.pillar, 'publicitario');

  const bad = { ...good, beneficio: 'Todo a $9999 hoy' };
  const fb = await writeAdIdea(client, { llm: async () => ({ json: bad }) });
  assert.notEqual(fb.hook, 'Tu café merece más');
  assert.equal(fb.pillar, 'publicitario');

  const withBrief = { ...client, adReels: { ...client.adReels, brief: 'Café a $9999 la bolsa' } };
  const acc = await writeAdIdea(withBrief, { llm: async () => ({ json: bad }) });
  assert.equal(acc.hook, 'Tu café merece más');

  const thrown = await writeAdIdea(client, { llm: async () => { throw new Error('sin cupo'); } });
  assert.equal(thrown.pillar, 'publicitario');
  assert.notEqual(thrown.hook, 'Tu café merece más');

  const long = await writeAdIdea(client, { llm: async () => ({ json: { ...good, gancho: 'uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece' } }) });
  assert.ok(!long.hook.startsWith('uno dos'));
});

const up = (id, type, extra = {}) => ({ id, type, purpose: 'ads', targetFormat: 'reel', filename: id, url: `/media/${id}`, uploadedAt: new Date().toISOString(), ...extra });

test('planAdReels arma tandas', () => {
  const mat = [up('v1', 'video'), up('v2', 'video'), ...['p1', 'p2', 'p3', 'p4'].map(i => up(i, 'image'))];
  const plan = planAdReels(mat);
  assert.equal(plan.length, 4);
  assert.equal(plan.filter(r => r.sources[0].type === 'video').length, 2);
  const photoReels = plan.filter(r => r.sources[0].type === 'image').map(r => r.sources.length).sort();
  assert.deepEqual(photoReels, [1, 3]);

  const withStory = planAdReels([up('p1', 'image'), up('p2', 'image'), up('s1', 'image', { targetFormat: 'story' })]);
  assert.equal(withStory.length, 2);
  const story = withStory.find(r => r.kind === 'story');
  assert.deepEqual(story.sources.map(s => s.id), ['s1']);

  assert.ok(planAdReels([up('s1', 'image', { targetFormat: 'story' })], { kind: 'reel' }).every(r => r.kind === 'reel'));
  assert.equal(planAdReels(mat, { max: 2 }).length, 2);
});

test('pendingAdMaterial filtra', () => {
  const client = { uploads: [
    up('a', 'video'), up('b', 'video', { purpose: 'organic' }), up('c', 'video', { status: 'trashed' }),
    up('d', 'video', { adClipOf: 'x' }), up('e', 'video', { adQueuedAt: 'now' })
  ] };
  assert.deepEqual(pendingAdMaterial(client).map(u => u.id), ['a']);
  assert.deepEqual(pendingAdMaterial(client, ['e']).map(u => u.id), ['e']);
});

async function setup(extra = {}) {
  const dir = tmp();
  const jpg = path.join(dir, 'a.jpg');
  fs.writeFileSync(jpg, 'jpg');
  const db = { clients: [{ id: 'c1', businessName: 'Luna', token: 'tok1', uploads: [], posts: [] }] };
  const calls = [];
  const contentQueue = { enqueue(x) { calls.push(x); return { id: 'q' + calls.length }; }, list() { return []; } };
  const app = express();
  app.use(express.json());
  const opts = {
    contentQueue, readDB: () => db, updateDB: fn => fn(db),
    localCopyOfMedia: async () => ({ file: jpg, temp: false }),
    runFfmpeg: async (bin, args) => fs.writeFileSync(args.at(-1), 'clip'),
    saveRaw: (clientId, name, buf) => ({ filename: name, url: '/media/' + name, sizeBytes: buf.length }),
    writeIdea: async (c, { index }) => ({ hook: 'h' + index, pillar: 'publicitario' }),
    workRoot: path.join(dir, 'work'), autoEveryMs: 0,
    getClientTokenFromReq: req => req.headers['x-token'], ...extra
  };
  const routes = mountAdReelsRoutes(app, opts);
  const server = await new Promise(r => { const s = app.listen(0, () => r(s)); });
  const url = `http://127.0.0.1:${server.address().port}`;
  return { db, calls, app, routes, server, url, opts };
}
const j = (url, method = 'GET', body, headers = {}) => fetch(url, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined })
  .then(async r => ({ status: r.status, body: await r.json() }));

test('rutas de reels publicitarios', async () => {
  const { db, calls, server, url } = await setup();
  try {
    const base = `${url}/api/agency/admin/clients/c1/ad-reels`;
    assert.equal((await j(`${url}/api/agency/admin/clients/nope/ad-reels`)).status, 404);
    db.clients[0].uploads.push(up('v1', 'video'), up('p1', 'image'), up('p2', 'image'), up('p3', 'image'));

    assert.equal((await j(`${base}/produce`, 'POST', {})).status, 400);

    const put = await j(base, 'PUT', { enabled: true, brief: 'Café' });
    assert.equal(put.status, 200);
    assert.equal(put.body.config.enabled, true);

    const r = await j(`${base}/produce`, 'POST', {});
    assert.equal(r.status, 202);
    assert.equal(r.body.reels, 2);
    assert.equal(calls.length, 4);
    assert.ok(calls.every(c => c.adReel === true && c.force === true));
    assert.ok(calls[0].idea);
    assert.deepEqual(calls.slice(1).map(c => !!c.idea), [true, false, false]);

    const ups = db.clients[0].uploads;
    const clips = ups.filter(u => u.adClipOf);
    assert.equal(clips.length, 3);
    assert.ok(clips.every(c => c.purpose === 'ads' && c.groupId === clips[0].groupId));
    assert.deepEqual(clips.map(c => c.clipIndex).sort(), [0, 1, 2]);
    for (const id of ['v1', 'p1', 'p2', 'p3']) assert.ok(ups.find(u => u.id === id).adQueuedAt, id);

    assert.equal((await j(`${base}/produce`, 'POST', {})).status, 400);

    db.clients[0].posts.push({ id: 'post1', pillar: 'publicitario', type: 'reel', status: 'pending' }, { id: 'post2', pillar: 'otro' });
    const sum = await j(base);
    assert.equal(sum.body.material.length, 4);
    assert.ok(sum.body.material.every(m => !clips.some(c => c.id === m.id)));
    assert.deepEqual(sum.body.produced.map(p => p.id), ['post1']);

    assert.equal((await j(`${url}/api/agency/client/ad-reels`, 'GET', null, { 'x-token': 'bad' })).status, 401);
    const portal = await j(`${url}/api/agency/client/ad-reels`, 'GET', null, { 'x-token': 'tok1' });
    assert.equal(portal.status, 200);
    assert.equal(portal.body.enabled, true);
  } finally { server.close(); }
});

test('autoTick espera a que termine la subida', async () => {
  const { db, calls, server, routes, opts } = await setup();
  try {
    db.clients[0].adReels = { enabled: true, auto: true };
    db.clients[0].uploads.push(up('v1', 'video'));
    await routes.autoTick();
    assert.equal(calls.length, 0);
    const app2 = express();
    const r2 = mountAdReelsRoutes(app2, { ...opts, settleMs: 0 });
    await r2.autoTick();
    assert.equal(calls.length, 1);
  } finally { server.close(); }
});

test('content-queue guarda adReel solo cuando corresponde', () => {
  const q = createContentQueue(path.join(tmp(), 'q.json'));
  const a = q.enqueue({ clientId: 'c', uploadId: 'u1', adReel: true });
  assert.equal(a.adReel, true);
  const b = q.enqueue({ clientId: 'c', uploadId: 'u2' });
  assert.equal('adReel' in b, false);
});
