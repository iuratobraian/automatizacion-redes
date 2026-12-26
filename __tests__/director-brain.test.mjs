import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Brain = require('../fabrica de reels/director-brain.js');

const seeded = seed => { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };

test('la red aprende qué escena funciona para cada intención', () => {
  Brain.reset();
  const ctx = { niche: 'trading', text: 'El error que te hace perder plata', style: 'avatar' };
  // Premio alto a ms-error-dialog, bajo a ms-quote para frases de error
  for (let k = 0; k < 60; k++) {
    Brain.choose('scene', ['ms-error-dialog'], ctx, { reel: `a${k}`, explore: 0 });
    Brain.reward(`a${k}`, 1);
    Brain.choose('scene', ['ms-quote'], ctx, { reel: `b${k}`, explore: 0 });
    Brain.reward(`b${k}`, 0);
  }
  assert.ok(Brain.predict(ctx, 'scene', 'ms-error-dialog') > 0.7);
  assert.ok(Brain.predict(ctx, 'scene', 'ms-quote') < 0.3);
});

test('sin aprendizaje manda el prior de las reglas', () => {
  Brain.reset();
  const id = Brain.choose('template', [{ id: 'tip-numerado', prior: 1 }, { id: 'hud-metrica', prior: 0 }], { text: 'Tip clave' }, { explore: 0 });
  assert.equal(id, 'tip-numerado');
});

test('castiga repetir lo ya usado en el mismo reel', () => {
  Brain.reset();
  const id = Brain.choose('transition', [{ id: 'zoom-in', prior: 1 }, { id: 'crossfade', prior: 0.9 }], {}, { avoid: ['zoom-in'], explore: 0 });
  assert.equal(id, 'crossfade');
});

test('premio sin decisiones anotadas no rompe y olvidar limpia', () => {
  Brain.reset();
  assert.equal(Brain.reward('nada', 1), 0);
  Brain.choose('style', ['avatar', 'asistente'], { niche: 'trading' }, { reel: 'r1', rand: seeded(3) });
  Brain.forget('r1');
  assert.equal(Brain.reward('r1', 1), 0);
});

test('entiende intenciones de la frase', () => {
  assert.deepEqual(Brain.intents('¿Sabías que el 80% pierde?').sort(), ['numero', 'porcentaje', 'pregunta', 'error'].sort());
  assert.deepEqual(Brain.intents('Hola'), ['general']);
});
