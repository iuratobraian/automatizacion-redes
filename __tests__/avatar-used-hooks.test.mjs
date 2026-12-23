import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avatarHookKey, pickUnusedAvatarHooks, markAvatarHooksUsed } from '../avatar-hooks.mjs';

const USED = ['¿Sabías que el 90% pierde por esto?×', 'Dejá de operar así hoy mismo×', 'El error silencioso que vacía tu cuenta'];

test('la clave ignora la × de las etiquetas, tildes y mayúsculas', () => {
  assert.equal(avatarHookKey('Dejá de operar así hoy mismo×'), avatarHookKey('deja de operar asi HOY mismo'));
});

test('salta los ganchos usados y completa con los de reserva', () => {
  const pedidos = ['¿Sabías que el 90% pierde por esto?', 'Dejá de operar así hoy mismo', 'El error silencioso que vacía tu cuenta', 'Nadie te cuenta esto'];
  const { picked, recycled } = pickUnusedAvatarHooks(pedidos, USED, ['Lo que hacen los que ganan', 'Probá esto mañana'], 3);
  assert.deepEqual(picked, ['Nadie te cuenta esto', 'Lo que hacen los que ganan', 'Probá esto mañana']);
  assert.equal(recycled, false);
});

test('si no alcanzan, reusa primero el usado hace más tiempo', () => {
  const { picked, recycled } = pickUnusedAvatarHooks(['Nuevo'], USED, [], 3);
  assert.equal(picked[0], 'Nuevo');
  assert.equal(picked.length, 3);
  assert.equal(avatarHookKey(picked[1]), avatarHookKey(USED[0]));
  assert.equal(recycled, true);
});

test('marcar usados no duplica y limpia la ×', () => {
  const next = markAvatarHooksUsed(['Uno'], ['Dos×', 'uno', 'Tres']);
  assert.deepEqual(next, ['Dos', 'uno', 'Tres']);
});
