import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeViral, viralScore, spearman, calibrateViralWeights, accountViralHistoryBlock } from '../reel-viral-score.mjs';
import { normalizeReview, qualityDecision } from '../gemini-growth.mjs';

const NOW = Date.parse('2026-12-10T12:00:00Z');
const daysAgo = n => new Date(NOW - n * 24 * 3600_000).toISOString();
const allSeven = { hook3s: 7, hold: 7, payoff: 7, shareTrigger: 7, audio: 7 };

function maturePost(i, { publishedAt = daysAgo(3), likes = 10 + i * 10, type = 'reel' } = {}) {
  return {
    type,
    publishedAt,
    metrics: { views: 1000, likes, comments: 0 },
    quality: { viral: { hook3s: i + 1, hold: 5, payoff: 5, shareTrigger: 5, audio: 10 - i } }
  };
}

test('normalizeViral recorta a 0-10 y deja null faltantes y booleanos', () => {
  const { viral, issues } = normalizeViral({ hook3s: -2, hold: 12, payoff: true, shareTrigger: false }, []);
  assert.deepEqual(viral, { hook3s: 0, hold: 10, payoff: null, shareTrigger: null, audio: null });
  assert.deepEqual(issues, []);
  assert.equal(normalizeViral({ hook3s: null, hold: '', payoff: true, shareTrigger: false, audio: undefined }).viral, null);
  assert.equal(normalizeViral(null).viral, null);
  assert.equal(normalizeViral().viral, null);
});

test('normalizeViral ordena issues por at, descarta sin what, at no numérico queda null y corta en 6', () => {
  const { issues } = normalizeViral({ hook3s: 5 }, [
    { at: 5, what: 'cinco' },
    { at: 1, what: 'uno' },
    { at: 3, what: '' },
    { at: 2, what: 'dos' },
    { at: 4, what: 'cuatro' },
    { at: 6, what: 'seis' },
    { at: 7, what: 'siete' },
    { at: 0, what: 'cero' },
    { what: '   ' },
    null
  ]);
  assert.deepEqual(issues.map(i => i.what), ['cero', 'uno', 'dos', 'cuatro', 'cinco', 'seis']);
  assert.deepEqual(normalizeViral(null, [
    { at: 'tarde', what: 'sin segundo' },
    { at: null, what: 'nulo' },
    { at: '', what: 'vacío' },
    { at: 2, what: 'con segundo' }
  ]).issues, [
    { at: 2, what: 'con segundo' },
    { at: null, what: 'sin segundo' },
    { at: null, what: 'nulo' },
    { at: null, what: 'vacío' }
  ]);
  assert.equal(normalizeViral({ hook3s: [7], hold: 6 }).viral.hook3s, null);
});

test('viralScore promedia x10, ignora null y sin datos da null', () => {
  assert.equal(viralScore(null), null);
  assert.equal(viralScore({}), null);
  assert.equal(viralScore({ hook3s: null, hold: null, payoff: null, shareTrigger: null, audio: null }), null);
  assert.equal(viralScore(allSeven), 70);
  assert.equal(viralScore({ hook3s: 8, hold: null, payoff: 10 }), 90);
});

test('viralScore: el criterio de peso alto manda', () => {
  const viral = { hook3s: 10, hold: 0, payoff: 0, shareTrigger: 0, audio: 0 };
  assert.equal(viralScore(viral), 20);
  assert.equal(viralScore(viral, { hook3s: 3 }), 43);
});

test('spearman: perfecta 1, inversa -1, menos de 3 datos 0', () => {
  assert.equal(spearman([1, 2, 3, 4], [2, 4, 6, 8]), 1);
  assert.equal(spearman([1, 2, 3, 4], [8, 6, 4, 2]), -1);
  assert.equal(spearman([1, 2], [2, 1]), 0);
  assert.equal(spearman([], []), 0);
});

test('calibrateViralWeights: con menos de 8 maduros no calibra y los posts de menos de 36 h no cuentan', () => {
  const pocos = calibrateViralWeights({ posts: Array.from({ length: 3 }, (_, i) => maturePost(i)) }, { now: NOW });
  assert.equal(pocos.calibrated, false);
  assert.equal(pocos.basedOn, 3);
  assert.deepEqual(pocos.weights, { hook3s: 1, hold: 1, payoff: 1, shareTrigger: 1, audio: 1 });

  const recientes = new Date(NOW - 12 * 3600_000).toISOString();
  const conRecientes = {
    posts: [
      ...Array.from({ length: 7 }, (_, i) => maturePost(i)),
      ...Array.from({ length: 3 }, (_, i) => maturePost(i, { publishedAt: recientes }))
    ]
  };
  const r = calibrateViralWeights(conRecientes, { now: NOW });
  assert.equal(r.calibrated, false);
  assert.equal(r.basedOn, 7);
  assert.deepEqual(r.weights, { hook3s: 1, hold: 1, payoff: 1, shareTrigger: 1, audio: 1 });
});

