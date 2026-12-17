import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeHandle, switcherRowRegex, planAccountAction } from '../ig-account-switcher.mjs';
import { pickPersonalExtension, extensionIdFromCdpUrl } from '../playwriter-helper.mjs';
import { resolveFirefoxProfileDir } from '../browser-profile-resolver.mjs';

test('normalizeHandle quita @ y pasa a minúsculas', () => {
  assert.equal(normalizeHandle(' @@Karen.I.Silva '), 'karen.i.silva');
  assert.equal(normalizeHandle(null), '');
});

test('switcherRowRegex coincide solo con el usuario exacto', () => {
  const re = switcherRowRegex('@karen.i.silva');
  assert.ok(re.test('karen.i.silva'));
  assert.ok(re.test(' Karen.I.Silva '));
  assert.ok(!re.test('karenxi.silva'), 'el punto no es comodín');
  assert.ok(!re.test('karen.i.silva2'));
});

test('planAccountAction elige nada / cambiar / agregar / iniciar sesión', () => {
  assert.equal(planAccountAction('karen', '@Karen'), 'none');
  assert.equal(planAccountAction('karen', 'tienda', ['karen', 'Tienda']), 'switch');
  assert.equal(planAccountAction('karen', 'tienda', ['karen']), 'add-account');
  assert.equal(planAccountAction(null, 'tienda', []), 'login-page');
  assert.equal(planAccountAction('karen', '', []), 'none');
});

test('pickPersonalExtension respeta la preferida, luego la activa, luego la primera', () => {
  const exts = [{ extensionId: 'a', stableKey: 'k-a', activeTargets: 0 }, { extensionId: 'b', stableKey: 'k-b', activeTargets: 2 }];
  assert.equal(pickPersonalExtension(exts, 'k-a').extensionId, 'a');
  assert.equal(pickPersonalExtension(exts, '').extensionId, 'b');
  assert.equal(pickPersonalExtension([{ extensionId: 'c', activeTargets: 0 }], '').extensionId, 'c');
  assert.equal(pickPersonalExtension([], ''), null);
});

test('extensionIdFromCdpUrl lee el id de la URL de Playwriter', () => {
  assert.equal(extensionIdFromCdpUrl('ws://127.0.0.1:19988/cdp/x?extensionId=abc'), 'abc');
  assert.equal(extensionIdFromCdpUrl('nada'), '');
});

test('resolveFirefoxProfileDir normaliza el handle y evita path traversal', () => {
  const dir = resolveFirefoxProfileDir('@@ModoVida5 ');
  assert.ok(dir.endsWith('/firefox-profiles/modovida5'), dir);
  const safe = resolveFirefoxProfileDir('../hack/..');
  assert.ok(safe.endsWith('/firefox-profiles/hack'), safe);
});
