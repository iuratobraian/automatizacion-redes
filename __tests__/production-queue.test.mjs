// Prueba G (lote): estados por reel, un fallo no afecta a los demás, reintento y recarga.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const PQ = require('../fabrica de reels/production-queue.js');

test('cada reel avanza por sus etapas con historial e intentos', () => {
  const r = {};
  PQ.mark(r, 'pendiente');
  PQ.mark(r, 'analisis');
  PQ.mark(r, PQ.fromProgress(0.5, '🔎 Buscando video HD (1/4): PROBLEMA…'), 'buscando');
  PQ.mark(r, PQ.fromProgress(0.9, '🎵 Aplicando música, gráficos y subtítulos…'));
  assert.equal(r.production.stage, 'edicion');
  assert.equal(r.production.attempts, 1);
  assert.deepEqual(r.production.history.map(h => h.stage), ['pendiente', 'analisis', 'material', 'edicion']);
});

test('el control de calidad decide listo o intervención', () => {
  const ok = {};
  PQ.afterQc(ok, { status: 'aprobado-con-observaciones', score: 88, issues: [{ code: 'hook-tarde' }], critical: [] });
  assert.equal(ok.production.stage, 'listo');
  assert.equal(ok.production.qc.score, 88);
  const bad = {};
  PQ.afterQc(bad, { status: 'rechazado', score: 60, issues: [{ code: 'voz-cortada' }], critical: [{ message: 'La voz termina después del reel.' }] });
  assert.equal(bad.production.stage, 'intervencion');
  assert.match(bad.production.error, /voz termina/);
});

test('un error en un reel no toca a los demás y se puede reintentar', () => {
  const rows = [{}, {}, {}];
  rows.forEach(r => PQ.mark(r, 'pendiente'));
  PQ.mark(rows[0], 'listo');
  PQ.fail(rows[1], new Error('Pixabay no respondió'));
  const sum = PQ.summary(rows);
  assert.equal(sum.counts.listo, 1);
  assert.equal(sum.counts.error, 1);
  assert.equal(sum.counts.pendiente, 1);
  assert.equal(sum.failed, 1);
  assert.equal(PQ.canRetry(rows[1]), true);
  assert.equal(PQ.canRetry(rows[0]), false);
  PQ.mark(rows[1], 'analisis');
  assert.equal(rows[1].production.attempts, 1);
  assert.equal(rows[1].production.error, undefined, 'al reintentar se limpia el error');
});

test('al recargar, lo que estaba en curso o listo (sin clips) vuelve a pendiente; lo grabado y lo fallido se conservan', () => {
  const rows = [{}, {}, {}, {}];
  PQ.mark(rows[0], 'material');
  PQ.mark(rows[1], 'listo');
  PQ.mark(rows[2], 'entregado');
  PQ.fail(rows[3], 'x');
  const n = PQ.normalizeAfterReload(JSON.parse(JSON.stringify(rows)).map((r, i) => Object.assign(rows[i], r)));
  assert.equal(n, 2);
  assert.deepEqual(rows.map(r => r.production.stage), ['pendiente', 'pendiente', 'entregado', 'error']);
});

test('«Generando voz en off y subtítulos» cuenta como análisis, no edición', () => {
  assert.equal(PQ.fromProgress(0.12, '🎙 Generando voz en off neural y subtítulos…'), 'analisis');
  assert.equal(PQ.fromProgress(0.9, '🎵 Aplicando música, gráficos y subtítulos…'), 'edicion');
});
