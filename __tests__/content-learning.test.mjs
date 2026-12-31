import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  postFormat, retentionOf, summarizeClientLearning, formatLearningBlock
} from '../karen-agency-vercel/api/_shared/content-learning.mjs';
import {
  recordContentOutcome, clientLearningEvents, buildClientLearningBlock, ROLE_FORMAT
} from '../content-learning-loop.mjs';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-20T12:00:00Z');
const daysAgo = (n, now = NOW) => new Date(now - n * DAY).toISOString();

function tmpFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-'));
  return { dir, filePath: path.join(dir, 'content-learning.json') };
}

function publishedPost(hook, metrics, extra = {}) {
  return {
    status: 'published',
    publishedAt: daysAgo(3),
    hook,
    type: 'reel',
    metrics,
    ...extra
  };
}

test('postFormat reconoce reel, historia y carrusel', () => {
  assert.equal(postFormat({ type: 'reel' }), 'reel');
  assert.equal(postFormat({ format: 'story' }), 'historia');
  assert.equal(postFormat({ carouselSlides: [1, 2] }), 'carrusel');
});

test('retentionOf calcula la retención y devuelve null sin duración', () => {
  assert.equal(retentionOf({ avgWatchSec: 5, durationSec: 10 }), 0.5);
  assert.equal(retentionOf({ avgWatchSec: 5 }), null);
});

test('summarizeClientLearning con 7 publicados: 3 winners y 2 losers, primero el más guardado/compartido', () => {
  const base = { views: 1000, reach: 1000, likes: 10, comments: 10 };
  const posts = [
    publishedPost('El que más rindió', { ...base, saved: 100, shares: 100 }),
    publishedPost('Segundo bueno', { ...base, saved: 60, shares: 60 }),
    publishedPost('Tercero bueno', { ...base, saved: 40, shares: 40 }),
    publishedPost('Cuarto', { ...base, saved: 20, shares: 20 }),
    publishedPost('Quinto', { ...base, saved: 10, shares: 10 }),
    publishedPost('Sexto', { ...base, saved: 5, shares: 5 }),
    publishedPost('El más flojo', { ...base, saved: 1, shares: 1 })
  ];
  const s = summarizeClientLearning({ posts }, { now: NOW });
  assert.equal(s.winners.length, 3);
  assert.equal(s.winners[0].hook, 'El que más rindió');
  assert.equal(s.losers.length, 2);
});

test('summarizeClientLearning con 2 publicados no saca losers', () => {
  const posts = [
    publishedPost('Uno', { views: 1000, saved: 50, shares: 50 }),
    publishedPost('Dos', { views: 1000, saved: 5, shares: 5 })
  ];
  const s = summarizeClientLearning({ posts }, { now: NOW });
  assert.deepEqual(s.losers, []);
});

test('los problemas de calidad repetidos se cuentan y el texto va sin punto final', () => {
  const posts = [
    { hook: 'A', quality: { score: 70, problems: ['Subtítulos rápidos.'] } },
    { hook: 'B', quality: { score: 65, problems: ['Subtítulos rápidos.'] } }
  ];
  const s = summarizeClientLearning({ posts }, { now: NOW });
  assert.equal(s.recurringProblems[0].n, 2);
  assert.equal(s.recurringProblems[0].text, 'Subtítulos rápidos');
  assert.ok(!s.recurringProblems[0].text.endsWith('.'));
});

test('un descarte con motivo aparece en discardReasons', () => {
  const posts = [
    { status: 'discarded', discardReason: 'Gancho débil y repetido', hook: 'Idea mala' }
  ];
  const s = summarizeClientLearning({ posts }, { now: NOW });
  assert.ok(s.discardReasons.some(d => d.text.includes('Gancho débil')));
});

test('formatLearningBlock de un cliente sin posts es cadena vacía', () => {
  assert.equal(formatLearningBlock(summarizeClientLearning({ posts: [] }, { now: NOW })), '');
});

