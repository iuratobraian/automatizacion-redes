import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRetention, isPostRetired, postAgeRefMs, PRODUCED_REELS_MAX } from '../karen-agency-vercel/api/_shared/db-retention.mjs';
import { findMassPostLoss } from '../agency-manager.mjs';

const NOW = Date.parse('2026-12-29T22:00:00Z');
const daysAgo = d => new Date(NOW - d * 86_400_000).toISOString();

test('retención: descartadas >3 días, archivadas >30 y publicadas >60 salen; lo programado nunca', () => {
  assert.equal(isPostRetired({ status: 'discarded', updatedAt: daysAgo(4) }, NOW), true);
  assert.equal(isPostRetired({ status: 'discarded', updatedAt: daysAgo(2) }, NOW), false);
  assert.equal(isPostRetired({ status: 'archived', updatedAt: daysAgo(31) }, NOW), true);
  assert.equal(isPostRetired({ status: 'published', publishedAt: daysAgo(61), updatedAt: daysAgo(1) }, NOW), true);
  assert.equal(isPostRetired({ status: 'published', publishedAt: daysAgo(10) }, NOW), false);
  assert.equal(isPostRetired({ status: 'scheduled', scheduledAt: daysAgo(400) }, NOW), false);
  assert.equal(isPostRetired({ status: 'pending_approval', createdAt: daysAgo(400) }, NOW), false);
  assert.equal(isPostRetired({ status: 'discarded' }, NOW), false, 'sin fecha no se toca');
});

test('retención: sin fechas usa la hora del id post_<base36>', () => {
  const id = `post_${(NOW - 5 * 86_400_000).toString(36)}`;
  assert.equal(postAgeRefMs({ id }), NOW - 5 * 86_400_000);
  assert.equal(isPostRetired({ id, status: 'discarded' }, NOW), true);
});

test('retención: es idempotente (una copia vieja que trae lo retirado lo vuelve a perder)', () => {
  const mk = () => ({ clients: [{ id: 'c1', posts: [
    { id: 'post_a', status: 'discarded', updatedAt: daysAgo(10) },
    { id: 'post_b', status: 'scheduled', scheduledAt: daysAgo(-3) }
  ] }] });
  const db = mk();
  const out = applyRetention(db, NOW);
  assert.deepEqual(db.clients[0].posts.map(p => p.id), ['post_b']);
  assert.deepEqual([...out.retiredPostIds], ['post_a']);
  assert.equal(out.retired[0].clientId, 'c1');
  const again = mk();
  applyRetention(again, NOW);
  assert.deepEqual(again.clients[0].posts.map(p => p.id), ['post_b']);
});

test('retención: recorta producedReels y quita miniaturas base64', () => {
  const db = { clients: [{ id: 'c', producedReels: Array.from({ length: 60 }, (_, i) => ({ id: i, thumbnailUrl: i ? 'https://x/y.jpg' : 'data:image/png;base64,AAAA' })) }] };
  applyRetention(db, NOW);
  assert.equal(db.clients[0].producedReels.length, PRODUCED_REELS_MAX);
  assert.equal(db.clients[0].producedReels[0].thumbnailUrl, '');
  assert.equal(db.clients[0].producedReels[1].thumbnailUrl, 'https://x/y.jpg');
});

test('freno de pérdidas: lo retirado por antigüedad no cuenta como pérdida', () => {
  const ids = Array.from({ length: 30 }, (_, i) => `post_old${i}`);
  const current = JSON.stringify({ clients: [{ posts: ids.map(id => ({ id })) }] });
  const next = { clients: [{ posts: [] }] };
  assert.ok(findMassPostLoss(current, next), 'sin marca: se frena');
  Object.defineProperty(next, '__retiredPostIds', { value: new Set(ids), enumerable: false });
  assert.equal(findMassPostLoss(current, next), null);
});
