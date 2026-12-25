import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { CANNED_FILLER_RES, hasCannedFiller } from '../karen-agency-vercel/api/_shared/reel-scripts.mjs';
import { CANNED_MESSAGES } from '../karen-agency-vercel/api/_shared/script-judge.mjs';

const LIB_URL = new URL('../fabrica de reels/ideas-library.js', import.meta.url);
const LIB_PATH = fileURLToPath(LIB_URL);

function loadLibrary() {
  const storage = new Map();
  const sandbox = {
    window: {},
    document: {},
    CustomEvent: function CustomEvent(name, opts) { this.type = name; this.detail = opts?.detail; },
    localStorage: {
      getItem: k => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v))
    },
    console,
    Math,
    Date,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    JSON
  };
  sandbox.window = sandbox;
  sandbox.window.dispatchEvent = () => {};
  vm.runInNewContext(fs.readFileSync(LIB_PATH, 'utf8'), sandbox, { filename: 'ideas-library.js' });
  return sandbox.ReelsIdeaLibrary;
}

const lib = loadLibrary();

const hasCannedMessage = script => (Array.isArray(script.messages) ? script.messages : [])
  .some(m => CANNED_MESSAGES.has(String(m || '').trim().toLowerCase()));

test('a) cada regex de CANNED_FILLER_RES aparece textual en ideas-library.js', () => {
  const code = fs.readFileSync(LIB_PATH, 'utf8');
  assert.ok(CANNED_FILLER_RES.length >= 18, `se esperaban las dos familias, hay ${CANNED_FILLER_RES.length}`);
  for (const re of CANNED_FILLER_RES) {
    re.lastIndex = 0;
    assert.ok(code.includes(re.source), `falta textual en ideas-library.js: ${re.source}`);
  }
});

test('b) un guion legado solo con hook y reveal no inventa problema, aplicación ni pregunta', () => {
  const item = {
    hook: '¿Cuánto tardás en contestar un mensaje?',
    reveal: 'Contestá en menos de 5 minutos con una respuesta guardada.'
  };
  const out = lib.upgradeStrategy(item);
  assert.equal(out.problem, '');
  assert.equal(out.development, '');
  assert.equal(out.bridge, '');
  assert.equal(out.value, '');
  assert.equal(out.solution, '');
  assert.equal(out.application, '');
  assert.equal(out.question, '');
  assert.equal(out.contactReason, '');
  assert.equal(out.cta, '');
  assert.equal(out.voiceover, '¿Cuánto tardás en contestar un mensaje? Contestá en menos de 5 minutos con una respuesta guardada.');
  assert.equal(out.strategyVersion, 'ks-hook-puente-entrega-v3');
  assert.equal(out.messages.length, 0);
  assert.equal(hasCannedFiller([out.voiceover, out.problem, out.solution, out.application, out.question, ...out.messages].join(' ')), false);
});

test('c) saca la plantilla de las dos familias y conserva lo propio del guion', () => {
  const item = {
    hook: 'El error que te hace perder clientes por WhatsApp',
    bridge: 'Y no siempre es por responder tarde: muchas veces la causa está en cómo se está encarando el proceso. Un cliente espera una respuesta clara antes de decidir.',
    problem: 'El problema aparece cuando respondés tarde y se intenta resolverlo sin revisar la causa. Un cliente pregunta el precio a las 10 y ya le compró a otro a las 11.',
    development: 'Respondés a la 1 cuando el cliente preguntó a las 10; por eso se pierde tiempo, claridad u oportunidades sin verlo a tiempo.',
    value: 'Antes de elegir una solución, revisá qué ocurre, cuándo aparece y qué resultado querés medir. Esa observación evita actuar por intuición. Medí el tiempo de respuesta de tus últimos 10 mensajes.',
    solution: 'Probá este orden: detectá el punto que falla, aplicá un cambio concreto y revisá el resultado antes de sumar otra herramienta o servicio. Armá 3 respuestas guardadas y mandalas en menos de 5 minutos.',
    application: 'Aplicalo esta semana: revisá una situación real, elegí un cambio concreto y medí qué mejora. Mañana medí cuánto tardás en contestar los primeros 10 mensajes.',
    question: '¿Cuál de estas partes te cuesta más cuando intentás resolver las consultas por WhatsApp? ¿Cuánto tardás hoy en contestar?',
    contactReason: 'Una consulta permite adaptar el método a tu caso y evitar recomendaciones genéricas.',
    cta: 'Escribinos “CASO” y te orientamos según tu situación. Comentá "RAPIDO" y te paso las 3 respuestas.',
    reveal: 'La respuesta rápida conserva la venta que ya estaba casi cerrada.',
    voiceover: 'El problema aparece cuando respondés tarde y se intenta resolverlo sin revisar la causa. Contestá rápido y claro.',
    description: 'Probá este orden: identificá el punto crítico, aplicá respuestas rápidas y revisá el resultado antes de cambiar todo.',
    messages: ['Problema: responder tarde', 'La causa suele pasar desapercibida', 'Qué revisar antes de decidir', 'Un paso concreto para probar hoy', 'Contestá rápido y claro'],
    originalConcept: {
      hook: 'El error que te hace perder clientes por WhatsApp',
      reveal: 'Antes de buscar una herramienta o contratar, revisá qué parte del proceso falla y qué señal concreta mostraría una mejora.'
    }
  };
  const out = lib.upgradeStrategy(item);
  const spoken = [out.voiceover, out.description, out.problem, out.development, out.value, out.solution, out.application, out.question, out.contactReason, out.cta, out.reveal, ...(out.messages || [])].join(' ');
  assert.equal(hasCannedFiller(spoken), false, spoken);
  assert.equal(hasCannedMessage(out), false);
  // Lo propio se conserva
  assert.match(out.bridge, /Un cliente espera una respuesta clara/);
  assert.match(out.problem, /Un cliente pregunta el precio a las 10/);
  assert.match(out.value, /Medí el tiempo de respuesta/);
  assert.match(out.solution, /Armá 3 respuestas guardadas/);
  assert.match(out.application, /Mañana medí cuánto tardás/);
  assert.match(out.question, /¿Cuánto tardás hoy en contestar\?/);
  assert.match(out.cta, /RAPIDO/);
  assert.match(out.voiceover, /perder clientes por WhatsApp/);
  assert.match(out.voiceover, /Armá 3 respuestas guardadas/);
  assert.equal(out.messages.length, 1);
  assert.equal(out.messages[0], 'Contestá rápido y claro');
  assert.equal(out.contactReason, '');
  assert.equal(out.originalConcept.reveal, '');
  assert.equal(out.strategyVersion, 'ks-hook-puente-entrega-v3');
});

