import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { buildGiftPlan, giftMessages } from '../prospect-gift.mjs';
import { buildOutreachMessage } from '../prospect-messages.mjs';
import { giftDir, mountProspectGiftRoutes } from '../routes/prospect-gift-routes.mjs';

const PX = 'data:image/png;base64,iVBORw0KGgo=';
const tick = async (cond) => { for (let i = 0; i < 100 && !(await cond()); i++) await new Promise(r => setTimeout(r, 10)); };

test('tres reels distintos, en el idioma del negocio', () => {
  const ar = buildGiftPlan({ username: 'cafe', fullName: 'Café Luna', niche: 'Cafeterías', country: 'AR' }, { photos: [PX] });
  const br = buildGiftPlan({ username: 'ana', fullName: 'Ana', niche: 'Uñas', country: 'BR' });
  assert.equal(ar.reels.length, 3);
  assert.equal(new Set(ar.reels.map(r => r.caption)).size, 3);
  assert.ok(ar.photosUsed >= 1);
  assert.equal(br.lang, 'pt');
  assert.equal(br.photosUsed, 0);
});

test('el mensaje habla del regalo solo si existe, y firma con el nombre configurado', () => {
  const p = { username: 'cafe', fullName: 'Café Luna', country: 'AR' };
  const sin = buildOutreachMessage(p, 'Agencia', { senderName: 'Ana' });
  assert.doesNotMatch(sin, /3 reels para/i);
  const con = buildOutreachMessage({ ...p, gift: { reels: [{}, {}, {}] } }, 'Agencia', { senderName: 'Ana' });
  assert.match(con, /Ana/);
  assert.match(con, /3 reels/);
  assert.doesNotMatch(JSON.stringify(giftMessages({ ...p, gift: { reels: [{}, {}] } }, { senderName: 'Ana' })), /\b3 reels|undefined|\{\w+\}/);
});

const goodPlan = () => ({
  source: 'ia', lang: 'es', nicheKey: 'cafe', digest: {},
  diagnosis: { summary: 's', problems: [{ problem: 'Bio sin llamado', evidence: 'e', solution: 'Sumar un llamado' }] },
  reels: [0, 1, 2].map(i => ({ title: `Reel ${i + 1}`, angle: `angulo ${i}`, hook: `Gancho ${i}`, caption: `Caption ${i}` }))
});

