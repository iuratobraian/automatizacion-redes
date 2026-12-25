import test from 'node:test';
import assert from 'node:assert/strict';
import {
  judgeScript, stripCannedFiller, hasCannedFiller, upgradeScriptStrategy, polishReelScripts, fallbackReelScripts, evaluateScriptQuality
} from '../karen-agency-vercel/api/_shared/reel-scripts.mjs';
import { normalizeNicheDossier, mergeClientSelfProfileIntoDossier, formatDossierForPrompt, SCRIPT_WRITER_MODELS } from '../karen-agency-vercel/api/_shared/studio-ks-bible.mjs';

const GOOD = {
  hook: '¿Movés el stop cuando el precio se acerca?',
  bridge: 'No es mala suerte: es el plan que armaste con la operación ya abierta.',
  problem: 'Ponés el stop en 1.0850, el precio baja a 1.0855 y lo corrés 20 pips "para darle aire".',
  development: 'Esa operación que iba a perder 1 % termina perdiendo 3 %, y una sola así borra tres semanas buenas.',
  solution: 'Anotá el stop antes de entrar y, si el precio lo toca, cerrás sin tocar nada.',
  application: 'En tus próximas 10 operaciones, anotá en un papel dónde va el stop antes de hacer clic.',
  question: '¿Cuántas veces moviste el stop este mes?',
  cta: 'Comentá "STOP" y te paso la planilla que uso.',
  hashtags: '#trading #forex #gestiondelriesgo #stoploss',
  coverText: 'No muevas el stop',
  topic: 'trading',
  messages: ['Corrés el stop cuando el precio se acerca', 'Una pérdida de 1 % se vuelve 3 %', 'Anotá el stop antes de entrar']
};

// Guion como los que dejaba el sistema viejo: lo propio + frases de plantilla iguales para todos
const CANNED = {
  hook: 'El error que te hace perder clientes por WhatsApp',
  problem: 'El problema aparece cuando respondés tarde y se intenta resolverlo sin revisar la causa.',
  solution: 'Probá este orden: identificá el punto crítico, aplicá respuestas rápidas y revisá el resultado antes de cambiar todo.',
  application: 'Aplicalo esta semana: revisá una situación real, elegí un cambio concreto y medí qué mejora.',
  question: '¿Qué parte de esta situación te pasa más seguido?',
  cta: 'Escribinos por mensaje.',
  messages: ['Problema: responder tarde', 'La causa suele pasar desapercibida', 'Qué revisar antes de decidir', 'Un paso concreto para probar hoy'],
  originalConcept: { hook: 'x', reveal: 'Antes de buscar una herramienta o contratar, revisá qué parte del proceso falla y qué señal concreta mostraría una mejora.' }
};

test('juez: un guion concreto y coherente aprueba; los campos llenos no salvan a uno con plantilla', () => {
  const good = judgeScript(upgradeScriptStrategy(GOOD));
  assert.equal(good.passed, true, good.issues.join(' | '));
  assert.ok(good.average >= 8);
  const bad = judgeScript(CANNED);
  assert.equal(bad.passed, false);
  assert.ok(bad.average <= 5.5);
  assert.ok(bad.issues.some(i => /plantilla/.test(i)));
  assert.equal(evaluateScriptQuality(CANNED).average, bad.average);
});

test('juez: detecta muletillas de IA, guion mezclado y frases repetidas', () => {
  const tells = judgeScript({ ...upgradeScriptStrategy(GOOD), voiceover: `${GOOD.hook} Te pasa que en el mundo del trading la clave está en el stop. ${GOOD.solution}` });
  assert.equal(tells.passed, false);
  assert.ok(tells.issues.some(i => /Te pasa que/.test(i)));
  const mixed = judgeScript({ ...upgradeScriptStrategy(GOOD), voiceover: 'Lo que nadie te cuenta sobre cerrar presupuestos por WhatsApp. Mandá la propuesta después de preguntar.' });
  assert.ok(mixed.issues.some(i => /no arranca con el gancho/.test(i)));
  assert.ok(mixed.average <= 6.5);
  const dup = judgeScript({ ...upgradeScriptStrategy(GOOD), voiceover: `${GOOD.hook} Esto explica por qué no te estaba rindiendo. Esto explica por qué no te estaba rindiendo. ${GOOD.solution}` });
  assert.ok(dup.issues.includes('repite la misma frase'));
});

test('juez: el respaldo sin IA queda marcado para reescribir', () => {
  for (const s of fallbackReelScripts({ niche: 'trading', businessName: 'X' }, 3, 7)) {
    assert.equal(s.template, true);
    assert.equal(s.score.passed, false);
  }
});

test('limpieza: saca las dos familias de plantilla (servidor y Fábrica) y no inventa texto', () => {
  const clean = upgradeScriptStrategy(CANNED);
  const spoken = [clean.voiceover, clean.description, clean.problem, clean.solution, clean.application, clean.reveal, clean.question, ...clean.messages].join(' ');
  assert.equal(hasCannedFiller(spoken), false, spoken);
  assert.ok(!clean.messages.some(m => /desapercibida|antes de decidir|probar hoy/i.test(m)));
  assert.equal(clean.strategyVersion, 'ks-hook-puente-entrega-v3');
  // Lo propio se conserva
  assert.match(clean.voiceover, /perder clientes por WhatsApp/);
  // Un guion con solo gancho y solución no recibe problema ni aplicación inventados
  const thin = upgradeScriptStrategy({ hook: '¿Cuánto tardás en contestar un mensaje?', solution: 'Contestá en menos de 5 minutos con una respuesta guardada.' });
  assert.equal(thin.problem, '');
  assert.equal(thin.application, '');
  assert.equal(thin.voiceover, '¿Cuánto tardás en contestar un mensaje? Contestá en menos de 5 minutos con una respuesta guardada.');
  assert.equal(stripCannedFiller(CANNED).originalConcept.reveal, '');
});