test('calibrateViralWeights: las historias no cuentan para los pesos de los reels', () => {
  const posts = [
    ...Array.from({ length: 7 }, (_, i) => maturePost(i)),
    ...Array.from({ length: 5 }, (_, i) => maturePost(i, { type: 'story' }))
  ];
  const r = calibrateViralWeights({ posts }, { now: NOW });
  assert.equal(r.calibrated, false);
  assert.equal(r.basedOn, 7);
});

test('calibrateViralWeights: hook3s que sube con likes pesa más y audio al revés pesa menos (mínimo 0.25)', () => {
  const posts = Array.from({ length: 10 }, (_, i) => maturePost(i));
  // hook3s = i+1 y likes crecen con i; audio = 10-i va al revés. Vistas constantes.
  const r = calibrateViralWeights({ posts }, { now: NOW });
  assert.equal(r.calibrated, true);
  assert.equal(r.basedOn, 10);
  assert.ok(r.weights.hook3s > 1, `hook3s ${r.weights.hook3s}`);
  assert.equal(r.weights.hook3s, 3);
  assert.ok(r.weights.audio < 1, `audio ${r.weights.audio}`);
  assert.ok(r.weights.audio >= 0.25, `audio ${r.weights.audio}`);
  assert.equal(r.weights.audio, 0.25);
});

test('accountViralHistoryBlock: vacío con menos de 6 reels e incluye mejor y peor gancho con 6+', () => {
  const mk = (views, title, type = 'reel') => ({
    title, type, publishedAt: daysAgo(3),
    metrics: { views, likes: Math.round(views / 10), comments: 0 }
  });
  const reels = [
    mk(100, 'Gancho perdedor'),
    mk(300, 'Gancho flojo'),
    mk(1000, 'Gancho del medio'),
    mk(2000, 'Gancho bueno'),
    mk(5000, 'Gancho muy bueno'),
    mk(10000, 'Gancho ganador')
  ];
  assert.equal(accountViralHistoryBlock({ posts: reels.slice(0, 5) }, { now: NOW }), '');
  assert.equal(accountViralHistoryBlock({ posts: [...reels.slice(0, 5), mk(99999, 'No es reel', 'feed')] }, { now: NOW }), '');

  const block = accountViralHistoryBlock({ posts: reels }, { now: NOW });
  assert.match(block, /Gancho ganador/);
  assert.match(block, /Gancho perdedor/);
});

test('normalizeReview con viral da viralScore y viralCalibrated', () => {
  const r = normalizeReview({ score: 90, viral: allSeven, issues: [{ at: 1.5, what: 'texto tapado' }] }, { calibrated: true });
  assert.deepEqual(r.viral, allSeven);
  assert.equal(r.viralScore, 70);
  assert.equal(r.viralCalibrated, true);
  assert.deepEqual(r.issues, [{ at: 1.5, what: 'texto tapado' }]);

  const conPesos = normalizeReview(
    { score: 90, viral: { hook3s: 10, hold: 0, payoff: 0, shareTrigger: 0, audio: 0 } },
    { weights: { hook3s: 3 }, calibrated: false }
  );
  assert.equal(conPesos.viralScore, 43);
  assert.equal(conPesos.viralCalibrated, false);
});

test('normalizeReview sin viral no agrega viralScore ni viralCalibrated', () => {
  const r = normalizeReview({ score: 90 });
  assert.equal('viral' in r, false);
  assert.equal('viralScore' in r, false);
  assert.equal('viralCalibrated' in r, false);
});

test('qualityDecision: viral bajo frena la aprobación automática; sin viral aprueba como antes', () => {
  const gate = { autoApprove: true, autoApproveScore: 85 };
  const bajo = normalizeReview({ score: 90, viral: { hook3s: 4, hold: 4, payoff: 4, shareTrigger: 4, audio: 4 } });
  assert.equal(bajo.viralScore, 40);
  assert.equal('scores10' in bajo, false);
  assert.equal(qualityDecision(bajo, gate), 'hold');

  const alto = normalizeReview({ score: 90, viral: { hook3s: 8, hold: 8, payoff: 8, shareTrigger: 8, audio: 8 } });
  assert.equal(alto.viralScore, 80);
  assert.equal(qualityDecision(alto, gate), 'approve');

  assert.equal(qualityDecision(normalizeReview({ score: 90 }), gate), 'approve');
});
