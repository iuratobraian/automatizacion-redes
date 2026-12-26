import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Brain = require('../fabrica de reels/director-brain.js');
globalThis.DirectorBrain = Brain;
const Mind = require('../fabrica de reels/director-mind.js');

// Catálogo chico de mentira: error → ms-error-dialog, % → ms-progress-ring, pregunta → ms-quote
const sceneOptions = text => {
  const t = String(text).toLowerCase();
  const out = [];
  if (/error|riesgo|nunca|perd/.test(t)) out.push({ id: 'ms-error-dialog', rank: 0 }, { id: 'ms-stamp', rank: 1 });
  if (/%/.test(t)) out.push({ id: 'ms-progress-ring', rank: 0 });
  if (/[?¿]/.test(t)) out.push({ id: 'ms-quote', rank: 1 });
  return out;
};
const deps = { sceneOptions, hasScene: () => true, hasTemplate: () => true };

test('el conocimiento base enseña qué escena va con cada intención', () => {
  Brain.reset();
  const n = Mind.pretrain(deps);
  assert.ok(n > 100, `estudió ${n} ejemplos`);
  const ctx = { text: 'El error que te hace perder plata', niche: 'trading' };
  assert.ok(Brain.predict(ctx, 'scene', 'ms-error-dialog') > Brain.predict(ctx, 'scene', 'ms-progress-ring') + 0.2);
  assert.ok(Brain.predict({ text: '¿Por qué entrás tarde?' }, 'template', 'pregunta-directa') > Brain.predict({ text: '¿Por qué entrás tarde?' }, 'template', 'hud-metrica'));
  assert.ok(Brain.summary().counts.base > 0);
  assert.equal(Mind.pretrain(deps), 0, 'no se repite');
});

test('con el conocimiento base, elige la escena correcta sin reglas', () => {
  Brain.reset();
  Mind.pretrain(deps);
  const opts = ['ms-progress-ring', 'ms-error-dialog', 'ms-quote'].map(id => ({ id, prior: 0 }));
  const id = Brain.choose('scene', opts, { text: 'Nunca entres sin stop, es el riesgo más grande' }, { explore: 0 });
  assert.equal(id, 'ms-error-dialog');
});

test('la autocrítica juzga sus elecciones y explica lo que pensó', () => {
  Brain.reset();
  Brain.choose('scene', ['ms-progress-ring'], { text: 'El error más caro' }, { reel: 'r1', explore: 0 });
  const row = {
    hook: 'Gancho corto', cfg: { reelLength: 'corto' },
    clips: [{ transition: 'none', avatar: true }, { transition: 'whip-pan' }, { transition: 'whip-pan', avatar: true }],
    directorPlan: { total: 24, beats: [{ kind: 'avatar', start: 0, dur: 3 }, { kind: 'broll', start: 3, dur: 3 }, { kind: 'cta', start: 6, dur: 3 }] }
  };
  const { score, thoughts } = Mind.critique(row, 'r1', { sceneOptions });
  assert.ok(score > 0 && score < 1);
  assert.ok(thoughts.some(t => /no encaja/.test(t)), thoughts.join(' | '));
  assert.ok(thoughts.some(t => /Repetí la misma transición/.test(t)));
  assert.ok(Brain.summary().counts.self > 0);
});

test('aprende de tus correcciones: lo que cambiaste sube y lo suyo baja', () => {
  Brain.reset();
  const row = {
    clips: [{ transition: 'none', avatar: true }, { transition: 'whip-pan' }, { transition: 'light-leak', avatar: true }],
    cfg: { dynamicFx: [{ id: 'f1', modelId: 'ms-quote', start: 3.2, autoDirector: true }] },
    directorPlan: { beats: [{ kind: 'broll', start: 3, dur: 3, text: 'El error más caro' }] }
  };
  row.__dirSnapshot = Mind.snapshot(row);
  const ctx = { niche: 'general', style: 'avatar', text: 'avatar', position: 2 / 3, prev: 'whip-pan' };
  const beforeLeak = Brain.predict(ctx, 'transition', 'light-leak');
  const beforeZoom = Brain.predict(ctx, 'transition', 'zoom-in');
  row.clips[2].transition = 'zoom-in';
  row.cfg.dynamicFx[0].modelId = 'ms-error-dialog';
  const lessons = Mind.learnFromEdits(row, 'general');
  assert.ok(lessons.length >= 2, lessons.join(' | '));
  assert.ok(Brain.predict(ctx, 'transition', 'zoom-in') > beforeZoom);
  assert.ok(Brain.predict(ctx, 'transition', 'light-leak') < beforeLeak);
  assert.equal(Mind.learnFromEdits(row, 'general').length, 0, 'no cuenta dos veces lo mismo');
  assert.ok(Brain.summary().counts.edits > 0);
});