test('formatLearningBlock nunca supera maxChars', () => {
  const base = { views: 1000, reach: 1000, likes: 10, comments: 10 };
  const posts = [
    publishedPost('A1', { ...base, saved: 100, shares: 100 }),
    publishedPost('A2', { ...base, saved: 60, shares: 60 }),
    publishedPost('A3', { ...base, saved: 40, shares: 40 }),
    publishedPost('A4', { ...base, saved: 20, shares: 20 }),
    publishedPost('A5', { ...base, saved: 10, shares: 10 }),
    publishedPost('A6', { ...base, saved: 5, shares: 5 }),
    publishedPost('A7', { ...base, saved: 1, shares: 1 }),
    { hook: 'B1', quality: { score: 70, problems: ['Subtítulos rápidos.'] } },
    { hook: 'B2', quality: { score: 70, problems: ['Subtítulos rápidos.'] } },
    { status: 'discarded', discardReason: 'Gancho débil y repetido', hook: 'Idea mala' }
  ];
  const block = formatLearningBlock(summarizeClientLearning({ posts }, { now: NOW }), { maxChars: 300 });
  assert.ok(block.length > 0);
  assert.ok(block.length <= 300, `el bloque mide ${block.length} y debería ser <= 300`);
});

test('recordContentOutcome rechaza kind inválido y guarda kind quality en el archivo temporal', () => {
  const { dir, filePath } = tmpFile();
  try {
    assert.equal(recordContentOutcome({ clientId: 'c1', kind: 'inventado' }, { filePath }), null);
    const ev = recordContentOutcome(
      { clientId: 'c1', kind: 'quality', score: 72, reasons: ['Subtítulos rápidos'] },
      { filePath }
    );
    assert.ok(ev);
    assert.equal(ev.kind, 'quality');
    const events = clientLearningEvents('c1', { filePath });
    assert.equal(events.length, 1);
    assert.equal(events[0].kind, 'quality');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('buildClientLearningBlock con role story_director cae al aprendizaje general si no hay historias medidas', () => {
  const { dir, filePath } = tmpFile();
  try {
    assert.equal(ROLE_FORMAT.story_director, 'historia');
    const client = {
      id: 'c1',
      posts: [
        publishedPost('Reel ganador', { views: 1000, saved: 80, shares: 80 }),
        publishedPost('Reel flojo', { views: 1000, saved: 2, shares: 2 })
      ]
    };
    const block = buildClientLearningBlock(client, { role: 'story_director', filePath, now: NOW });
    assert.notEqual(block, '');
    assert.match(block, /Rindió bien/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('summarizeClientLearning cuenta qué tipo de gancho rinde más y lo dice en el bloque', () => {
  const base = { views: 1000, reach: 1000, likes: 10, comments: 10 };
  const posts = [
    publishedPost('Nadie te dice que el primer paso es chico', { ...base, saved: 90, shares: 90 }),
    publishedPost('Lo que nadie te cuenta de cobrar la seña', { ...base, saved: 70, shares: 70 }),
    publishedPost('Este error te frena las ventas', { ...base, saved: 5, shares: 5 }),
    publishedPost('El error que cometen todos al abrir', { ...base, saved: 3, shares: 3 }),
    publishedPost('Gancho sin fórmula reconocible', { ...base, saved: 50, shares: 50 })
  ];
  const s = summarizeClientLearning({ posts }, { now: NOW });
  assert.deepEqual(s.formulaRanking.map(f => f.formula), ['nadie_te_dice', 'error_caro']);
  assert.equal(s.formulaRanking[0].n, 2);
  const block = formatLearningBlock(s);
  assert.match(block, /Tipo de gancho que más rinde en esta cuenta: «Nadie te lo dice» \(2 medidos\) > «Error caro»/);
});

test('summarizeClientLearning usa la fórmula guardada en el post si la tiene', () => {
  const base = { views: 1000, reach: 1000, likes: 10, comments: 10 };
  const posts = [
    publishedPost('Uno', { ...base, saved: 9 }, { hookFormula: 'mito_real' }),
    publishedPost('Dos', { ...base, saved: 8 }, { hookFormula: 'mito_real' })
  ];
  assert.deepEqual(summarizeClientLearning({ posts }, { now: NOW }).formulaRanking.map(f => f.formula), ['mito_real']);
});
