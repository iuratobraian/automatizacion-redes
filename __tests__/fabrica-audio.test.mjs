import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const SRT = require('../fabrica de reels/subtitles.js');
const TL = require('../fabrica de reels/audio-timeline.js');
const VOX = require('../fabrica de reels/vox-panel.js');

test('SRT: lee, ignora bloques rotos y vuelve a escribir igual', () => {
  const src = '1\r\n00:00:01,000 --> 00:00:02,500\r\n<i>Hola</i>\r\nmundo\r\n\r\nbasura\r\n\r\n2\n00:00:03,000 --> 00:00:04,000\nChau\n';
  const cues = SRT.parse(src);
  assert.deepEqual(cues, [{ start: 1, end: 2.5, text: 'Hola mundo' }, { start: 3, end: 4, text: 'Chau' }]);
  assert.deepEqual(SRT.parse(SRT.stringify(cues)), cues);
  assert.equal(SRT.textAt(cues, 1.2), 'Hola mundo');
  assert.equal(SRT.textAt(cues, 2.7), '');
});

test('subtítulos desde el guion: cubren la voz sin solaparse y respetan la pausa', () => {
  const cues = SRT.fromScript('Respondés tarde y perdés turnos. Confirmá un día antes.', 6, [{ start: 2.9, end: 3.4 }]);
  assert.equal(cues[0].start, 0);
  assert.equal(cues.at(-1).end, 6);
  cues.slice(1).forEach((c, i) => assert.ok(c.start >= cues[i].end));
  assert.ok(cues.some(c => c.end === 2.9) && cues.some(c => c.start === 3.4));
});

test('detecta silencios', () => {
  const rate = 1000;
  const samples = Float32Array.from({ length: 3000 }, (_, i) => (i >= 1000 && i < 1500 ? 0 : 0.5));
  assert.deepEqual(SRT.detectSilences(samples, rate), [{ start: 1, end: 1.5 }]);
});

test('audio: elegir dónde empieza, cortar y mantener la posición de cada parte', () => {
  const clips = [TL.newClip({ srcIn: 30 })];
  assert.equal(TL.playingAt(clips, 2, 10, 120, true).src, 32);
  const parts = TL.splitAt(clips, 4, 10, 120, true);
  assert.equal(parts.length, 2);
  assert.deepEqual([parts[0].dur, parts[1].start, parts[1].srcIn, parts[1].dur], [4, 4, 34, 6]);
  assert.equal(TL.splitAt(clips, 0.1, 10, 120, true), null);
});

test('audio: la música repite, la voz no', () => {
  const clips = [TL.newClip()];
  assert.equal(TL.playingAt(clips, 7, 10, 5, true).src, 2);
  assert.equal(TL.playingAt(clips, 7, 10, 5, false), null);
  assert.equal(TL.endOf([TL.newClip({ start: 1 })], 5), 6);
});

test('audio: recortar el principio mueve también el punto de inicio del audio', () => {
  const orig = TL.newClip({ start: 2, srcIn: 10, dur: 5 });
  assert.equal(TL.applyDrag(orig, 'left', 3, 4).srcIn, 11);
  assert.equal(TL.applyDrag(orig, 'move', 4, 5).srcIn, 10);
  assert.equal(TL.applyDrag(orig, 'right', 2, 3).dur, 3);
});

test('VoxStudio: prioriza voiceover completo e ignora messages truncados', () => {
  const txt = VOX.buildVoiceScript({
    hook: '¿Te pasa que publicás sin resultados?',
    messages: ['Frase cortada en pant…', 'Otra micro-frase…'],
    reveal: 'El orden importa',
    voiceover: '🔥 ¿Te pasa que publicás sin resultados?.  Ordená tu mensaje en tres pasos claros.. Mirá cómo hacerlo hoy!'
  });
  assert.equal(txt, '¿Te pasa que publicás sin resultados? Ordená tu mensaje en tres pasos claros. Mirá cómo hacerlo hoy!');
  assert.ok(!txt.includes('Frase cortada'));
});

test('VoxStudio: sin voiceover usa secciones completas deduplicadas y sin messages truncados', () => {
  const txt = VOX.buildVoiceScript({
    hook: '¿Por qué perdés clientes en WhatsApp?',
    bridge: 'No es el precio, es el tiempo de respuesta.',
    problem: 'Respondés tarde cuando ya enfriaron.',
    development: 'Cada hora sin respuesta baja la conversión.',
    delivery: 'Respondé en menos de cinco minutos con una plantilla clara.',
    value: 'Respondé en menos de cinco minutos',
    solution: 'con una plantilla clara.',
    reveal: 'Respondé en menos de cinco minutos con una plantilla clara.',
    question: '¿Cuánto tardás hoy en contestar?',
    cta: 'Escribí GUIA y te la pasamos.',
    messages: ['Respondés tarde cuando ya…', 'Cada hora sin respuesta…']
  });
  assert.ok(txt.includes('¿Por qué perdés clientes en WhatsApp? No es el precio, es el tiempo de respuesta.'));
  assert.ok(txt.includes('¿Cuánto tardás hoy en contestar? Escribí GUIA y te la pasamos.'));
  assert.ok(!txt.includes('…'));
  assert.equal(txt.match(/Respondé en menos de cinco minutos con una plantilla clara/g)?.length, 1);
});

test('VoxStudio: reel manual simple une hook, messages, reveal y cta respetando signos', () => {
  const txt = VOX.buildVoiceScript({
    hook: '¿Sabías esto?',
    hook2: 'Prestá atención.',
    messages: ['Primer punto clave', '¡Segundo punto importante!'],
    reveal: 'Así lo resolvés rápido.',
    cta: 'Guardá este reel'
  });
  assert.equal(txt, '¿Sabías esto? Prestá atención. Primer punto clave. ¡Segundo punto importante! Así lo resolvés rápido. Guardá este reel');
});
