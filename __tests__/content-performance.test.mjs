// Rendimiento de contenido por tipo A-G, formato y pilar, contra la mediana de la cuenta.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildContentPerformance, contentTypeCodeOf, parseAvatarPhrasesHeader, hookStyleOf } from '../karen-agency-vercel/api/_shared/content-performance.mjs';

const NOW = Date.parse('2026-12-20T12:00:00Z');
const DAY = 86_400_000;
const ago = (days, hours = 0) => new Date(NOW - days * DAY - hours * 3_600_000).toISOString();

function makePost(overrides = {}) {
  return {
    id: 'p1',
    status: 'published',
    type: 'feed',
    publishedAt: ago(10),
    reach: 1000,
    saved: 100,
    ...overrides
  };
}

test('sin posts con reach: coverage.measured 0 y aviso de que todavía no hay números de Meta', () => {
  const result = buildContentPerformance({
    posts: [
      makePost({ id: 'sin_reach', reach: null, saved: null }),
      makePost({ id: 'reach_cero', publishedAt: ago(5), reach: 0, saved: 10 })
    ]
  }, { now: NOW });

  assert.equal(result.coverage.measured, 0);
  assert.ok(result.insights.some(s => s.includes('Todavía no hay publicaciones con números de Meta')));
  assert.deepEqual(result.top, []);
  assert.deepEqual(result.bottom, []);
});

test('ignora no publicados, historias, duplicados, de menos de 48 h y fuera de la ventana', () => {
  const result = buildContentPerformance({
    posts: [
      makePost({ id: 'valid', reach: 1000 }),
      makePost({ id: 'draft', status: 'scheduled', reach: 99999 }),
      makePost({ id: 'story', type: 'story', reach: 99999 }),
      makePost({ id: 'dup', duplicateOf: 'valid', reach: 99999 }),
      makePost({ id: 'recent', publishedAt: ago(1), reach: 99999 }),
      makePost({ id: 'old', publishedAt: ago(31), reach: 99999 })
    ]
  }, { now: NOW, days: 30 });

  assert.equal(result.coverage.measured, 1);
  assert.equal(result.coverage.published, 1);
  assert.deepEqual(result.top.map(p => p.id), ['valid']);
});

test('tipo C fuerte y tipo B flojo: verdicts, winners e insight con la etiqueta de la Biblia', () => {
  const strongC = [0, 1, 2].map(i => makePost({ id: `c${i}`, contentType: 'C', publishedAt: ago(3 + i), reach: 10000, saved: 1000 }));
  const weakB = [0, 1, 2].map(i => makePost({ id: `b${i}`, contentType: 'B', publishedAt: ago(6 + i), reach: 1000, saved: 10 }));
  const untyped = [0, 1].map(i => makePost({ id: `s${i}`, publishedAt: ago(9 + i), reach: 5000, saved: 250 }));

  const result = buildContentPerformance({ posts: [...strongC, ...weakB, ...untyped] }, { now: NOW });

  const byCode = Object.fromEntries(result.byContentType.map(g => [g.code, g]));
  assert.equal(byCode.C.verdict, 'funciona');
  assert.equal(byCode.C.n, 3);
  assert.equal(byCode.B.verdict, 'flojo');
  assert.equal(byCode.B.n, 3);
  assert.ok(result.winners.includes('C'));
  assert.ok(!result.winners.includes('B'));
  assert.ok(result.insights.join('\n').includes('C · Mitos'));
  assert.equal(result.coverage.measured, 8);
});

test('grupo con 2 posts: verdict pocos_datos', () => {
  const result = buildContentPerformance({
    posts: [
      makePost({ id: 'd1', contentType: 'D', reach: 9000, saved: 900 }),
      makePost({ id: 'd2', contentType: 'D', publishedAt: ago(7), reach: 8000, saved: 800 })
    ]
  }, { now: NOW });

  const groupD = result.byContentType.find(g => g.code === 'D');
  assert.equal(groupD.n, 2);
  assert.equal(groupD.verdict, 'pocos_datos');
});

