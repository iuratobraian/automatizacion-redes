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

test('rewardFromPerformance calcula puntaje ponderado sin ReelBrain y premia 2x', () => {
  Brain.reset();
  const prevRb = globalThis.ReelBrain;
  delete globalThis.ReelBrain;
  try {
    Brain.choose('scene', ['ms-error-dialog'], { text: 'Error común' }, { reel: 'p1', explore: 0 });
    Brain.choose('transition', ['zoom-in'], { text: 'avatar' }, { reel: 'p1', explore: 0 });
    // Con iguales vistas, shares/saves/comments pesan mucho más que likes
    const low = Brain.rewardFromPerformance('sin-decisiones', { metrics: { views: 1000, likes: 10 }, baseline: 1000 });
    const high = Brain.rewardFromPerformance('p1', { metrics: { views: 1000, likes: 10, comments: 10, saves: 10, shares: 10 }, baseline: 1000 });
    assert.equal(low.rewarded, 0);
    assert.ok(high.score > low.score, `high=${high.score} debe superar low=${low.score}`);
    assert.equal(high.rewarded, 2);
    // Peso doble: 2 decisiones * 2 pasadas = 4 señales reales
    assert.equal(Brain.summary().counts.real, 4);
    assert.equal(Brain.summary().pending, 0);
  } finally {
    if (prevRb === undefined) delete globalThis.ReelBrain;
    else globalThis.ReelBrain = prevRb;
  }
});

test('rewardFromPerformance delega en ReelBrain y unifiedSummary lo combina', () => {
  Brain.reset();
  const ReelBrain = require('../fabrica de reels/reel-brain.js');
  const mem = new Map();
  const storage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) };
  const rb = ReelBrain.createBrain(storage);
  const prevRb = globalThis.ReelBrain;
  try {
    delete globalThis.ReelBrain;
    const withoutRb = Brain.unifiedSummary();
    assert.equal(withoutRb.reelBrain, null);
    assert.ok('trained' in withoutRb && 'counts' in withoutRb && 'best' in withoutRb);

    globalThis.ReelBrain = rb;
    rb.learnFromEvaluation({ id: 'p2', interactionType: 'pregunta', directorStyle: 'avatar' }, 9);
    Brain.choose('scene', ['ms-quote'], { text: '¿Por qué?' }, { reel: 'p2', explore: 0 });
    const res = Brain.rewardFromPerformance('p2', { metrics: { views: 2000, likes: 20, comments: 15, saves: 10, shares: 5 }, baseline: 1000 });
    assert.ok(res.score > 0 && res.score <= 10);
    assert.equal(res.rewarded, 1);
    const uni = Brain.unifiedSummary();
    assert.ok(uni.reelBrain);
    assert.equal(uni.reelBrain.productions, 1);
    assert.equal(uni.reelBrain.best.interactionType[0].value, 'pregunta');
    assert.equal(uni.reelBrain.best.directorStyle[0].value, 'avatar');
  } finally {
    if (prevRb === undefined) delete globalThis.ReelBrain;
    else globalThis.ReelBrain = prevRb;
  }
});

test('ReelBrain soporta interactionType y directorStyle en FEATURES y promptHints', () => {
  const ReelBrain = require('../fabrica de reels/reel-brain.js');
  const mem = new Map();
  const rb = ReelBrain.createBrain({ getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) });
  rb.learnFromEvaluation({ id: 'r1', interactionType: 'palabra-clave', directorStyle: 'asistente' }, 9.2);
  rb.learnFromEvaluation({ id: 'r2', interactionType: 'encuesta', directorStyle: 'charla' }, 6);
  const hints = rb.promptHints(600);
  assert.match(hints, /palabra-clave/);
  assert.match(hints, /asistente/);
  assert.doesNotMatch(hints, /encuesta/);
  const shortHints = rb.promptHints(30);
  assert.ok(shortHints.length <= 30);
});
