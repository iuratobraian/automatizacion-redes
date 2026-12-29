import test from 'node:test';
import assert from 'node:assert/strict';
import { autoApprovePendingPost } from '../publishing-regimes.mjs';

const NOW = Date.parse('2026-12-29T15:00:00Z');
const future = '2026-12-30T15:00:00.000Z';

test('pendiente con fecha futura pasa a programada sin mover la fecha', () => {
  const post = { id: 'p1', type: 'feed', status: 'pending_approval', scheduledAt: future, autoPublish: false };
  const r = autoApprovePendingPost({ posts: [post] }, post, { now: NOW });
  assert.deepEqual(r, { from: future, to: future });
  assert.equal(post.status, 'scheduled');
  assert.equal(post.autoPublish, true);
  assert.equal(post.approvedBy, 'auto');
});

test('cliente con revisión activada: no se toca', () => {
  const post = { id: 'p1', status: 'pending_approval', scheduledAt: future };
  assert.equal(autoApprovePendingPost({ requireApproval: true, posts: [post] }, post, { now: NOW }), null);
  assert.equal(post.status, 'pending_approval');
});

test('sin fecha o con cambios pedidos por el cliente: no se toca', () => {
  const a = { id: 'a', status: 'pending_approval', scheduledAt: null };
  const b = { id: 'b', status: 'pending_approval', scheduledAt: future, clientApproval: 'changes' };
  assert.equal(autoApprovePendingPost({ posts: [a, b] }, a, { now: NOW }), null);
  assert.equal(autoApprovePendingPost({ posts: [a, b] }, b, { now: NOW }), null);
});

test('fecha vencida: toma un horario futuro', () => {
  const post = { id: 'p1', type: 'feed', status: 'pending_approval', scheduledAt: '2026-12-20T15:00:00.000Z' };
  const r = autoApprovePendingPost({ posts: [post] }, post, { now: NOW });
  assert.ok(r);
  assert.ok(Date.parse(post.scheduledAt) > NOW);
  assert.equal(post.status, 'scheduled');
});

test('lo que ya no está pendiente no cambia', () => {
  const post = { id: 'p1', status: 'scheduled', scheduledAt: future };
  assert.equal(autoApprovePendingPost({ posts: [post] }, post, { now: NOW }), null);
});
