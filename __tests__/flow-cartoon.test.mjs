import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { parseBalance, parseCost, parseNumber, sliderSteps, normalizePlan, parseAgentCost, agentPrompt } from '../flow-video-bot.mjs';
import { creditSummary, defaultData, planFromStory, maskEmail, mountCartoonRoutes, createCartoonStore } from '../cartoon-routes.mjs';
import { normalizeStory, storyWriterPrompt } from '../cartoon-story-bot.mjs';

test('lee el saldo y el costo de Flow en español e inglés', () => {
  assert.deepEqual(parseBalance('Braian\nPRO\n1.050 puntos de Google Flow\nSe restablece el 15 ene a las 1:29'), { puntos: 1050, reset: '15 ene a las 1:29', plan: 'PRO' });
  assert.equal(parseBalance('ULTRA\n12,500 credits Google Flow').puntos, 12500);
  assert.equal(parseBalance('sin datos'), null);
  assert.equal(parseCost('La generación consumirá 24 puntos'), 24);
  assert.equal(parseCost('This will use 30 credits'), 30);
  assert.equal(parseCost(''), null);
  assert.equal(parseNumber('1.050'), 1050);
});

test('el deslizador de duración va de 3 s (0) a 15 s (12)', () => {
  assert.equal(sliderSteps(10), 7);
  assert.equal(sliderSteps(3), 0);
  assert.equal(sliderSteps(40), 12);
});

test('el plan valida clips, tope de 3 y URL de proyecto', () => {
  const p = normalizePlan({ clips: [{ prompt: 'a' }, { prompt: ' ' }], proyecto: 'https://evil.com/project/x' });
  assert.equal(p.clips.length, 1);
  assert.equal(p.clips[0].duracion, 10);
  assert.equal(p.proyecto, '');
  assert.throws(() => normalizePlan({ clips: [] }));
  assert.throws(() => normalizePlan({ clips: [1, 2, 3, 4].map(() => ({ prompt: 'x' })) }));
});

test('el guion de reel pide escenas de duración fija', () => {
  const t = storyWriterPrompt('un gato', { escenas: 3, duracion: 10 });
  assert.match(t, /Exactamente 3 escenas de 10 segundos/);
  assert.match(t, /"iluminacion"/);
});

test('resumen de puntos: usa el saldo real si lo hay, si no el consumo del mes', () => {
  const now = new Date('2026-12-20T12:00:00');
  const d = defaultData();
  d.consumo = [
    { at: new Date('2026-12-05').toISOString(), clientId: 'a', puntos: 30 },
    { at: new Date('2026-11-28').toISOString(), clientId: 'a', puntos: 30 },
    { at: new Date('2026-12-10').toISOString(), clientId: 'b', puntos: 24 }
  ];
  let s = creditSummary(d, now);
  assert.equal(s.usado, 54);
  assert.deepEqual(s.porCliente, { a: 30, b: 24 });
  d.saldo = { puntos: 700, reset: '15 ene' };
  s = creditSummary(d, now);
  assert.equal(s.usado, 300);
  assert.equal(s.pct, 30);
  assert.equal(s.clipsRestantes, 23);
});

test('plan desde historia: un prompt completo por escena', () => {
  const story = normalizeStory({ titulo: 'T', personajes: [{ nombre: 'Tito', descripcion: 'zorro' }], escenas: [{ accion: 'corre', plano: 'general', duracion: 10 }, { accion: 'salta', duracion: 10 }] });
  const plan = planFromStory(story, { maxPuntosClip: 35 });
  assert.equal(plan.clips.length, 2);
  assert.match(plan.clips[0].prompt, /Tito: zorro/);
  assert.match(plan.clips[0].prompt, /Plano: general/);
  assert.equal(plan.maxPuntosClip, 35);
  assert.equal(maskEmail('persona@gmail.com'), 'per…@gmail.com');
});

// ── Rutas con un app falso ──────────────────────────────────
function fakeApp() {
  const routes = {};
  const add = m => (p, ...h) => { routes[`${m} ${p}`] = h[h.length - 1]; };
  return { routes, get: add('GET'), put: add('PUT'), post: add('POST'), delete: add('DELETE') };
}
async function call(app, key, { params = {}, body = {} } = {}) {
  let status = 200, json;
  const res = { status(s) { status = s; return res; }, json(j) { json = j; return res; } };
  await app.routes[key]({ params, body, query: {} }, res);
  return { status, json };
}

