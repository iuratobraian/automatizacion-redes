import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const code = fs.readFileSync(new URL('../fabrica de reels/assistant-director.js', import.meta.url), 'utf8');
const ctx = { console };
ctx.globalThis = ctx;
vm.runInNewContext(code, ctx);
const AD = ctx.__AssistantDirectorForTests;

const row = {
  hook: '¿Por qué tu cuenta no crece?',
  problem: 'Publicás todos los días y las visitas no suben. Eso desgasta a cualquiera.',
  development: 'El algoritmo mira cuánto tiempo se quedan viendo tu video antes de pasar al siguiente.',
  value: 'Si los primeros tres segundos no atrapan, el resto del video no importa.',
  delivery: 'Arrancá cada video con la pregunta que tu cliente se hace en voz alta.',
  application: 'Hoy mismo revisá tus últimos cinco videos y mirá dónde se van las personas.',
  reveal: 'La retención manda más que la frecuencia de publicación en tu cuenta.'
};

test('narrationBlocks: usa los bloques de la IA y completa con el guion sin repetir', () => {
  const own = AD.narrationBlocks({ ...row, assistantBlocks: [{ title: 'El error', voice: 'Publicar mucho sin mirar la retención te deja estancado.' }] }, 3);
  assert.equal(own.length, 3);
  assert.equal(own[0].title, 'El error');
  assert.equal(new Set(own.map(b => b.voice)).size, 3);
  const largo = AD.narrationBlocks(row, 6);
  assert.ok(largo.length >= 5, `solo ${largo.length}`);
});

test('classifyCue y pickCues: gancho del avatar abre, gesto cierra, clon da el pie', () => {
  assert.equal(AD.classifyCue({ avatarPhrase: '¿Sabías esto?' }), 'gancho');
  assert.equal(AD.classifyCue({ avatarRole: 'closer', avatarPhrase: 'Seguime' }), 'cierre');
  assert.equal(AD.classifyCue({ clonePhrase: 'Escuchá esto.' }), 'arranque');
  assert.equal(AD.classifyCue({ clonePhrase: 'Y aparte...' }), 'pie');
  assert.equal(AD.classifyCue({ clonePhrase: 'Seguime para más de esto.' }), 'cierre');
  assert.equal(AD.classifyCue({ clonePhrase: 'Hola | chau' }), 'otro');
  const items = [
    { url: 'a', avatarPhrase: 'Tu cuenta no crece por esto' },
    { url: 'b', clonePhrase: 'Y aparte...' },
    { url: 'c', avatarRole: 'closer', avatarPhrase: 'Comentá GUÍA' },
    { url: 'd', clonePhrase: 'Escuchá esto.', cloneType: 'complete' }
  ];
  const corto = AD.pickCues(items, { length: 'corto', rnd: () => 0 });
  assert.equal(corto.opener.url, 'a');
  assert.equal(corto.closer.url, 'c');
  // El avatar vuelve entre explicaciones también en el corto
  assert.equal(corto.mids.map(x => x.url).join(','), 'b');
  assert.equal(AD.pickCues(items, { length: 'largo', rnd: () => 0 }).mid.url, 'b');
  // Solo el clon: abre, da el pie y cierra él mismo
  const clon = AD.pickCues([
    { url: 'k1', clonePhrase: 'Escuchá esto.' }, { url: 'k2', clonePhrase: 'Y aparte...' }, { url: 'k3', clonePhrase: 'Seguime para más de esto.' }
  ], { length: 'corto', rnd: () => 0 });
  assert.deepEqual([clon.opener.url, clon.mids.map(x => x.url).join(','), clon.closer.url], ['k1', 'k2', 'k3']);
  // Sin frase de cierre: igual cierra con otra frase suelta (antes el avatar salía una sola vez)
  const sinCierre = AD.pickCues([
    { url: 'a', avatarPhrase: 'Tu cuenta no crece por esto' },
    { url: 'e', avatarPhrase: 'La clave está en los primeros segundos' },
    { url: 'f', clonePhrase: 'Y aparte...' },
    { url: 'g', clonePhrase: 'Pasa que nadie lo mide' }
  ], { length: 'corto', rnd: () => 0 });
  assert.ok(sinCierre.closer, 'sin cierre');
  assert.equal([sinCierre.opener, ...sinCierre.mids, sinCierre.closer].length, 4);
  // No repite la misma frase en dos clips
  const dup = AD.pickCues([{ url: 'a', avatarPhrase: 'Hola esto es así' }, { url: 'a2', avatarPhrase: 'Hola esto es así' }], { rnd: () => 0 });
  assert.equal(dup.mids.length + (dup.closer ? 1 : 0), 0);
  assert.equal(AD.pickCues([{ url: 'x', clonePhrase: 'Y aparte...' }]), null);
});

