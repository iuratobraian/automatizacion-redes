import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { watchChild } from '../child-watchdog.mjs';

test('watchChild: corta un proceso colgado al vencer el tiempo y avisa', async () => {
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60_000)']);
  let warned = false;
  const state = watchChild(child, { timeoutMs: 150, graceMs: 2000, onTimeout: () => { warned = true; } });
  const [code, signal] = await new Promise(resolve => child.on('close', (c, s) => resolve([c, s])));
  assert.equal(state.timedOut, true);
  assert.equal(warned, true);
  assert.equal(code, null);
  assert.equal(signal, 'SIGTERM');
});

test('watchChild: un error al crear el proceso llega a onError en vez de tirar el puente', async () => {
  const child = spawn('/no/existe/este-binario-ks', []);
  const error = await new Promise(resolve => watchChild(child, { timeoutMs: 5000, onError: resolve }));
  assert.equal(error.code, 'ENOENT');
});

test('watchChild: un proceso que termina a tiempo no se marca como cortado', async () => {
  const child = spawn(process.execPath, ['-e', 'process.exit(0)']);
  const state = watchChild(child, { timeoutMs: 5000 });
  const code = await new Promise(resolve => child.on('close', resolve));
  assert.equal(code, 0);
  assert.equal(state.timedOut, false);
});