test('d) todos los guiones del banco quedan sin plantilla en los campos hablados', () => {
  const all = lib.all();
  assert.ok(all.length >= 300, `se esperaban cientos de guiones, hay ${all.length}`);
  const offenders = [];
  for (const script of all) {
    const text = [script.voiceover, script.problem, script.solution, script.application, script.question, script.description, ...(Array.isArray(script.messages) ? script.messages : [])]
      .map(v => String(v || '')).join(' \n ');
    if (hasCannedFiller(text) || hasCannedMessage(script)) offenders.push(script.id || script.hook);
  }
  assert.deepEqual(offenders, []);
});

test('e) computeScore (vía score del item) no aprueba un guion con plantilla', () => {
  const script = lib.enrichScript({
    hook: '¿Cuánto tardás en contestar un mensaje de WhatsApp?',
    hook2: 'La mayoría responde tarde',
    reveal: 'Contestá en menos de 5 minutos con una respuesta guardada y el cliente no se enfría.',
    problem: 'El problema aparece cuando respondés tarde y se intenta resolverlo sin revisar la causa.',
    solution: 'Probá este orden: identificá el punto crítico, aplicá respuestas rápidas y revisá el resultado antes de cambiar todo.',
    application: 'Aplicalo esta semana: revisá una situación real, elegí un cambio concreto y medí qué mejora.',
    question: '¿Qué parte de esta situación te pasa más seguido?',
    cta: 'Comentá "RAPIDO" y te paso las 3 respuestas.',
    messages: ['Contestá rápido y claro', 'Menos de 5 minutos'],
    template: true,
    score: { average: 9.5, passed: true }
  }, 0);
  assert.equal(script.score.passed, false);
  assert.ok(script.score.average <= 5.5, `promedio con plantilla: ${script.score.average}`);
});

test('f) sin segundo gancho no se sortea un puente comodín, y los viejos se sacan de la voz', async () => {
  const { FILLER_BRIDGES } = await import('../karen-agency-vercel/api/_shared/script-judge.mjs');
  const code = fs.readFileSync(LIB_PATH, 'utf8');
  for (const b of FILLER_BRIDGES) assert.ok(code.includes(`'${b}'`), `falta el puente en ideas-library.js: ${b}`);
  const fresh = lib.enrichScript({ hook: '¿Cuánto tardás en contestar un mensaje?', reveal: 'Contestá en menos de 5 minutos con una respuesta guardada.' }, 3);
  assert.equal(fresh.hook2, '');
  const old = lib.enrichScript({
    hook: '¿Cuánto tardás en contestar un mensaje?',
    hook2: 'La mayoría pasa esto por alto',
    reveal: 'Contestá en menos de 5 minutos con una respuesta guardada.',
    voiceover: '¿Cuánto tardás en contestar un mensaje? La mayoría pasa esto por alto. Contestá en menos de 5 minutos con una respuesta guardada.'
  }, 0);
  assert.equal(old.hook2, '');
  assert.doesNotMatch(old.voiceover, /pasa esto por alto/i);
  assert.match(old.voiceover, /menos de 5 minutos/);
});

test('g) sin cierre propio la Fábrica no inventa uno para la voz', () => {
  const sinCierre = lib.enrichScript({
    hook: '¿Cuánto tardás en contestar un mensaje?',
    reveal: 'Una respuesta guardada te ahorra minutos con cada cliente.'
  }, 1);
  assert.equal(sinCierre.cta, '', '«guardada» no es un cierre');
  assert.doesNotMatch(sinCierre.voiceover, /Guardalo y escribinos/i);
  assert.doesNotMatch(sinCierre.pinnedComment, /undefined/);
  const conCierre = lib.enrichScript({
    hook: '¿Cuánto tardás en contestar un mensaje?',
    reveal: 'Contestá en menos de 5 minutos. Guardalo para tu próximo cliente.'
  }, 1);
  assert.equal(conCierre.cta, 'Guardalo para tu próximo cliente.');
});