const geminiReply = arr => async (url) => ({
  ok: true, status: 200, url,
  json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(arr) }] } }] })
});

test('segunda pasada: reescribe con el modelo escritor y solo reemplaza si mejora', async () => {
  const weak = upgradeScriptStrategy({ ...CANNED });
  weak.score = judgeScript(weak);
  const good = upgradeScriptStrategy(GOOD);
  good.score = judgeScript(good);
  const urls = [];
  const fetchImpl = async (url, init) => {
    urls.push(url);
    return geminiReply([{
      n: 1, gancho: '¿Contestás un mensaje de WhatsApp 3 horas después?', puente: 'No es que no quieran comprar: se enfriaron esperando.',
      problema: 'Un cliente pregunta el precio a las 10 y vos respondés a la 1, cuando ya le compró a otro.',
      solucion: 'Armá 3 respuestas guardadas: precio, forma de pago y envío, y mandalas en menos de 5 minutos.',
      aplicacion: 'Mañana medí cuánto tardás en contestar los primeros 10 mensajes.',
      preguntaInteraccion: '¿Cuánto tardás hoy en contestar?', cta: 'Comentá "RAPIDO" y te paso las 3 respuestas.',
      vozEnOff: '¿Contestás un mensaje de WhatsApp 3 horas después? No es que no quieran comprar: se enfriaron esperando. Un cliente pregunta el precio a las 10 y vos respondés a la 1, cuando ya le compró a otro. Armá 3 respuestas guardadas: precio, forma de pago y envío, y mandalas en menos de 5 minutos. Mañana medí cuánto tardás en contestar los primeros 10 mensajes. ¿Cuánto tardás hoy en contestar?',
      mensajes: ['Respondés 3 horas tarde', 'El cliente ya compró en otro lado', '3 respuestas guardadas'],
      descripcion: 'Respondés tarde y el cliente se enfría.\n✅ 3 respuestas guardadas: precio, pago y envío.\n¿Cuánto tardás hoy?'
    }])(url, init);
  };
  const { scripts, polished, tried } = await polishReelScripts([good, weak], { geminiKey: 'k', fetchImpl });
  assert.equal(tried, 1);
  assert.equal(polished, 1);
  assert.match(urls[0], new RegExp(`/models/${SCRIPT_WRITER_MODELS[0]}:`));
  assert.equal(scripts[0], good, 'el guion bueno no se toca');
  assert.match(scripts[1].hook, /3 horas después/);
  assert.ok(scripts[1].score.average > weak.score.average);
  assert.equal(hasCannedFiller(scripts[1].voiceover), false);
  assert.ok(scripts[1].polishedBy);

  // Un guion del respaldo sin IA (template: true) también se puede reemplazar: la reescritura ya no es plantilla
  const tpl = { ...weak, template: true, score: undefined };
  const r = await polishReelScripts([tpl], { geminiKey: 'k', fetchImpl });
  assert.equal(r.polished, 1);
  assert.equal(r.scripts[0].template, false);
  assert.equal(r.scripts[0].score.passed, true);
});

test('segunda pasada: si la IA falla o empeora, deja todo como estaba y no lanza', async () => {
  const weak = upgradeScriptStrategy({ ...CANNED });
  const failing = async () => { throw new Error('sin red'); };
  const r1 = await polishReelScripts([weak], { geminiKey: 'k', fetchImpl: failing });
  assert.equal(r1.polished, 0);
  assert.equal(r1.scripts[0], weak);
  const worse = geminiReply([{ n: 1, gancho: 'Hola', vozEnOff: 'Hola. Esto lo cambia todo.' }]);
  const r2 = await polishReelScripts([weak], { geminiKey: 'k', fetchImpl: worse });
  assert.equal(r2.polished, 0);
  assert.equal(r2.scripts[0], weak);
});

test('historias reales: se guardan del portal, se conservan y llegan al prompt como únicas anécdotas', () => {
  const d1 = mergeClientSelfProfileIntoDossier({}, { realStories: 'Un alumno movió el stop 3 veces el mismo día y cerró la cuenta; volvió al mes con plan escrito.\ncorta' }, 'trading');
  assert.deepEqual(d1.realStories, ['Un alumno movió el stop 3 veces el mismo día y cerró la cuenta; volvió al mes con plan escrito.']);
  // Otra actualización que no manda historias no las borra
  const d2 = normalizeNicheDossier({ painPoints: ['miedo a perder'] }, { niche: 'trading', preserveExisting: d1 });
  assert.equal(d2.realStories.length, 1);
  // El portal manda la lista vacía: se borran
  assert.deepEqual(mergeClientSelfProfileIntoDossier(d1, { realStories: '' }, 'trading').realStories, []);
  const prompt = formatDossierForPrompt({ nicheDossier: d1 });
  assert.match(prompt, /Historias reales del cliente/);
  assert.match(prompt, /movió el stop 3 veces/);
});
