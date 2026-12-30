import test from 'node:test';
import assert from 'node:assert/strict';
import { pcRunsTask, mergePcFleet, normalizePcFleet, secondPcActive, PC_OFFLINE_MS } from '../karen-agency-vercel/api/_shared/pc-fleet.mjs';

const NOW = Date.parse('2026-12-29T22:00:00Z');
const seen = ms => new Date(NOW - ms).toISOString();
const fleet = (over = {}) => ({
  secondEnabled: true,
  tasks: { carousels: 'segunda', stories: 'segunda' },
  status: { segunda: { lastSeenAt: seen(60_000) } },
  updatedAt: '2026-12-29T20:00:00Z',
  ...over
});

test('pc-fleet: sin configuración todo lo hace la principal y la segunda nada', () => {
  for (const t of ['factory_reels', 'avatar', 'cartoons', 'carousels', 'stories', 'principal']) {
    assert.equal(pcRunsTask(null, t, 'principal', NOW), true, t);
    assert.equal(pcRunsTask(null, t, 'segunda', NOW), false, t);
  }
});

test('pc-fleet: publicar y todo lo que no es producción es solo de la principal', () => {
  assert.equal(pcRunsTask(fleet(), 'principal', 'principal', NOW), true);
  assert.equal(pcRunsTask(fleet(), 'principal', 'segunda', NOW), false);
  assert.equal(pcRunsTask(fleet(), 'tarea-desconocida', 'segunda', NOW), false);
});

test('pc-fleet: reparto con la segunda conectada (cada tarea en una sola PC)', () => {
  const f = fleet();
  assert.equal(pcRunsTask(f, 'carousels', 'segunda', NOW), true);
  assert.equal(pcRunsTask(f, 'carousels', 'principal', NOW), false);
  assert.equal(pcRunsTask(f, 'factory_reels', 'principal', NOW), true);
  assert.equal(pcRunsTask(f, 'factory_reels', 'segunda', NOW), false);
});

test('pc-fleet: segunda sin señales o deshabilitada → la principal retoma sus tareas', () => {
  const offline = fleet({ status: { segunda: { lastSeenAt: seen(PC_OFFLINE_MS + 1000) } } });
  assert.equal(secondPcActive(offline, NOW), false);
  assert.equal(pcRunsTask(offline, 'carousels', 'principal', NOW), true);
  const disabled = fleet({ secondEnabled: false });
  assert.equal(pcRunsTask(disabled, 'carousels', 'principal', NOW), true);
  assert.equal(pcRunsTask(disabled, 'carousels', 'segunda', NOW), false);
});

test('pc-fleet: la mezcla toma la elección más nueva y la señal más nueva de cada PC', () => {
  const panel = fleet({ secondEnabled: false, updatedAt: '2026-12-29T21:00:00Z', status: { segunda: { lastSeenAt: seen(600_000) } } });
  const second = fleet({ secondEnabled: true, updatedAt: '2026-12-29T19:00:00Z', status: { segunda: { lastSeenAt: seen(30_000) } } });
  const m = mergePcFleet(second, panel);
  assert.equal(m.secondEnabled, false, 'gana la elección más nueva');
  assert.equal(m.status.segunda.lastSeenAt, seen(30_000), 'gana la señal más nueva');
  assert.equal(mergePcFleet(undefined, undefined), undefined);
  assert.equal(normalizePcFleet({ tasks: { carousels: 'cualquiera' } }).tasks.carousels, 'principal');
});

test('señal de vida: lleva lo que está haciendo y lo que terminó, limpio', async () => {
  const { readWorkingNow, nextDone } = await import('../routes/pc-fleet-routes.mjs');
  const fs = await import('fs');
  const os = await import('os');
  const path = await import('path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pcw-'));
  const file = path.join(dir, 'busy.json');
  const now = Date.parse('2026-12-29T23:56:00Z');
  fs.writeFileSync(file, JSON.stringify({ updatedAt: '2026-12-29T23:55:48Z', jobs: [
    { tipo: 'cola-contenido', detalle: 'cli_abc_1 · Fábrica renderizando', desde: 'x' },
    { tipo: 'proceso', detalle: 'cli_abc_1:content_factory', desde: 'y' },
    { tipo: 'proceso', detalle: 'cli_abc_1:content_factory', desde: 'y' }
  ] }));
  const db = { clients: [{ id: 'cli_abc_1', name: 'Karen' }] };
  const w = readWorkingNow(db, { file, now });
  assert.deepEqual(w.map(j => j.detalle), ['Karen · Fábrica renderizando'], 'sin el proceso repetido de la misma tanda');
  assert.deepEqual(readWorkingNow(db, { file, now: now + 5 * 60_000 }), [], 'registro viejo = nada en curso');
  const done = nextDone(w, [], [], 'T');
  assert.deepEqual(done, [{ tipo: 'cola-contenido', detalle: 'Karen · Fábrica renderizando', hasta: 'T' }]);
  const f = normalizePcFleet({ status: { segunda: { lastSeenAt: 'a', working: [...w, null, { tipo: 'x' }], done } } });
  assert.equal(f.status.segunda.working.length, 1);
  assert.equal(f.status.segunda.done[0].hasta, 'T');
});