test('planTimeline: avatar → explicaciones con apoyo → pie → cierre, voz en su lugar', () => {
  const cues = { opener: { mediaIndex: 0, dur: 2.5 }, mid: { mediaIndex: 1, dur: 2 }, closer: { mediaIndex: 2, dur: 2.2 } };
  const blocks = [1, 2, 3, 4].map(k => ({ title: `Punto ${k}`, dur: 4 }));
  const fillers = [{ mediaIndex: 3, duration: 20 }];
  const tl = AD.planTimeline({ cues, blocks, fillers, length: 'largo', transitions: ['zoom-in'] });
  const kinds = tl.beats.map(b => (b.kind === 'avatar' ? b.role : 'b'));
  assert.equal(kinds[0], 'opener');
  assert.equal(kinds.at(-1), 'closer');
  assert.ok(kinds.includes('mid'));
  assert.equal(tl.voiceAt.length, 4);
  assert.ok(Math.abs(tl.voiceAt[0] - 2.65) < 0.01);
  // Cada explicación entra completa en su tramo de apoyo
  blocks.forEach((b, k) => {
    const span = tl.beats.filter(x => x.block === k).reduce((a, x) => a + x.dur, 0);
    assert.ok(span >= b.dur, `bloque ${k}: ${span}`);
  });
  // El apoyo avanza (no vuelve atrás) y la primera toma tras el avatar lleva transición
  const broll = tl.clips.filter(c => !c.avatar);
  for (let k = 1; k < broll.length; k++) assert.ok(broll[k].trimStart >= broll[k - 1].trimStart);
  assert.equal(broll[0].allowAvatarTransition, true);
  assert.equal(broll[0].transition, 'zoom-in');
  assert.ok(Math.abs(tl.total - tl.clips.reduce((a, c) => a + c.trimEnd - c.trimStart, 0)) < 0.05);
  // Varios pies: avatar → explica → avatar → explica …, nunca dos avatares seguidos
  const many = AD.planTimeline({ cues: { ...cues, mids: [{ mediaIndex: 4, dur: 2 }, { mediaIndex: 5, dur: 2 }] }, blocks: blocks.slice(0, 3), fillers, length: 'corto' });
  const seq = many.beats.map(b => (b.kind === 'avatar' ? 'A' : 'b')).join('').replace(/b+/g, 'b');
  assert.equal(seq, 'AbAbAbA');
});

test('shiftWordTimings y encodeWav', () => {
  const w = AD.shiftWordTimings([{ at: 2, wordTimings: [{ text: 'hola', start: 0.1, end: 0.4 }] }, { at: 10, wordTimings: [{ text: 'chau', start: 0, end: 0.3 }] }]);
  assert.deepEqual(w.map(x => [x.text, x.start]), [['hola', 2.1], ['chau', 10]]);
  const wav = new DataView(AD.encodeWav(new Float32Array([0, 1, -1]), 24000));
  assert.equal(wav.byteLength, 44 + 6);
  assert.equal(wav.getUint32(24, true), 24000);
  assert.equal(wav.getInt16(46, true), 32767);
});

test('planTimeline: sin material abre otra copia del video en vez de volver atrás', () => {
  let next = 10;
  const tl = AD.planTimeline({
    cues: { opener: { mediaIndex: 0, dur: 2 } },
    blocks: [{ title: 'A', dur: 5 }, { title: 'B', dur: 5 }],
    fillers: [{ mediaIndex: 1, duration: 4 }],
    onExhausted: f => ({ mediaIndex: next++, duration: f.duration })
  });
  const last = new Map();
  for (const c of tl.clips.filter(c => !c.avatar)) {
    assert.ok(c.trimStart >= (last.get(c.mediaIndex) ?? 0), `vuelve atrás en ${c.mediaIndex}`);
    last.set(c.mediaIndex, c.trimEnd);
  }
  assert.ok(next > 10);
});

test('pickCues con fit: no usa una frase de otro tema; los cierres sirven para todo', () => {
  const fit = p => (/ego/i.test(p) ? { fits: false, score: 0 } : /stop/i.test(p) ? { fits: true, score: 1.5 } : { fits: true, score: 0 });
  const items = [
    { url: 'ego', avatarPhrase: 'El precio no negocia con tu ego' },
    { url: 'stop', avatarPhrase: 'Dejá de operar sin stop siempre' },
    { url: 'c', avatarRole: 'closer', avatarPhrase: 'Seguime' },
    { url: 'b', clonePhrase: 'Y aparte...' }
  ];
  const r = AD.pickCues(items, { length: 'corto', rnd: () => 0, fit });
  assert.equal(r.opener.url, 'stop');
  assert.ok(![r.opener, ...r.mids, r.closer].some(x => x && x.url === 'ego'), 'nunca la de otro tema');
  assert.equal(r.closer.url, 'c');
  // Si solo hay frases de otro tema, no hay con qué abrir
  assert.equal(AD.pickCues([items[0]], { fit }), null);
});

