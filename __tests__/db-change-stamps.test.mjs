import test from 'node:test';
import assert from 'node:assert/strict';
import { stampChangedItems, stableStringify } from '../db-change-stamps.mjs';
import { unionByIdKeepNewest } from '../agency-manager.mjs';

const NOW = '2026-12-30T00:10:00.000Z';
const db = uploads => ({ clients: [{ id: 'cli_a', uploads, posts: [], producedReels: [] }] });

test('un cambio sin fecha (papelera) recibe updatedAt y le gana a la copia vieja de la otra PC', () => {
  const old = { id: 'up_1', status: 'pending', url: 'x.jpg' };
  const next = db([{ ...old, status: 'trashed', trashedAt: NOW }]);
  assert.equal(stampChangedItems(db([old]), next, NOW), 1);
  assert.equal(next.clients[0].uploads[0].updatedAt, NOW);
  // La otra PC tiene la versión vieja y recibe la sellada: ahora gana la sellada
  const merged = unionByIdKeepNewest([old], next.clients[0].uploads);
  assert.equal(merged[0].status, 'trashed');
});

test('no sella lo que no cambió, lo nuevo, ni lo que ya trae otra fecha', () => {
  const a = { id: 'up_1', url: 'a.jpg', meta: { x: 1, y: 2 } };
  const b = { id: 'up_2', url: 'b.jpg', updatedAt: '2026-12-01T00:00:00Z' };
  const next = db([
    { meta: { y: 2, x: 1 }, url: 'a.jpg', id: 'up_1' }, // mismas claves en otro orden
    { ...b, url: 'b2.jpg', updatedAt: '2026-12-29T00:00:00Z' }, // ya trae fecha nueva
    { id: 'up_3', url: 'c.jpg' } // nuevo
  ]);
  assert.equal(stampChangedItems(db([a, b]), next, NOW), 0);
  assert.equal(next.clients[0].uploads[0].updatedAt, undefined);
  assert.equal(next.clients[0].uploads[2].updatedAt, undefined);
});

test('una copia vieja guardada entera no pisa lo más nuevo del disco (descartado vuelve a programado)', () => {
  const stale = { id: 'up_1', status: 'scheduled', updatedAt: '2026-12-30T23:00:00Z' };
  const onDisk = { id: 'up_1', status: 'discarded', updatedAt: '2026-12-31T01:52:00Z' };
  const next = db([{ ...stale }]);
  stampChangedItems(db([onDisk]), next, NOW);
  assert.equal(next.clients[0].uploads[0].status, 'discarded');
});

test('stableStringify ignora el orden de las claves', () => {
  assert.equal(stableStringify({ b: 1, a: [1, { d: 2, c: 3 }] }), stableStringify({ a: [1, { c: 3, d: 2 }], b: 1 }));
});