import { pcRunsTaskFor, clientPc, mergePcShare } from '../karen-agency-vercel/api/_shared/pc-fleet.mjs';

test('las dos PCs: cada cliente le toca a una sola y se alternan', () => {
  const clients = [{ id: 'c3' }, { id: 'c1' }, { id: 'c2' }, { id: 'c4', archived: true }];
  assert.equal(clientPc(clients, 'c1'), 'principal');
  assert.equal(clientPc(clients, 'c2'), 'segunda');
  assert.equal(clientPc(clients, 'c3'), 'principal');
  const f = fleet({ tasks: { factory_reels: 'principal' } });
  const share = { tasks: { factory_reels: true }, updatedAt: '2026-12-29T22:00:00Z' };
  const now = NOW;
  for (const id of ['c1', 'c2', 'c3']) {
    const p = pcRunsTaskFor(f, share, 'factory_reels', 'principal', { clientId: id, clients, now });
    const s = pcRunsTaskFor(f, share, 'factory_reels', 'segunda', { clientId: id, clients, now });
    assert.notEqual(p, s, id);
  }
  assert.equal(pcRunsTaskFor(f, share, 'factory_reels', 'segunda', { now }), true);
  assert.equal(pcRunsTaskFor(f, share, 'avatar', 'segunda', { now }), false); // no se comparte
});

test('las dos PCs: si la segunda se apaga, la principal hace todos los clientes', () => {
  const f = fleet({ status: { segunda: { lastSeenAt: seen(PC_OFFLINE_MS + 60_000) } } });
  const share = { tasks: { stories: true } };
  assert.equal(pcRunsTaskFor(f, share, 'stories', 'principal', { clientId: 'c2', clients: [{ id: 'c1' }, { id: 'c2' }], now: NOW }), true);
});

test('mergePcShare: gana la elección más nueva', () => {
  const a = { tasks: { stories: true }, updatedAt: '2026-12-29T20:00:00Z' };
  const b = { tasks: { factory_reels: true }, updatedAt: '2026-12-29T21:00:00Z' };
  assert.equal(mergePcShare(a, b).tasks.factory_reels, true);
  assert.equal(mergePcShare(a, b).tasks.stories, false);
});

test('registro por PC: las publicaciones nuevas llevan la PC; lo que llega de la nube no', async () => {
  const { stampNewPostsOrigin } = await import('../db-change-stamps.mjs');
  const { createdByPc } = await import('../routes/pc-fleet-routes.mjs');
  const prev = { clients: [{ id: 'c1', posts: [{ id: 'viejo' }] }] };
  const next = { clients: [{ id: 'c1', name: 'Karen', posts: [
    { id: 'viejo' }, { id: 'nuevo', type: 'story', createdAt: '2026-12-30T01:00:00Z' },
    { id: 'de-la-otra', type: 'reel', createdOnPc: 'segunda', createdAt: '2026-12-30T00:30:00Z' }
  ] }] };
  assert.equal(stampNewPostsOrigin(prev, next, 'principal'), 1);
  assert.equal(next.clients[0].posts[0].createdOnPc, undefined, 'lo viejo no se marca');
  assert.equal(next.clients[0].posts[2].createdOnPc, 'segunda', 'no pisa la marca de la otra PC');
  const log = createdByPc(next, { now: Date.parse('2026-12-30T02:00:00Z') });
  assert.equal(log.principal.total, 1);
  assert.deepEqual(log.principal.byKind, { historia: 1 });
  assert.equal(log.segunda.items[0].client, 'Karen');
  // Sin createdAt (cola de la Fábrica): cuenta por la hora del sello
  const next2 = { clients: [{ id: 'c1', name: 'Karen', posts: [{ id: 'viejo' }, { id: 'cola', type: 'reel' }] }] };
  assert.equal(stampNewPostsOrigin(prev, next2, 'segunda', '2026-12-30T01:30:00Z'), 1);
  assert.equal(next2.clients[0].posts[1].createdOnPcAt, '2026-12-30T01:30:00Z');
  assert.equal(createdByPc(next2, { now: Date.parse('2026-12-30T02:00:00Z') }).segunda.total, 1);
});
