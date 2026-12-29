import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DEFAULT_FLOW_PROFILES,
  ensureFlowChromeProfiles,
  pickNextFlowAccount,
  applyFlowBalance,
  totalFlowPoints
} from '../flow-profiles.mjs';

test('ensureFlowChromeProfiles creates flow1, flow2, flow3 directories with Preferences', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-prof-'));
  try {
    const res = ensureFlowChromeProfiles({ root: tmp });
    assert.deepEqual(res.map(r => r.profileDir), ['flow1', 'flow2', 'flow3']);
    for (const r of res) {
      assert.equal(fs.existsSync(path.join(r.dir, 'Preferences')), true);
      const pref = JSON.parse(fs.readFileSync(path.join(r.dir, 'Preferences'), 'utf8'));
      assert.equal(pref.profile.name, r.profileDir);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('pickNextFlowAccount rotates flow1 -> flow2 -> flow3 when quota is exhausted', () => {
  let list = DEFAULT_FLOW_PROFILES;
  list = applyFlowBalance(list, 'flow1', { puntos: 10, reset: '15 ene', plan: 'PRO' }); // agotado (< 30)
  list = applyFlowBalance(list, 'flow2', { puntos: 900, reset: '15 ene', plan: 'PRO' });
  list = applyFlowBalance(list, 'flow3', { puntos: 1050, reset: '15 ene', plan: 'PRO' });
  assert.equal(pickNextFlowAccount(list, 90).id, 'flow2');
  list = applyFlowBalance(list, 'flow2', { puntos: 20, reset: '15 ene', plan: 'PRO' }); // agotado
  assert.equal(pickNextFlowAccount(list, 90).id, 'flow3');
  assert.deepEqual(totalFlowPoints(list), { total: 1080, knownCount: 3, accountCount: 3 });
});