async function setup(t, { runJobImpl, runner } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gift-'));
  const runnerFile = path.join(root, 'runner.mjs');
  fs.writeFileSync(runnerFile, '//');
  const casesPath = path.join(root, 'cases.json');
  const academyPath = path.join(root, 'academy.json');
  const giftsDir = path.join(root, 'gifts');
  const db = { settings: {}, agencyProspects: [
    { username: 'cafe', fullName: 'Café', status: 'new', score: 90, message: 'auto' },
    { username: 'mano', fullName: 'Mano', status: 'new', score: 40, message: 'mi texto', messageEdited: true },
    { username: 'falla', fullName: 'Falla', status: 'new', score: 10 }
  ] };
  const app = express();
  app.use(express.json({ limit: '20mb' }));
  const server = await new Promise(r => { const s = app.listen(0, () => r(s)); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  t.after(() => { server.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const defaultRun = async jobFile => {
    const job = JSON.parse(fs.readFileSync(jobFile, 'utf8'));
    for (const v of job.videos.filter(x => x.clipIndex === 0)) {
      const g = await fetch(v.url);
      assert.equal(g.status, 200);
      await g.arrayBuffer();
      const r = await fetch(job.saveUrl, { method: 'POST', headers: { 'Content-Type': 'video/mp4', 'X-Source-Upload-Id': v.id, 'X-Caption': encodeURIComponent('texto') }, body: Buffer.alloc(2000, 1) });
      assert.equal(r.status, 200);
    }
    return { code: 0, saved: [], lastError: '' };
  };
  mountProspectGiftRoutes(app, {
    giftsDir, casesPath, academyPath, readDB: () => structuredClone(db), updateDB: fn => fn(db),
    runner: runner ?? runnerFile, issueToken: () => 't', baseUrl: origin, fetchPhotos: async () => [],
    scrapeAccount: async () => ({ visiblePosts: [], bio: 'bio' }), planner: async () => goodPlan(),
    buildClips: async (_p, dir) => {
      const names = ['r0c0.mp4', 'r1c0.mp4', 'r2c0.mp4'];
      for (const n of names) fs.writeFileSync(path.join(dir, n), 'clip');
      return names.map(n => [n]);
    },
    ffmpegPath: '', runJob: runJobImpl || defaultRun
  });
  const base = `${origin}/api/agency/admin`;
  const post = (p, body = {}, method = 'POST') => fetch(base + p, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const work = async () => (await fetch(`${base}/agency-prospects-work`)).json();
  const finished = u => async () => { const j = (await work()).jobs[u]; return !j || j.state === 'error'; };
  return { root, db, base, origin, post, work, finished, casesPath, academyPath, giftsDir };
}

test('rutas: reels de prueba se generan, se sirven, no pisan lo escrito a mano y aprenden del caso', async t => {
  const c = await setup(t);
  const { db, base, post, work, finished } = c;
  assert.equal((await post('/agency-prospects/nadie/gift')).status, 404);
  assert.equal((await post('/agency-prospects/cafe/gift', { photos: ['http://x/a.jpg'] })).status, 400);
  assert.equal((await post('/agency-prospects/cafe/gift', { photos: Array(7).fill(PX) })).status, 400);
  assert.equal((await work()).engineReady, true);

  assert.equal((await post('/agency-prospects/cafe/gift', { photos: [PX] })).status, 202);
  assert.equal((await post('/agency-prospects/cafe/gift')).status, 409);
  await post('/agency-prospects/mano/gift', { photos: [PX] });
  await tick(finished('cafe'));
  await tick(finished('mano'));
  const [cafe, mano] = db.agencyProspects;
  assert.equal(cafe.gift.reels.length, 3);
  assert.equal(cafe.gift.engine, 'fabrica');
  assert.equal(cafe.gift.diagnosis.problems.length, 1);
  const dir = giftDir('cafe', c.giftsDir);
  for (const r of cafe.gift.reels) assert.ok(fs.existsSync(path.join(dir, r.file)));
  assert.equal(fs.readdirSync(dir).some(f => f.startsWith('work-')), false);
  assert.match(cafe.message, /3 reels/);
  assert.equal(mano.gift.reels.length, 3);
  assert.equal(mano.message, 'mi texto');

  const file = cafe.gift.reels[0].file;
  const got = await fetch(`${base}/agency-prospects/cafe/gift/${file}`);
  assert.equal(got.status, 200);
  assert.deepEqual(Buffer.from(await got.arrayBuffer()), Buffer.alloc(2000, 1));
  assert.equal((await fetch(`${base}/agency-prospects/cafe/gift/${encodeURIComponent('../runner.mjs')}`)).status, 404);

  // la clave del guardado ya no existe
  const bad = await fetch(`${base}/agency-prospects/cafe/test-reels/save?k=${'a'.repeat(32)}`, { method: 'POST', headers: { 'X-Source-Upload-Id': 'r0c0' }, body: Buffer.alloc(2000) });
  assert.equal(bad.status, 404);

  const cases = JSON.parse(fs.readFileSync(c.casesPath, 'utf8')).cases;
  assert.ok(cases.some(x => x.username === 'cafe'));
  assert.equal((await post('/agency-prospects/cafe/event', { event: 'delivered' })).status, 200);
  assert.equal(cafe.status, 'replied');
  assert.equal(JSON.parse(fs.readFileSync(c.casesPath, 'utf8')).cases.find(x => x.username === 'cafe').outcome, 'replied');
  assert.match(fs.readFileSync(c.academyPath, 'utf8'), /Bio sin llamado/);
  assert.equal((await post('/agency-prospects/cafe/event', { event: 'x' })).status, 400);
});

test('rutas: guardado con clave incorrecta durante un trabajo da 404', async t => {
  let seen = null;
  const c = await setup(t, { runJobImpl: async jobFile => {
    const job = JSON.parse(fs.readFileSync(jobFile, 'utf8'));
    const k = new URL(job.saveUrl).searchParams.get('k');
    const wrong = job.saveUrl.replace(k, 'b'.repeat(32));
    seen = (await fetch(wrong, { method: 'POST', headers: { 'X-Source-Upload-Id': 'r0c0' }, body: Buffer.alloc(2000) })).status;
    return { code: 1, saved: [], lastError: 'boom' };
  } });
  await c.post('/agency-prospects/falla/gift', { photos: [PX] });
  await tick(async () => (await c.work()).jobs.falla?.state === 'error');
  assert.equal(seen, 404);
  assert.equal((await c.work()).jobs.falla.error, 'boom');
  assert.equal(c.db.agencyProspects[2].gift, undefined);
});

test('rutas: si la Fábrica falla el trabajo queda en error con su mensaje', async t => {
  const c = await setup(t, { runJobImpl: async () => ({ code: 1, saved: [], lastError: 'boom' }) });
  await c.post('/agency-prospects/falla/gift', { photos: [PX] });
  await tick(async () => (await c.work()).jobs.falla?.state === 'error');
  const j = (await c.work()).jobs.falla;
  assert.equal(j.state, 'error');
  assert.match(j.error, /boom/);
});

test('sin motor de video avisa en vez de fallar', async t => {
  const c = await setup(t, { runner: '' });
  assert.equal((await c.post('/agency-prospects/cafe/gift')).status, 503);
  assert.equal((await c.work()).engineReady, false);
});
