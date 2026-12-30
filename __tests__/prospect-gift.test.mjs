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

test('rutas: genera, sirve el video, anota pasos y no pisa lo escrito a mano', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gift-'));
  const src = path.join(root, 'src.mp4');
  fs.writeFileSync(src, 'video');
  const db = { settings: {}, agencyProspects: [
    { username: 'cafe', fullName: 'Café', status: 'new', score: 90, message: 'auto' },
    { username: 'mano', fullName: 'Mano', status: 'new', score: 40, message: 'mi texto', messageEdited: true },
    { username: 'falla', fullName: 'Falla', status: 'new', score: 10 }
  ] };
  let boom = false, renders = 0;
  const app = express();
  app.use(express.json({ limit: '20mb' }));
  mountProspectGiftRoutes(app, {
    renderSceneReelMp4: async () => { if (boom) throw new Error('ffmpeg roto'); renders++; await new Promise(r => setTimeout(r, 15)); return { filePath: src }; },
    giftsDir: root, readDB: () => structuredClone(db), updateDB: fn => fn(db), fetchPhotos: async () => []
  });
  const server = app.listen(0);
  t.after(() => { server.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}/api/agency/admin`;
  const post = (p, body = {}, method = 'POST') => fetch(base + p, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const work = async () => (await fetch(`${base}/agency-prospects-work`)).json();
  const idle = async () => Object.values((await work()).jobs).every(j => j.state === 'error');

  assert.equal((await post('/agency-prospects/nadie/gift')).status, 404);
  assert.equal((await post('/agency-prospects/cafe/gift', { photos: ['http://x/a.jpg'] })).status, 400);
  assert.equal((await post('/agency-prospects/cafe/gift', { photos: Array(7).fill(PX) })).status, 400);

  assert.equal((await post('/agency-prospects/cafe/gift', { photos: [PX] })).status, 202);
  assert.equal((await post('/agency-prospects/cafe/gift')).status, 409);
  await post('/agency-prospects/mano/gift');
  await tick(idle);
  assert.equal(renders, 6);
  const [cafe, mano, falla] = db.agencyProspects;
  assert.equal(cafe.gift.reels.length, 3);
  assert.match(cafe.message, /3 reels/);
  assert.equal(mano.message, 'mi texto');
  assert.equal(await (await fetch(`${base}/agency-prospects/cafe/gift/${cafe.gift.reels[0].file}`)).text(), 'video');
  assert.equal((await fetch(`${base}/agency-prospects/cafe/gift/${encodeURIComponent('../src.mp4')}`)).status, 404);

  // Rehacer: quedan solo los nuevos
  await post('/agency-prospects/cafe/gift');
  await tick(idle);
  assert.deepEqual(fs.readdirSync(giftDir('cafe', root)).sort(), cafe.gift.reels.map(r => r.file).sort());

  boom = true;
  await post('/agency-prospects/falla/gift');
  await tick(async () => (await work()).jobs.falla?.state === 'error');
  assert.match((await work()).jobs.falla.error, /ffmpeg/);
  assert.equal(falla.gift, undefined);

  await post('/agency-prospects-sender', { name: 'Ana <b>' }, 'PUT');
  assert.match(cafe.message, /Ana b/);
  assert.equal(mano.message, 'mi texto');
  await post('/agency-prospects/cafe/event', { event: 'delivered' });
  assert.equal(cafe.status, 'replied');
  assert.ok(cafe.giftDeliveredAt);
  assert.equal((await post('/agency-prospects/cafe/event', { event: 'x' })).status, 400);
});

test('sin motor de video avisa en vez de fallar', async t => {
  const app = express();
  app.use(express.json());
  mountProspectGiftRoutes(app, { readDB: () => ({ agencyProspects: [{ username: 'a', status: 'new', score: 99 }] }), updateDB: () => {} });
  const server = app.listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}/api/agency/admin`;
  assert.equal((await fetch(`${base}/agency-prospects/a/gift`, { method: 'POST' })).status, 503);
  assert.equal((await (await fetch(`${base}/agency-prospects-work`)).json()).engineReady, false);
});
