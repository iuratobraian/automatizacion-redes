import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { screenPhrase } from '../karen-agency-vercel/api/_shared/reel-scripts.mjs';

const require = createRequire(import.meta.url);
const C = require('../fabrica de reels/script-clarity.js');
const Brain = require('../fabrica de reels/reel-brain.js');
const Premium = require('../fabrica de reels/premium-production.js');

const memStorage = () => {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
};

const LONG = [
  'Le estás hablando a la gente equivocada o el contenido no los lleva a dar el siguiente paso.',
  'Subir videos entretenidos atrae curiosos, no clientes dispuestos a pagar por tus servicios profesionales.',
  'Cuando el cliente solo pregunta el valor y desaparece, es porque todavía no entendió el verdadero beneficio.',
  'Si tu propuesta tiene demasiada letra chica y rodeos, el usuario se confunde y abandona la compra sin preguntarte nada.',
  'Si respondés hola sale 50 dólares sin indagar en su situación, perdés la venta antes de empezar y encima te desgastás repitiendo lo mismo todos los días con cada persona que pregunta.'
];

test('phrase/splitIdeas/fitChars nunca devuelven "…" ni terminan en palabra colgada', () => {
  for (const t of LONG) {
    for (const n of [4, 6, 8, 10, 12]) {
      const p = C.phrase(t, n);
      assert.ok(p && !/…|\.\.\.$/.test(p), `phrase(${n}) cortó: ${p}`);
      assert.equal(C.isTruncated(p), false, `phrase(${n}) quedó colgada: ${p}`);
    }
    for (const part of C.splitIdeas(t, 9)) assert.equal(C.isTruncated(part), false, `splitIdeas: ${part}`);
    for (const max of [28, 40, 60]) assert.equal(C.isTruncated(C.fitChars(t, max)), false, C.fitChars(t, max));
  }
});

test('una cláusula condicional no queda sola sin su consecuencia', () => {
  const p = C.phrase(LONG[3], 10);
  assert.notEqual(p, 'Si tu propuesta tiene demasiada letra chica y rodeos');
  assert.ok(/abandona|confunde/.test(p), p);
});

test('splitIdeas con maxParts toma oraciones enteras y une fragmentos sueltos', () => {
  const parts = C.splitIdeas('Primero, definí tu oferta. Segundo, mostrá un caso real. Tercero, invitá a escribir.', 12, { maxParts: 2 });
  assert.deepEqual(parts, ['Primero, definí tu oferta', 'Segundo, mostrá un caso real']);
  const glued = C.splitIdeas(LONG[2], 10);
  assert.ok(glued.every(x => C.words(x).length >= 3), glued.join(' / '));
});

test('repairMessages completa mensajes cortados desde el campo original y limpia la voz', () => {
  const item = {
    problem: LONG[0],
    development: LONG[1],
    messages: ['Le estás hablando a la gente equivocada o el contenido no los…', 'Subir videos entretenidos atrae curiosos, no clientes dispuest…'],
    voiceover: 'Primera idea.. Segunda idea?. Tercera'
  };
  C.repairMessages(item);
  assert.ok(item.messages[0].endsWith('siguiente paso'), item.messages[0]);
  assert.ok(item.messages[1].includes('servicios profesionales'), item.messages[1]);
  assert.equal(item.voiceover, 'Primera idea. Segunda idea? Tercera');
  // Consignas de "completá la frase" conservan su "…"
  assert.equal(C.isTruncated('Completá la frase: "Lo que más me cuesta es…"'), false);
});

test('la biblioteca de guiones no tiene mensajes ni pantallas cortados', () => {
  const code = fs.readFileSync(new URL('../fabrica de reels/ideas-library.js', import.meta.url), 'utf8');
  const a = code.indexOf('const CURATED_AI_BANK = ') + 'const CURATED_AI_BANK = '.length;
  // El banco curado cierra con «];» en la columna 0 (después pueden venir otros bancos, p. ej. POSITIVE_RAW).
  const bank = JSON.parse(code.slice(a, code.indexOf('\n];\n', a) + 2));
  const cut = bank.flatMap(it => [...(it.messages || []), ...(it.screens || [])]).filter(m => C.isTruncated(m));
  assert.deepEqual(cut, []);
});

