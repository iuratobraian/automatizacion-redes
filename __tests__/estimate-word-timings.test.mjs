// Voz sin tiempos por palabra (VoxStudio/Gemini): las palabras estimadas respetan los silencios reales del audio.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const SRT = require('../fabrica de reels/subtitles.js');
const ND = require('../fabrica de reels/narrative-director.js');

const text = 'Tu negocio pierde clientes todos los días. Respondés tarde y la gente compra en otro lado. Guardá respuestas listas.';
const silences = [{ start: 0, end: 0.3 }, { start: 3.1, end: 3.6 }, { start: 7.2, end: 7.7 }, { start: 10.4, end: 11 }];

test('estimación: ordenada, dentro de la voz y sin palabras partidas por un silencio', () => {
  const w = SRT.estimateWordTimings(text, 11, silences);
  assert.equal(w.length, text.split(' ').length);
  assert.ok(w.every(x => x.estimated));
  for (let i = 0; i < w.length; i++) {
    assert.ok(w[i].end > w[i].start);
    if (i) assert.ok(w[i].start >= w[i - 1].start - 1e-9, 'ordenadas');
    for (const s of silences) assert.ok(!(w[i].start < s.start - 0.01 && w[i].end > s.end + 0.01), `«${w[i].text}» cruza el silencio ${s.start}`);
  }
  assert.ok(w[0].start >= 0.29 && w[w.length - 1].end <= 10.41);
});

test('con palabras estimadas el montaje corta en los silencios reales', () => {
  const w = SRT.estimateWordTimings(text, 11, silences);
  const stages = [{ stage: 'DESARROLLO', start: 0, end: 11, dur: 11, direction: { intensity: 0.5 } }];
  const shots = ND.shotsFromWords(stages, w, { profile: ND.durationProfile(11), seed: 3 });
  assert.ok(shots.length >= 3);
  const cuts = shots.slice(1).map(s => s.start);
  assert.ok(cuts.some(c => silences.some(s => c >= s.start - 0.05 && c <= s.end + 0.05)), `ningún corte en un silencio: ${cuts}`);
});