test('top ordenado por index descendente y bottom sin repetir ids de top (6 posts, limit 5)', () => {
  const posts = [1, 2, 3, 4, 5, 6].map(i => makePost({
    id: `r${i}`,
    publishedAt: ago(3 + i),
    reach: i * 1000,
    saved: i * 100
  }));

  const result = buildContentPerformance({ posts }, { now: NOW, limit: 5 });

  assert.equal(result.top.length, 5);
  assert.deepEqual(result.top.map(p => p.id), ['r6', 'r5', 'r4', 'r3', 'r2']);
  for (let i = 1; i < result.top.length; i++) {
    assert.ok(result.top[i - 1].index >= result.top[i].index);
  }
  const topIds = new Set(result.top.map(p => p.id));
  assert.ok(result.bottom.every(p => !topIds.has(p.id)));
  assert.deepEqual(result.bottom.map(p => p.id), ['r1']);
});

test('hook: se toma de producedReels por producedReelId o por postId', () => {
  const result = buildContentPerformance({
    posts: [
      makePost({ id: 'hp1', producedReelId: 'pr1', reach: 5000, saved: 500 }),
      makePost({ id: 'hp2', publishedAt: ago(6), reach: 4000, saved: 400 })
    ],
    producedReels: [
      { id: 'pr1', hook: 'El error que arruina tu piel' },
      { id: 'pr2', postId: 'hp2', hook: 'Dejá de hacer esto antes de dormir' }
    ]
  }, { now: NOW });

  const byId = Object.fromEntries(result.top.map(p => [p.id, p]));
  assert.equal(byId.hp1.hook, 'El error que arruina tu piel');
  assert.equal(byId.hp2.hook, 'Dejá de hacer esto antes de dormir');
});

test('filter propio reemplaza la ventana de días', () => {
  const result = buildContentPerformance({
    posts: [
      makePost({ id: 'old_custom', pillar: 'ventana-propia', publishedAt: ago(90), reach: 3000, saved: 300 }),
      makePost({ id: 'recent_other', pillar: 'otro', publishedAt: ago(10), reach: 9000, saved: 900 })
    ]
  }, { now: NOW, days: 60, filter: p => p.pillar === 'ventana-propia' });

  assert.equal(result.window, 'custom');
  assert.equal(result.coverage.measured, 1);
  assert.equal(result.coverage.published, 1);
  assert.deepEqual(result.top.map(p => p.id), ['old_custom']);
});

test('contentTypeCodeOf: código, etiqueta larga, id y casos sin tipo', () => {
  assert.equal(contentTypeCodeOf({ contentType: 'C' }), 'C');
  assert.equal(contentTypeCodeOf({ contentType: 'C · Mitos y realidades' }), 'C');
  assert.equal(contentTypeCodeOf({ contentType: 'mitos-realidades' }), 'C');
  assert.equal(contentTypeCodeOf({ contentType: 'Comercial' }), '');
  assert.equal(contentTypeCodeOf({ contentType: '' }), '');
});

