import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { coverageFor, dailyRateFor, scoreItem, createQueueOrganizer } from '../queue-organizer.mjs';

const NOW = Date.parse('2026-12-29T12:00:00-03:00');
const at = d => new Date(NOW + d * 86400_000).toISOString();
const post = (type, d, status = 'scheduled') => ({ id: `p_${type}_${d}_${Math.random()}`, type, status, scheduledAt: at(d) });

test('el ritmo sale del plan contratado y no del régimen', () => {
  const r = dailyRateFor({ plan: { reelsPerMonth: 4, postsPerMonth: 12, storiesPerDay: 2 } });
  assert.equal(r.story, 2);
  assert.ok(Math.abs(r.reel - 4 / 30) < 1e-9);
});

test('cobertura: 2 historias por día durante 7 días cubre la semana', () => {
  const client = { plan: { storiesPerDay: 2, reelsPerMonth: 4, postsPerMonth: 12 }, posts: [] };
  for (let d = 0; d < 7; d++) client.posts.push(post('story', d), post('story', d));
  client.posts.push(post('reel', 2), post('feed', 0), post('feed', 3), post('feed', 5));
  const cov = coverageFor(client, { now: NOW });
  assert.equal(cov.story.covered, 7);
  assert.equal(cov.story.firstGap, 7);
  assert.equal(cov.reel.covered, 7); // 1 reel alcanza para 7 días a 4 por mes
});

test('cobertura: sin reels programados marca el hueco', () => {
  const client = { plan: { reelsPerMonth: 8 }, posts: [] };
  const cov = coverageFor(client, { now: NOW });
  assert.equal(cov.reel.covered, 0);
  assert.ok(cov.reel.firstGap < 7);
  assert.equal(cov.reel.have, 0);
});

test('cobertura: con 4 reels/mes y ninguno en la semana, no figura como cubierta', () => {
  const cov = coverageFor({ plan: { reelsPerMonth: 4 }, posts: [] }, { now: NOW });
  assert.ok(cov.reel.firstGap < 7);
  assert.equal(cov.reel.need, 1);
});

test('lo pendiente de aprobación no cuenta como cubierto', () => {
  const client = { plan: { storiesPerDay: 1 }, posts: [post('story', 0, 'pending_approval')] };
  assert.equal(coverageFor(client, { now: NOW }).story.have, 0);
});

test('puntaje: va antes la cuenta con hueco hoy y se castigan los fallos y repetir cuenta', () => {
  const gap = { reel: { firstGap: 0, covered: 0 } };
  const full = { reel: { firstGap: 7, covered: 7 } };
  const item = { id: 'a', clientId: 'c1', kind: 'both', createdAt: new Date(NOW).toISOString() };
  const a = scoreItem(item, gap, { now: NOW });
  const b = scoreItem({ ...item, clientId: 'c2' }, full, { now: NOW });
  assert.ok(a.score > b.score);
  assert.ok(scoreItem({ ...item, attempts: 2 }, gap, { now: NOW }).score < a.score);
  assert.ok(scoreItem(item, gap, { now: NOW, lastClientId: 'c1' }).score < a.score);
});

test('la organizadora ordena sin esperar a la IA y deja su decisión guardada', () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'org-'));
  let llmCalls = 0;
  const org = createQueueOrganizer({ dataDir, callLlm: async () => { llmCalls++; return null; } });
  const db = { clients: [
    { id: 'llena', businessName: 'Llena', plan: { reelsPerMonth: 4 }, posts: [post('reel', 0), post('reel', 3)] },
    { id: 'vacia', businessName: 'Vacía', plan: { reelsPerMonth: 30 }, posts: [] }
  ] };
  const created = new Date(NOW).toISOString();
  const pending = [
    { id: 'q1', clientId: 'llena', kind: 'both', createdAt: created },
    { id: 'q2', clientId: 'vacia', kind: 'both', createdAt: created }
  ];
  const out = org.order(pending, db, { now: NOW });
  assert.deepEqual(out.map(i => i.id), ['q2', 'q1']);
  assert.equal(llmCalls, 1);
  const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'queue-organizer.json'), 'utf8'));
  assert.equal(saved.next[0].id, 'q2');
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('cola inteligente: sin reels para renderizar el turno es de los navegadores', () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'org-'));
  const org = createQueueOrganizer({ dataDir });
  const db = { clients: [{ id: 'a', plan: { reelsPerMonth: 60, postsPerMonth: 60 }, posts: [] }] };
  assert.equal(org.whoseTurn(db, { pendingRender: 0, now: NOW }).turn, 'browser');
  assert.equal(org.whoseTurn(db, { pendingRender: 2, now: NOW }).turn, 'render');
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('cola inteligente: si el feed se vacía antes que los reels, van los navegadores aunque haya render', () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'org-'));
  const org = createQueueOrganizer({ dataDir });
  const reels = Array.from({ length: 7 }, (_, d) => post('reel', d));
  const db = { clients: [{ id: 'a', plan: { reelsPerMonth: 30, postsPerMonth: 30 }, posts: reels }] };
  assert.equal(org.whoseTurn(db, { pendingRender: 3, now: NOW }).turn, 'browser');
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('la IA no puede saltear a la cuenta con hueco real', () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'org-'));
  const created = new Date(NOW).toISOString();
  const pending = [
    { id: 'q1', clientId: 'llena', kind: 'both', createdAt: created },
    { id: 'q2', clientId: 'vacia', kind: 'both', createdAt: created }
  ];
  fs.writeFileSync(path.join(dataDir, 'queue-organizer.json'), JSON.stringify({
    llm: { sig: 'q1,q2', order: ['q1', 'q2'], reason: 'mal elegido', at: new Date(NOW).toISOString() }
  }));
  const org = createQueueOrganizer({ dataDir });
  const db = { clients: [
    { id: 'llena', plan: { reelsPerMonth: 4 }, posts: [post('reel', 0), post('reel', 3)] },
    { id: 'vacia', plan: { reelsPerMonth: 30 }, posts: [] }
  ] };
  assert.deepEqual(org.order(pending, db, { now: NOW }).map(i => i.id), ['q2', 'q1']);
  fs.rmSync(dataDir, { recursive: true, force: true });
});
