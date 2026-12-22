// Director narrativo: tipo de video, aperturas, cortes sincronizados con la voz, transiciones y material por etapa.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ND = require('../fabrica de reels/narrative-director.js');
globalThis.NarrativeDirector = ND;
globalThis.ReelAILocks = require('../fabrica de reels/ai-locks.js');
const Premium = require('../fabrica de reels/premium-production.js');

/** Voz falsa: cada palabra 0,32 s, pausa de 0,05 s entre palabras y 0,35 s después de cada punto. */
function fakeWords(text) {
  const out = [];
  let t = 0.1;
  for (const w of text.split(/\s+/).filter(Boolean)) {
    out.push({ text: w, start: +t.toFixed(2), end: +(t + 0.32).toFixed(2) });
    t += 0.32 + (/[.!?]$/.test(w) ? 0.35 : 0.05);
  }
  return out;
}

test('tipo de video por contenido y por código', () => {
  assert.equal(ND.classifyVideoType({ hook: 'Hace 3 años empecé con un local vacío' }), 'storytelling');
  assert.equal(ND.classifyVideoType({ hook: 'Reservá tu turno con 20% de descuento' }), 'comercial');
  assert.equal(ND.classifyVideoType({ hook: 'El mito de publicar todos los días' }), 'opinion');
  assert.equal(ND.classifyVideoType({ hook: 'Algo', contentTypeCode: 'G' }), 'storytelling');
  assert.equal(ND.classifyVideoType({ hook: 'Cómo ordenar tu agenda en 3 pasos' }), 'educativo');
});

test('10 tipos de apertura y detección por texto', () => {
  assert.equal(Object.keys(ND.HOOK_TYPES).length, 10);
  assert.equal(ND.detectHookType('¿Por qué tu Instagram no vende?'), 'pregunta');
  assert.equal(ND.detectHookType('Pasé de 0 a 40 clientes en 3 meses'), 'transformacion');
  assert.equal(ND.detectHookType('Nadie te dice esto sobre el ahorro'), 'controvertida');
  assert.equal(ND.detectHookType('Así se prepara un café de especialidad', { hasOwnVideo: true }), 'demostracion');
  assert.equal(ND.detectHookType('Frase corta', { hasOwnVideo: true, videoType: 'educativo' }), 'visual');
});

test('variantes de apertura salen del propio guion (no inventan cifras)', () => {
  const row = {
    hook: 'Tu negocio pierde clientes todos los días sin que te des cuenta',
    problem: 'Respondés los mensajes tarde y la gente compra en otro lado.',
    body: '¿Sabés cuánto tardás en contestar un DM? Lo ideal es menos de 5 minutos.',
    reveal: 'Con respuestas guardadas atendimos 40 consultas por día.'
  };
  const v = ND.hookVariants(row, 4);
  assert.ok(v.length >= 3);
  const source = [row.hook, row.problem, row.body, row.reveal].join(' ').toLowerCase();
  for (const x of v) {
    for (const n of x.text.match(/\d+/g) || []) assert.ok(source.includes(n), `cifra inventada: ${n}`);
    assert.ok(ND.HOOK_TYPES[x.type]);
  }
  assert.ok(v.some(x => x.type === 'resultado') && v.some(x => x.type === 'pregunta'));
  const typo = ND.hookVariants({ hook: 'Tu negocio pierde clientes todos los días sin que te des cuenta' }, 5).find(x => x.type === 'tipografico');
  assert.equal(typo?.text, 'Tu negocio pierde clientes', 'el recorte no queda trunco');
});

test('perfiles de duración distintos para corto y largo', () => {
  assert.equal(ND.durationProfile(12).id, 'ultracorto');
  assert.equal(ND.durationProfile(30).id, 'corto');
  assert.equal(ND.durationProfile(75).id, 'largo');
  assert.ok(ND.durationProfile(75).shot[1] > ND.durationProfile(12).shot[1]);
});

test('los planos cortan solo en pausas de la voz y cubren la etapa entera', () => {
  const text = 'Tu negocio pierde clientes. Respondés tarde, la gente compra en otro lado y no vuelve. Guardá respuestas, contestá en minutos y medí cuántas consultas cerrás cada semana.';
  const words = fakeWords(text);
  const end = words[words.length - 1].end + 0.2;
  const stages = [{ stage: 'DESARROLLO', start: 0, end, dur: end, direction: { intensity: 0.6 } }];
  const shots = ND.shotsFromWords(stages, words, { profile: ND.durationProfile(end), seed: 7 });
  assert.ok(shots.length >= 3, `solo ${shots.length} plano(s)`);
  assert.ok(Math.abs(shots.reduce((s, x) => s + x.dur, 0) - end) < 0.05);
  for (const s of shots.slice(1)) {
    assert.ok(!words.some(w => s.start > w.start + 0.01 && s.start < w.end - 0.01), `corte a mitad de palabra en ${s.start}`);
  }
  const durs = shots.map(s => s.dur);
  assert.ok(new Set(durs.map(d => d.toFixed(1))).size > 1, 'ritmo no uniforme');
});