test('retención por gancho: % visto, estilo de gancho y apertura del avatar (con el reel viejo fuera de producedReels)', () => {
  const reel = (id, hook, avgWatchSec, durationSec, avatarPhrases) => makePost({ id, type: 'reel', hook, avgWatchSec, durationSec, avatarPhrases });
  const OPEN_A = 'Esto te va a ahorrar horas';
  const OPEN_B = 'Mirá lo que me pasó hoy';
  const result = buildContentPerformance({
    posts: [
      reel('r1', '¿Por qué tu cliente no vuelve?', 12, 15, [OPEN_A, 'Seguí mirando']),
      reel('r2', '¿Cuánto tardás en contestar?', 11, 15, [OPEN_A]),
      reel('r3', '¿Qué pasa si subís el precio?', 13, 15, [OPEN_A]),
      // Largo: más segundos vistos pero menor % visto; no debe ganar por durar más
      reel('r4', 'Tu vidriera vende sola', 15, 45, [OPEN_B]),
      reel('r5', 'El local que nadie mira', 6, 20, [OPEN_B]),
      reel('r6', 'Cambiar la luz cambia todo', 5, 20, [OPEN_B]),
      // Sin hook en el post: se toma del reel producido
      makePost({ id: 'r7', type: 'reel', avgWatchSec: 4, durationSec: 20, producedReelId: 'prod_7' })
    ],
    producedReels: [{ id: 'prod_7', hook: 'Un detalle que espanta clientes', avatarPhrases: [OPEN_B] }]
  }, { now: NOW });
  const hr = result.hookRetention;
  assert.equal(hr.metric, 'porcentaje_visto');
  assert.equal(hr.measured, 7);
  assert.equal(hr.withAvatar, 7);
  assert.equal(hr.top[0].id, 'r3', 'gana el que más % retiene, no el más largo');
  assert.equal(hr.top[0].watchedPct, 86.67);
  assert.notEqual(hr.top[0].id, 'r4');
  assert.equal(hr.bottom[0].id, 'r7');
  assert.equal(hr.bottom[0].hook, 'Un detalle que espanta clientes');
  const preguntas = hr.byHookStyle.find(g => g.key === 'pregunta');
  assert.equal(preguntas.n, 3);
  assert.equal(preguntas.verdict, 'funciona');
  const a = hr.byAvatarOpener.find(g => g.key === OPEN_A);
  const b = hr.byAvatarOpener.find(g => g.key === OPEN_B);
  assert.ok(a.retentionIndex > b.retentionIndex);
  assert.equal(b.n, 4);
  assert.ok(result.insights.some(s => s.includes('«pregunta»')));
  assert.ok(result.insights.some(s => s.includes(OPEN_A)));
});

test('retención: sin duraciones usa segundos y con pocos reels no da veredicto', () => {
  const result = buildContentPerformance({
    posts: [makePost({ id: 'a', type: 'reel', hook: '3 errores al vender', avgWatchSec: 9 }), makePost({ id: 'b', type: 'reel', hook: 'Hoy cerramos tarde', avgWatchSec: 5 })]
  }, { now: NOW });
  assert.equal(result.hookRetention.metric, 'segundos');
  assert.equal(result.hookRetention.top[0].id, 'a');
  assert.ok(result.hookRetention.byHookStyle.every(g => g.verdict === 'pocos_datos'));
});

test('frases del avatar desde la cabecera: solo textos, sin repetir, máximo 6 de 140', () => {
  const enc = v => encodeURIComponent(JSON.stringify(v));
  assert.deepEqual(parseAvatarPhrasesHeader(enc(['Hola  mundo', 'Hola mundo', 3, { a: 1 }, '', 'Otra'])), ['Hola mundo', 'Otra']);
  assert.equal(parseAvatarPhrasesHeader(enc(Array.from({ length: 9 }, (_, i) => `frase ${i}`))).length, 6);
  assert.equal(parseAvatarPhrasesHeader(enc(['x'.repeat(300)]))[0].length, 140);
  assert.deepEqual(parseAvatarPhrasesHeader('%E0%A4%A'), []);
  assert.deepEqual(parseAvatarPhrasesHeader(enc({ no: 'lista' })), []);
  assert.deepEqual(parseAvatarPhrasesHeader(undefined), []);
});

test('estilo de gancho', () => {
  assert.equal(hookStyleOf('El error que te hace perder clientes'), 'error o mito');
  assert.equal(hookStyleOf('¿Cuánto tardás en contestar?'), 'pregunta');
  assert.equal(hookStyleOf('3 señales de que tu cliente ya decidió'), 'número o lista');
  assert.equal(hookStyleOf('Imaginá que entra una clienta enojada'), 'historia o escena');
  assert.equal(hookStyleOf('No es el precio, es cómo lo decís'), 'contraste');
  assert.equal(hookStyleOf('Tu vidriera vende sola'), 'afirmación');
  assert.equal(hookStyleOf(''), '');
});