test('screenPhrase del servidor no agrega "…" y respeta oraciones', () => {
  for (const t of LONG) {
    const p = screenPhrase(t, 70);
    assert.ok(!/…$/.test(p), p);
    assert.ok(!/\b(de|para|que|es|y|el|la)$/i.test(p), p);
  }
});

test('Producción Premium: titulares de etapa sin "…" y el control de calidad detecta textos cortados', () => {
  const nav = Premium.parseNarrativeArchitecture({
    id: 'clarity-1',
    hook: '¿Tus videos tienen vistas pero nadie te escribe para contratarte?',
    bridge: 'El problema no es el algoritmo ni el horario en el que publicás.',
    problem: LONG[0],
    development: LONG[1],
    delivery: 'Primero, definí una llamada a la acción clara al final. Segundo, abordá un dolor específico que duela hoy.',
    cta: 'Escribinos para recibir asesoramiento personalizado'
  }, null, Premium.ARCHETYPES.autoridad);
  for (const st of nav.stages) assert.equal(C.isTruncated(st.headline), false, `${st.stage}: ${st.headline}`);

  const broken = { ...nav, stages: nav.stages.map((s, k) => (k === 2 ? { ...s, headline: 'Le estás hablando a la gente equivocada o el…' } : s)) };
  const ev = Premium.evaluateProduction({ row: { id: 'x', cta: 'ok' }, narrative: broken, handle: '@marca' });
  assert.ok(ev.notes.some(n => n.startsWith('Texto cortado')), ev.notes.join(' | '));
  const fixed = Premium.repairAndVerify({ row: { id: 'x', cta: 'ok', directorPlan: {} }, narrative: broken, handle: '@marca', clips: [], design: {}, subtitles: [] });
  assert.ok(fixed.narrative.stages.every(s => !C.isTruncated(s.headline)));
});

test('ReelBrain aprende de correcciones, calidad y métricas, y lo persiste', () => {
  const store = memStorage();
  const b = Brain.createBrain(store);
  b.learnFromEdit({ before: 'La causa suele pasar desapercibida', after: 'Nadie revisa por qué pasa' });
  b.learnFromEdit({ before: 'Qué revisar antes de decidir', after: 'Revisá esto antes de decidir' });
  b.learnFromEdit({ before: 'Un paso concreto para probar hoy', after: 'Probá este paso hoy' });
  assert.equal(b.rewrite('La causa suele pasar desapercibida'), 'Nadie revisa por qué pasa');
  assert.equal(b.isBanned('La causa suele pasar desapercibida'), true);
  assert.ok(b.wordsPerScreen(11) <= 7, `esperaba frases más cortas, dio ${b.wordsPerScreen(11)}`);

  for (let k = 0; k < 4; k++) {
    b.learnFromEvaluation({ id: `r${k}`, hook: `Gancho ${k}`, archetype: 'polemico', palette: 'p1' }, 9.4);
    b.learnFromEvaluation({ id: `s${k}`, hook: `Otro ${k}`, archetype: 'educativo', palette: 'p2' }, 7.1);
  }
  assert.deepEqual(b.rank('archetype', ['educativo', 'polemico'], { explore: 0 }), ['polemico', 'educativo']);

  const score = b.learnFromPerformance({ id: 'r1', metrics: { views: 4000, likes: 300, comments: 40, saves: 25 }, baseline: 1000 });
  assert.ok(score > 6.5, `score ${score}`);
  assert.ok(b.promptHints().includes('Gancho 1'), b.promptHints());

  const again = Brain.createBrain(store);
  assert.equal(again.rewrite('Qué revisar antes de decidir'), 'Revisá esto antes de decidir');
  assert.deepEqual(again.rank('archetype', ['educativo', 'polemico'], { explore: 0 }), ['polemico', 'educativo']);
});