test('transiciones: corte limpio dentro de la etapa, por contexto entre etapas y con tope de fuertes', () => {
  const st = (stage, narration = '') => ({ stage, stageRef: { narration } });
  assert.equal(ND.transitionFor(st('DESARROLLO'), st('DESARROLLO')), 'none');
  assert.ok(['circle-reveal', 'light-leak', 'flash-white', 'portal-iris', 'zoom-in'].includes(ND.transitionFor(st('DESARROLLO'), st('ENTREGA'))));
  assert.ok(['wipe-diagonal', 'curtain-split', 'slide-right', 'door-open'].includes(ND.transitionFor(st('PROBLEMA'), st('DESARROLLO', 'Antes tardabas horas, después minutos'))));
  for (let k = 0; k < 6; k++) assert.equal(ND.isStrongTransition(ND.transitionFor(st('HOOK'), st('PUENTE'), { seed: k, strongBudget: 0 })), false);
});

test('material por plano según puntaje de etapa, sin repetir el anterior', () => {
  const a = { mediaIndex: 0, stageScores: { HOOK: 90, PROBLEMA: 40 } };
  const b = { mediaIndex: 1, stageScores: { PROBLEMA: 85, HOOK: 30 } };
  const pick = ND.assignSources([{ stage: 'HOOK' }, { stage: 'PROBLEMA' }, { stage: 'PROBLEMA' }], [a, b]);
  assert.equal(pick[0], a);
  assert.equal(pick[1], b);
  assert.notEqual(pick[2], pick[1]);
});

test('Premium con voz: el montaje corta en las pausas y dura lo mismo que la voz', async () => {
  const script = 'Tu negocio pierde clientes todos los días. Respondés tarde y la gente compra en otro lado. El problema no es el precio, es la demora. Guardá respuestas listas y contestá en minutos. Comentá AGENDA y te paso la plantilla.';
  const words = fakeWords(script);
  const voiceDur = words[words.length - 1].end + 0.3;
  const row = {
    id: 'sync-1', hook: 'Tu negocio pierde clientes todos los días',
    problem: 'Respondés tarde y la gente compra en otro lado.',
    body: 'El problema no es el precio, es la demora.',
    reveal: 'Guardá respuestas listas y contestá en minutos.',
    cta: 'Comentá "AGENDA" y te paso la plantilla',
    voice: { url: 'blob:voz', duration: voiceDur }, voiceWordTimings: words,
    clips: [{ type: 'video', mediaIndex: 0, trimStart: 0, trimEnd: 3 }, { type: 'video', mediaIndex: 1, trimStart: 0, trimEnd: 3 }],
    cfg: {}
  };
  globalThis.__reelsDirectorBridge = {
    row: i => (i === 0 ? row : null),
    videos: () => [{ duration: 30, name: 'a.mp4' }, { duration: 30, name: 'b.mp4' }],
    images: () => [], clientMeta: () => ({}), clientId: () => '', handle: () => '',
    fetch: async () => ({ res: { ok: false, status: 404, json: async () => ({}) } }),
    setMusicTrack: async () => {}, setVoiceAndSubtitles: async () => false, motionAutopilot: () => false, refresh: () => {}
  };
  const res = await Premium.prepareReel(0, { useVoice: true });
  assert.equal(res.ok, true);
  const plan = row.directorPlan;
  assert.equal(plan.voiceSyncedCuts, true);
  assert.ok(plan.hookType && plan.videoType && plan.stageDirection.length);
  let t = 0;
  const cuts = [];
  for (const c of row.clips) { cuts.push(t); t += c.trimEnd - c.trimStart; }
  assert.ok(t >= voiceDur - 0.4, `el montaje (${t.toFixed(2)} s) no cubre la voz (${voiceDur.toFixed(2)} s)`);
  for (const cut of cuts.slice(1)) {
    const inside = words.find(w => cut > w.start + 0.03 && cut < w.end - 0.03);
    assert.ok(!inside, `corte en ${cut.toFixed(2)} s dentro de «${inside?.text}»`);
  }
  // Dentro de una etapa el cambio de plano es corte limpio
  for (let k = 1; k < row.clips.length; k++) {
    if (row.clips[k].stage === row.clips[k - 1].stage) assert.equal(row.clips[k].transition, 'none');
  }
});

test('fitStagesToVoice: etapas apretadas y voz más larga quedan ordenadas, sin cortar palabras y hasta el final', () => {
  const words = fakeWords('Uno dos tres cuatro cinco. Seis siete ocho nueve diez. Once doce trece catorce quince dieciséis.');
  const voiceEnd = words[words.length - 1].end;
  const stages = ['HOOK', 'PUENTE', 'PROBLEMA', 'DESARROLLO', 'ENTREGA', 'CTA'].map((stage, k) => ({ stage, start: k * 0.3, end: k * 0.3 + 0.3, dur: 0.3 }));
  const nav = { stages, total: 1.8 };
  ND.fitStagesToVoice(nav, words, voiceEnd);
  for (let k = 0; k < stages.length; k++) {
    assert.ok(stages[k].dur > 0, `etapa ${k} sin duración`);
    if (k) {
      assert.ok(stages[k].start >= stages[k - 1].start + 0.59, 'separación mínima');
      assert.ok(!words.some(w => stages[k].start > w.start + 0.01 && stages[k].start < w.end - 0.01), `límite a mitad de palabra en ${stages[k].start}`);
    }
  }
  assert.ok(nav.total >= voiceEnd + 0.19, 'el cierre llega hasta después de la última palabra');
});

test('«Antes: … después: …» es una apertura de transformación', () => {
  assert.equal(ND.detectHookType('Antes: contenido aislado; después: recorrido'), 'transformacion');
});