test('cada cliente arranca deshabilitado y sin habilitar no se escribe ni se genera', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cartoon-'));
  const app = fakeApp();
  const spawned = [];
  mountCartoonRoutes(app, {
    readAgencyDB: () => ({ clients: [{ id: 'c1', niche: 'panadería' }] }), DATA_DIR: dir, log: () => {}, nicheOf: c => c.niche,
    geminiKey: () => '', spawnImpl: (...a) => { spawned.push(a); const ch = new EventEmitter(); ch.stdout = new EventEmitter(); ch.stderr = new EventEmitter(); setTimeout(() => ch.emit('close', 0), 5); return ch; }
  });
  let r = await call(app, 'GET /api/agency/admin/clients/:id/dibujos', { params: { id: 'c1' } });
  assert.equal(r.json.enabled, false);
  assert.equal(r.json.nicho, 'panadería');
  r = await call(app, 'POST /api/agency/admin/clients/:id/dibujos/historia', { params: { id: 'c1' }, body: { idea: 'x' } });
  assert.equal(r.status, 403);
  r = await call(app, 'GET /api/agency/admin/clients/:id/dibujos', { params: { id: '../x' } });
  assert.equal(r.status, 404);
  r = await call(app, 'PUT /api/agency/admin/clients/:id/dibujos', { params: { id: 'c1' }, body: { enabled: true } });
  assert.equal(r.json.enabled, true);
  // Sin clave de Gemini avisa en vez de romper
  r = await call(app, 'POST /api/agency/admin/clients/:id/dibujos/historia', { params: { id: 'c1' }, body: {} });
  assert.equal(r.status, 503);
  assert.equal(spawned.length, 0);
});

test('generar encola, respeta el saldo y no deja rehacer mientras corre', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cartoon-'));
  const store = createCartoonStore(path.join(dir, 'cartoon.json'));
  const story = normalizeStory({ titulo: 'T', escenas: [{ accion: 'a', duracion: 10 }, { accion: 'b', duracion: 10 }] });
  store.update(d => {
    d.saldo = { puntos: 40 };
    d.clients.c1 = { enabled: true, historias: [{ id: 'h1', estado: 'borrador', story, archivos: { clips: [] } }] };
  });
  const app = fakeApp();
  mountCartoonRoutes(app, { readAgencyDB: () => ({ clients: [{ id: 'c1' }] }), DATA_DIR: dir, log: () => {}, spawnImpl: () => { throw new Error('no debería correr'); } });
  let r = await call(app, 'POST /api/agency/admin/clients/:id/dibujos/historia/:hid/generar', { params: { id: 'c1', hid: 'h1' } });
  assert.equal(r.status, 402);
  store.update(d => { d.saldo.puntos = 500; d.clients.c1.historias[0].estado = 'generando'; });
  r = await call(app, 'POST /api/agency/admin/clients/:id/dibujos/historia/:hid/generar', { params: { id: 'c1', hid: 'h1' } });
  assert.equal(r.json.yaEnCurso, true);
  r = await call(app, 'DELETE /api/agency/admin/clients/:id/dibujos/historia/:hid', { params: { id: 'c1', hid: 'h1' } });
  assert.equal(r.status, 409);
  r = await call(app, 'PUT /api/agency/admin/dibujos/config', { body: { cuenta: 'no-es-email' } });
  assert.equal(r.status, 400);
});

test('agente de Flow: lee la última propuesta y el pedido fija duración y formato', () => {
  assert.equal(parseAgentCost('cuesta 12 puntos ... Reintentar ... ¿Quieres que empiece a generar 1 vídeo, que cuesta 30 puntos?'), 30);
  assert.equal(parseAgentCost('costing 30 credits'), 30);
  assert.equal(parseAgentCost('sin costo'), null);
  const t = agentPrompt('Escena', { duracion: 10, formato: '9:16', resolucion: '720p' });
  assert.match(t, /exactamente 1 video \(no imágenes\) de 10 segundos, formato 9:16, 720p/);
});
