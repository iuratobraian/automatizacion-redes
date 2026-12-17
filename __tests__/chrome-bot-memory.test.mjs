import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-bot-mem-test-'));
process.env.KS_BOT_MEMORY_FILE = path.join(tmpDir, 'chrome-bot-memory.json');

const mod = await import('../chrome-bot-memory.mjs');

test('rememberProfileBinding aprende y reasigna stableKey entre cuentas', () => {
  mod.rememberProfileBinding('@modovida5', { profileName: 'KS-modovida5', stableKey: 'key-A', extensionId: 'ext-1' });
  assert.equal(mod.getStableKeyForAccount('modovida5'), 'key-A');
  assert.equal(mod.findHandleByStableKey('key-A'), 'modovida5');

  mod.rememberProfileBinding('braianiurato', { profileName: 'KS-braianiurato', stableKey: 'key-A', extensionId: 'ext-2' });
  assert.equal(mod.getStableKeyForAccount('braianiurato'), 'key-A');
  assert.equal(mod.getStableKeyForAccount('modovida5'), '');
});

test('backoff exponencial ante fallos y reset tras éxito', () => {
  const t0 = 1_700_000_000_000;
  mod.recordConnectFailure('testuser1', { reason: 'playwriter_not_connected', now: t0 });
  let gate = mod.canOpenProfile('testuser1', { now: t0 + 60_000 });
  assert.equal(gate.allowed, false);
  assert.equal(gate.status, 'needs_playwriter');

  // Segundo fallo -> 15 min
  mod.recordConnectFailure('testuser1', { reason: 'playwriter_not_connected', now: t0 + 6 * 60_000 });
  gate = mod.canOpenProfile('testuser1', { now: t0 + 10 * 60_000 });
  assert.equal(gate.allowed, false);
  assert.ok(gate.waitRemainingMs >= 10 * 60_000);

  // force: true salta el cooldown
  assert.equal(mod.canOpenProfile('testuser1', { force: true, now: t0 + 10 * 60_000 }).allowed, true);

  // Un éxito limpia fallos consecutivos y cooldown
  mod.recordConnectSuccess('testuser1', { stableKey: 'key-T1', extensionId: 'ext-t1', connectMs: 4000 });
  assert.equal(mod.getAccountMemory('testuser1').consecutiveFailures, 0);
  assert.equal(mod.getAccountMemory('testuser1').status, 'healthy');
  assert.equal(mod.canOpenProfile('testuser1', { now: t0 + 10 * 60_000 }).allowed, true);
});

test('minOpenIntervalMs evita abrir el mismo perfil repetidamente', () => {
  mod.recordProfileOpened('spamcheck', { profileName: 'KS-spamcheck' });
  const gate = mod.canOpenProfile('spamcheck', { minOpenIntervalMs: 120_000 });
  assert.equal(gate.allowed, false);
  assert.equal(gate.reason, 'opened_recently');
});

test('recommendedWaitMs adapta timeout según avgConnectMs (EMA)', () => {
  mod.recordConnectSuccess('fastacc', { connectMs: 4000 });
  const waitFast = mod.recommendedWaitMs('fastacc');
  assert.equal(waitFast, 22_000); // 4000*2.5 + 12000 = 22000
  assert.equal(mod.recommendedWaitMs('unknownacc', { defaultMs: 45_000 }), 45_000);
});

test('ring buffer de eventos mantiene máximo 150 entradas', () => {
  for (let i = 0; i < 170; i++) {
    mod.recordTaskFinished('ringtest', { action: 'metrics', ok: true, durationMs: 1000, closedWindow: i % 2 === 0 });
  }
  const summary = mod.getBotMemorySummary({ limitEvents: 200 });
  assert.equal(summary.events.length, 150);
  assert.equal(summary.accounts.ringtest.autoCloseCount, 85);
});
