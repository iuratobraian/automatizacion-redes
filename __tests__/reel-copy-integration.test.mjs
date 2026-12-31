import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOOK_PATTERNS } from '../agent-knowledge-base.mjs';
import { HOOK_FORMULAS } from '../karen-agency-vercel/api/_shared/reel-copy.mjs';
import { pickUnusedAvatarHooks } from '../avatar-hooks.mjs';

test('HOOK_PATTERNS sale de HOOK_FORMULAS (misma cantidad, id/how/example)', () => {
  assert.equal(HOOK_PATTERNS.length, HOOK_FORMULAS.length);
  for (const p of HOOK_PATTERNS) {
    assert.ok(p.id && p.how && p.example, p.id);
  }
  assert.deepEqual(HOOK_PATTERNS, HOOK_FORMULAS.map(({ id, how, example }) => ({ id, how, example })));
});

test('pickUnusedAvatarHooks ordena el fallback por puntaje', () => {
  const { picked } = pickUnusedAvatarHooks([], [], ['Hoy les cuento algo', 'Nadie te dice que el primer paso tiene que ser ridículo de chico'], 1);
  assert.equal(picked[0], 'Nadie te dice que el primer paso tiene que ser ridículo de chico');
});

test('pickUnusedAvatarHooks respeta el orden de los candidatos pedidos', () => {
  const { picked } = pickUnusedAvatarHooks(['Hoy les cuento algo'], [], ['Nadie te dice que el primer paso tiene que ser ridículo de chico'], 1);
  assert.equal(picked[0], 'Hoy les cuento algo');
});
