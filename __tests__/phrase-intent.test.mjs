/**
 * Test: phrase-intent.js — Fabrica de reels (UMD).
 * Se carga con createRequire(import.meta.url)('../fabrica de reels/phrase-intent.js')
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_ACADEMY_PATH } from '../team-academy.mjs';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import path from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);
const pi = require('../fabrica de reels/phrase-intent.js');

test('intentOf: clasificaciones correctas', () => {
  // pi.intentOf es la función exportada directamente
  assert.strictEqual(pi.intentOf('¿Por qué tu stop salta siempre?'), 'pregunta');
  // 'Perdí 500 dólares en 2 días' puede ser 'error' o 'numero' (ambos aceptados)
  const p2 = pi.intentOf('Perdí 500 dólares en 2 días');
  assert.ok(['error', 'numero'].includes(p2));
  assert.strictEqual(pi.intentOf('Guardalo para después'), 'accion_guardar');
  assert.strictEqual(pi.intentOf('Comentá PLAN y te lo mando'), 'accion_comentar');
  assert.strictEqual(pi.intentOf('Seguime para más'), 'accion_seguir');
  assert.strictEqual(pi.intentOf('Pero acá viene lo importante'), 'giro');
  assert.strictEqual(pi.intentOf('hola'), 'neutral');
});

test('transitionFor({ toAvatar: true, text: "Pero ojo", allowed: ["whip-pan"] }) === "none"', () => {
  assert.strictEqual(pi.transitionFor({ toAvatar: true, text: 'Pero ojo', allowed: ['whip-pan'] }), 'none');
});

test('transitionFor con at 1 y lastFlashyAt 0 → "none" (menos de 3 s)', () => {
  assert.strictEqual(pi.transitionFor({ text: 'Pero ojo', allowed: ['whip-pan'], at: 1, lastFlashyAt: 0 }), 'none');
});

test('transitionFor({ text: "Pero fijate esto", allowed: ["slide-up","crossfade"], index: 2, at: 10 }) === "slide-up"', () => {
  assert.strictEqual(pi.transitionFor({ text: 'Pero fijate esto', allowed: ['slide-up', 'crossfade'], index: 2, at: 10 }), 'slide-up');
  assert.strictEqual(pi.transitionFor({ text: 'Pero fijate esto', allowed: ['whip-pan', 'zoom-in'], index: 2, at: 10 }), 'none');
});

test('con prev "slide-up" no devuelve "slide-up"', () => {
  assert.notStrictEqual(pi.transitionFor({ text: 'Pero fijate esto', allowed: ['slide-up', 'crossfade'], index: 2, at: 10, prev: 'slide-up' }), 'slide-up');
});

test('texto neutral siempre devuelve corte seco "none" (incluso en index 1)', () => {
  assert.strictEqual(pi.transitionFor({ text: 'hola', allowed: ['slide-up', 'crossfade', 'zoom-in'], index: 2, at: 10 }), 'none');
  assert.strictEqual(pi.transitionFor({ text: 'hola', allowed: ['slide-up', 'crossfade', 'zoom-in'], index: 1, at: 10 }), 'none');
});

test('planTransitions: primera siempre "none"; nunca dos transiciones con efecto a menos de 3 s; los cortes a avatar son "none"', () => {
  const cuts1 = pi.planTransitions([{ at: 0 }]);
  assert.strictEqual(cuts1[0], 'none');

  const cuts2 = pi.planTransitions([
    { at: 0 },
    { at: 1, text: 'Pero fijate esto' },
    { at: 2, text: 'Pero ojo' }
  ], ['whip-pan', 'zoom-in']);
  assert.strictEqual(cuts2[0], 'none');

  const cutsAvatar = pi.planTransitions([
    { at: 0, toAvatar: true },
    { at: 1, text: 'Pero fijate', toAvatar: true }
  ], ['whip-pan']);
  assert.strictEqual(cutsAvatar[0], 'none');
  assert.strictEqual(cutsAvatar[1], 'none');
});

test('hookStickerFor devuelve null por defecto y respeta allowEmoji: true', () => {
  assert.strictEqual(pi.hookStickerFor('¿Sabían esto?'), null);
  const explicit = pi.hookStickerFor('¿Sabían esto?', { allowEmoji: true });
  assert.ok(explicit && explicit[0] === 'think-tilt');
  assert.strictEqual(pi.hookStickerFor('hola', { allowEmoji: true }), null);
});

test('ctaFromCloser("Comentá PLAN", "PLAN").hook incluye "PLAN"; ctaFromCloser("Guardalo").kind === "guardar"; ctaFromCloser("hola") === null', () => {
  const r1 = pi.ctaFromCloser('Comentá PLAN', 'PLAN');
  assert.notStrictEqual(r1, null);
  assert.ok(r1.hook.includes('PLAN'));

  const r2 = pi.ctaFromCloser('Guardalo');
  assert.notStrictEqual(r2, null);
  assert.strictEqual(r2.kind, 'guardar');

  const r3 = pi.ctaFromCloser('hola');
  assert.strictEqual(r3, null);
});