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

test('audio: setRate 2× achica la voz a la mitad y volver a 1× borra rate', () => {
  const clips = [TL.newClip()];
  const fast = TL.setRate(clips, clips[0].id, 2, 10);
  assert.equal(TL.endOf(fast, 10), 5);
  assert.equal(TL.playingAt(fast, 2, 10, 10, false).src, 4);
  const normal = TL.setRate(fast, fast[0].id, 1, 10);
  assert.equal('rate' in normal[0], false);
  assert.equal(TL.rateOf(normal[0]), 1);
  assert.equal(TL.endOf(normal, 10), 10);
});

test('audio: setRate en un corte del medio corre solo los siguientes', () => {
  const a = TL.newClip({ start: 0, srcIn: 0, dur: 2 });
  const b = TL.newClip({ start: 2, srcIn: 2, dur: 3 });
  const c = TL.newClip({ start: 5, srcIn: 5, dur: 5 });
  const out = TL.setRate([a, b, c], b.id, 2, 10);
  assert.deepEqual(out.map(x => x.start), [0, 2, 3.5]);
  assert.deepEqual(out.map(x => x.dur), [2, 1.5, 5]);
  assert.equal(out[0].id, a.id);
  assert.equal(TL.endOf(out, 10), 8.5);
});

test('audio: splitAt con rate 2× la derecha arranca en srcIn + head×2 y conserva rate', () => {
  const parts = TL.splitAt([TL.newClip({ rate: 2 })], 2, 10, 10, false);
  assert.equal(parts.length, 2);
  assert.deepEqual([parts[0].dur, parts[1].start, parts[1].srcIn, parts[1].dur], [2, 2, 4, 3]);
  assert.equal(parts[1].rate, 2);
  assert.equal(TL.rateOf(parts[1]), 2);
});

test('audio: rippleDelete borra un corte y corre hacia atrás los que siguen', () => {
  const a = TL.newClip({ start: 0, srcIn: 0, dur: 2 });
  const b = TL.newClip({ start: 2, srcIn: 2, dur: 3 });
  const c = TL.newClip({ start: 5, srcIn: 5, dur: 5 });
  const out = TL.rippleDelete([a, b, c], b.id, 10);
  assert.equal(out.length, 2);
  assert.ok(!out.some(x => x.id === b.id));
  assert.deepEqual(out.map(x => x.start), [0, 2]);
  assert.deepEqual([out[0].dur, out[1].srcIn, out[1].dur], [2, 5, 5]);
  // Con pausas entre tramos queda una sola pausa (la de antes del borrado), no dos
  const p = [TL.newClip({ start: 0, dur: 2 }), TL.newClip({ start: 2.2, srcIn: 3, dur: 3 }), TL.newClip({ start: 5.4, srcIn: 7, dur: 2 })];
  assert.deepEqual(TL.rippleDelete(p, p[1].id, 10).map(x => x.start), [0, 2.2]);
});

test('audio: removeSilences no deja tramos en los silencios largos y pega con gap', () => {
  const silences = [{ start: 0, end: 0.5 }, { start: 2, end: 3 }, { start: 9, end: 10 }];
  const out = TL.removeSilences([TL.newClip()], silences, 10, { gap: 0.2 });
  assert.equal(out.length, 2);
  for (const clip of out) {
    const a = clip.srcIn;
    const b = a + TL.clipDuration(clip, 0, 10, false) * TL.rateOf(clip);
    for (const s of silences) {
      // El núcleo quitado es el silencio menos el pad de 0.06 de cada lado.
      const overlap = Math.min(b, s.end - 0.06) - Math.max(a, s.start + 0.06);
      assert.ok(overlap <= 0.001, 'quedan ' + overlap + ' s dentro de un silencio');
    }
  }
  out.slice(1).forEach((clip, i) => assert.ok(Math.abs((clip.start - (out[i].start + out[i].dur)) - 0.2) < 0.001));
  assert.ok(TL.endOf(out, 10) < 10);
  assert.ok(Math.abs(TL.endOf(out, 10) - 7.94) < 0.001);
});

test('audio: srcRangeToReel mapea con rate y devuelve null en un tramo borrado', () => {
  const fast = [TL.newClip({ rate: 2 })];
  assert.equal(TL.reelToSrc(fast, 2, 10), 4);
  assert.deepEqual(TL.srcRangeToReel(fast, 4, 6, 10), { start: 2, end: 3 });
  const holed = [TL.newClip({ srcIn: 0, dur: 2 }), TL.newClip({ start: 2, srcIn: 3, dur: 7 })];
  assert.equal(TL.srcRangeToReel(holed, 2, 3, 10), null);
});
