import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { markBusy, clearBusy, collectBusy, busyFromProcesses, busyFromAvatarLedger } from '../bridge-busy.mjs';

test('busyFromProcesses: cuenta lo que crea y no los monitores continuos', () => {
  const m = new Map([
    ['c1:content_factory', { status: 'running', startedAt: 'x' }],
    ['c1:ig_publish_reel', { status: 'running' }],
    ['c1:dm_monitor', { status: 'running' }],
    ['c1:ig_comments', { status: 'running' }],
    ['c2:content_factory', { status: 'completed' }]
  ]);
  assert.deepEqual(busyFromProcesses(m).map(j => j.detalle), ['c1:content_factory', 'c1:ig_publish_reel']);
});

test('markBusy/clearBusy: entra y sale del registro', () => {
  markBusy('dibujos', { tipo: 'dibujos', detalle: 'cap 1' });
  assert.equal(collectBusy().filter(j => j.id === 'dibujos').length, 1);
  clearBusy('dibujos');
  assert.equal(collectBusy().filter(j => j.id === 'dibujos').length, 0);
});

test('collectBusy: una fuente que falla no rompe el registro', () => {
  const jobs = collectBusy([() => { throw new Error('x'); }, () => [{ tipo: 'a', detalle: 'b' }]]);
  assert.deepEqual(jobs.map(j => j.tipo), ['a']);
});

test('busyFromAvatarLedger: solo tandas de este proceso y no vencidas', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'busy-'));
  const file = path.join(dir, 'ledger.json');
  const now = Date.parse('2026-12-29T20:00:00Z');
  fs.writeFileSync(file, JSON.stringify({ clients: {
    a: { running: { pid: 10, startedAt: '2026-12-29T19:50:00Z' } },
    b: { running: { pid: 99, startedAt: '2026-12-29T19:50:00Z' } },
    c: { running: { pid: 10, startedAt: '2026-12-29T15:00:00Z' } },
    d: { running: null }
  } }));
  assert.deepEqual(busyFromAvatarLedger(file, { pid: 10, now }).map(j => j.detalle), ['a']);
  assert.deepEqual(busyFromAvatarLedger(path.join(dir, 'no-existe.json')), []);
});
