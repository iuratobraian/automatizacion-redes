import test from 'node:test';
import assert from 'node:assert/strict';
import { findMassPostLoss, unionByIdKeepNewest } from '../agency-manager.mjs';

const dbWith = (ids, extra = {}) => ({ clients: [{ id: 'c1', posts: ids.map(id => ({ id })), ...extra }] });
const ids = n => Array.from({ length: n }, (_, i) => `post_${i}`);

test('freno: una copia vieja que borra muchas publicaciones se detecta', () => {
  const current = JSON.stringify(dbWith(ids(100)), null, 2);
  const loss = findMassPostLoss(current, dbWith(ids(60)));
  assert.equal(loss.lost, 40);
  assert.equal(loss.before, 100);
});

test('freno: borrar pocas o borrarlas a propósito (con lápida) se permite', () => {
  const current = JSON.stringify(dbWith(ids(100)), null, 2);
  assert.equal(findMassPostLoss(current, dbWith(ids(85))), null);
  const tomb = ids(100).slice(50);
  assert.equal(findMassPostLoss(current, dbWith(ids(50), { deletedPostIds: tomb })), null);
});

test('freno: agregar publicaciones nunca se frena', () => {
  const current = JSON.stringify(dbWith(ids(30)), null, 2);
  assert.equal(findMassPostLoss(current, dbWith(ids(200))), null);
});

test('sync: la unión no pierde lo que solo está en la PC', () => {
  const local = [{ id: 'a' }, { id: 'b' }, { id: 'nuevo' }];
  const incoming = [{ id: 'a' }, { id: 'b' }];
  assert.deepEqual(unionByIdKeepNewest(local, incoming).map(x => x.id).sort(), ['a', 'b', 'nuevo']);
});

test('sync: gana la versión más nueva y la publicada no vuelve atrás', () => {
  const local = [
    { id: 'p1', status: 'published', publishedAt: '2026-12-29T10:00:00Z' },
    { id: 'p2', status: 'scheduled', updatedAt: '2026-12-29T09:00:00Z' }
  ];
  const incoming = [
    { id: 'p1', status: 'scheduled' },
    { id: 'p2', status: 'pending_approval', updatedAt: '2026-12-29T11:00:00Z' }
  ];
  const out = Object.fromEntries(unionByIdKeepNewest(local, incoming).map(x => [x.id, x.status]));
  assert.deepEqual(out, { p1: 'published', p2: 'pending_approval' });
});

test('sync: ante empate gana la PC (una copia vieja del panel no deshace un descarte sin fecha)', () => {
  const local = [{ id: 'p', status: 'discarded', caption: 'texto reparado' }];
  const incoming = [{ id: 'p', status: 'scheduled', caption: '...' }];
  assert.equal(unionByIdKeepNewest(local, incoming)[0].status, 'discarded');
});