test('narrationBlocks: la voz plantea la situación y la idea clave del guion (hook y hook2)', () => {
  const trading = {
    hook: 'Ves una vela subir rápido y entrás por miedo a quedarte afuera.',
    hook2: 'No es oportunidad: es ansiedad de perderte algo, y entrar sin plan convierte esa emoción en una decisión cara.',
    problem: 'Operar porque el precio ya se movió te hace entrar tarde, con el stop mal puesto y sin margen.',
    development: 'Imaginá que ves una subida fuerte en el gráfico y sentís que se te escapa el tren.',
    delivery: 'Antes de entrar, preguntate si esa operación estaba en tu plan de ayer.'
  };
  const blocks = AD.narrationBlocks(trading, 4);
  const said = blocks.map(b => b.voice).join(' ');
  assert.ok(said.startsWith('Ves una vela subir rápido'), said);
  assert.ok(said.includes('No es oportunidad: es ansiedad de perderte algo'), 'la idea clave tiene que decirse');
  assert.ok(said.includes('preguntate si esa operación estaba en tu plan'), 'y lo que hay que hacer');
});

test('pickCues: el avatar abre con un gancho y vuelve con conectores entre los bloques de la asistente', () => {
  const items = [
    { url: 'c1', avatarPhrase: 'Te explico por qué pasa esto', avatarUniversal: true },
    { url: 'g1', avatarPhrase: 'Nadie habla de esto y debería', avatarUniversal: true },
    { url: 'c2', avatarPhrase: 'Pero ojo, hay algo más', avatarUniversal: true },
    { url: 'c3', avatarPhrase: 'Y acá viene lo importante', avatarUniversal: true },
    { url: 'z', avatarPhrase: 'Seguime para más de esto', avatarRole: 'closer' }
  ];
  const r = AD.pickCues(items, { length: 'largo', rnd: () => 0 });
  assert.equal(r.opener.url, 'g1', 'un conector no abre');
  assert.equal(r.closer.url, 'z');
  assert.equal(r.mids.map(x => x.url).sort().join(','), 'c1,c2,c3');
});

test('planTimeline y pauseCutsFromWords: cortes de B-roll en pausas reales de voz y fallback sin wordTimings', () => {
  // Bloque de 6.0 s (+0.15 lead +0.35 pad = 6.50 s) con pausas marcadas en 2.10 s y 4.45 s (relativo a voz)
  const wordTimings = [
    { text: 'Cuando', start: 0.0, end: 0.4 },
    { text: 'armás', start: 0.42, end: 0.85 },
    { text: 'tu', start: 0.87, end: 1.05 },
    { text: 'rutina,', start: 1.07, end: 1.85 },
    // pausa de 0.50 s (1.85 → 2.35, centro = 2.10; en bloque = 2.25)
    { text: 'evitá', start: 2.35, end: 2.85 },
    { text: 'saltear', start: 2.88, end: 3.4 },
    { text: 'el', start: 3.42, end: 3.6 },
    { text: 'descanso.', start: 3.62, end: 4.2 },
    // pausa de 0.50 s (4.20 → 4.70, centro = 4.45; en bloque = 4.60)
    { text: 'Ahí', start: 4.7, end: 5.05 },
    { text: 'es', start: 5.08, end: 5.25 },
    { text: 'donde', start: 5.28, end: 5.6 },
    { text: 'mejorás.', start: 5.62, end: 6.0 }
  ];
  const cuts = AD.pauseCutsFromWords(wordTimings, 6.0, { min: 1.4, max: 3.8 });
  assert.deepEqual([...cuts], [2.1, 2.35, 1.55]);
  assert.equal(AD.pauseCutsFromWords(wordTimings.slice(0, 3), 6.0), null);

  const cues = { opener: { mediaIndex: 0, dur: 2.0 } };
  const fillers = [{ mediaIndex: 1, duration: 20 }];
  const withWords = AD.planTimeline({ cues, blocks: [{ title: 'Rutina', dur: 6.0, wordTimings }], fillers });
  const brollW = withWords.beats.filter(x => x.kind === 'broll');
  assert.equal(brollW.length, 3);
  // Corte 1 en 2.0 + 0.15 + 2.10 = 4.25; corte 2 en 2.0 + 0.15 + 4.45 = 6.60
  assert.ok(Math.abs((brollW[0].start + brollW[0].dur) - 4.25) < 0.02, `corte 1: ${brollW[0].start + brollW[0].dur}`);
  assert.ok(Math.abs((brollW[1].start + brollW[1].dur) - 6.6) < 0.02, `corte 2: ${brollW[1].start + brollW[1].dur}`);
  assert.ok(brollW.every(x => x.dur >= 1.4 && x.dur <= 3.8), `duraciones fuera de rango: ${brollW.map(x => x.dur)}`);

  // Sin wordTimings: cae al corte fijo CUT_EVERY (3.4 s)
  const noWords = AD.planTimeline({ cues, blocks: [{ title: 'Rutina', dur: 6.0 }], fillers });
  const brollN = noWords.beats.filter(x => x.kind === 'broll');
  assert.equal(brollN.length, 2);
  assert.equal(brollN[0].dur, 3.4);
  assert.ok(Math.abs(brollN[1].dur - 3.1) < 0.02);
});
