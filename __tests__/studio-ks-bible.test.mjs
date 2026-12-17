import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeNicheDossier,
  mergeClientSelfProfileIntoDossier,
  computeContentTypeBalance,
  evaluateBibleChecklist10,
  callStudioAiJson,
  formatDossierForPrompt
} from '../karen-agency-vercel/api/_shared/studio-ks-bible.mjs';
import { buildReelScriptPrompt, parseReelScripts } from '../karen-agency-vercel/api/_shared/reel-scripts.mjs';
import { qualityDecision, normalizeReview } from '../gemini-growth.mjs';

test('normalizeNicheDossier y mergeClientSelfProfileIntoDossier separan hechos reales de hipótesis', () => {
  const base = normalizeNicheDossier({
    creativeHypotheses: ['Probar serie de mitos en estética']
  }, { niche: 'Estética facial' });
  assert.equal(base.contentMixTargets.B, 4);
  assert.deepEqual(base.creativeHypotheses, ['Probar serie de mitos en estética']);

  const merged = mergeClientSelfProfileIntoDossier(base, {
    frequentQuestions: '¿Cuánto dura la limpieza facial?\n¿Duele?',
    painPoints: 'Tienen miedo de que les quede la piel irritada',
    neverSay: 'No prometer resultados mágicos',
    priorityOffers: 'Limpieza profunda de invierno'
  }, 'Estética facial');

  assert.ok(merged.clientCompletedAt);
  assert.ok(merged.verifiedFacts.some(f => f.startsWith('[Cliente · Pregunta frecuente]')));
  assert.ok(merged.verifiedFacts.some(f => f.startsWith('[Cliente · Dolor real]')));
  assert.deepEqual(merged.voiceAndLimits.neverSay, ['No prometer resultados mágicos']);
  assert.deepEqual(merged.creativeHypotheses, ['Probar serie de mitos en estética']);
});

test('computeContentTypeBalance detecta tipos A-G faltantes en los últimos 30 días', () => {
  const now = Date.now();
  const posts = [
    { contentType: 'B', publishedAt: new Date(now - 2 * 86400_000).toISOString() },
    { contentType: 'B', publishedAt: new Date(now - 4 * 86400_000).toISOString() },
    { contentType: 'B', publishedAt: new Date(now - 6 * 86400_000).toISOString() }
  ];
  const bal = computeContentTypeBalance(posts, { A: 3, B: 3, C: 2, D: 2, E: 2, F: 2, G: 2 }, { now });
  assert.equal(bal.counts.B, 3);
  assert.equal(bal.counts.A, 0);
  assert.equal(bal.recommendedNext[0], 'A');
  assert.ok(!bal.recommendedNext.includes('B'));
});

test('evaluateBibleChecklist10 rechaza frases vacías y saludos corporativos, y aprueba guiones completos', () => {
  const emptyCheck = evaluateBibleChecklist10({
    hook: 'Hola a todos, somos Karen Studio',
    reveal: 'El éxito comienza cuando decidís invertir en vos'
  });
  assert.equal(emptyCheck.status, 'red');
  assert.equal(emptyCheck.passed, false);
  assert.ok(emptyCheck.criticalFailed.includes('authenticHook'));
  assert.ok(emptyCheck.criticalFailed.includes('clearIdea'));

  const goodCheck = evaluateBibleChecklist10({
    hook: '¿Publicás todos los días y nadie te consulta por tus servicios?',
    hook2: 'El problema no es el algoritmo, es lo que comunicás en los primeros segundos',
    problem: 'Muchos negocios suben placas sueltas sin explicar qué problema concreto resuelven.',
    development: 'Cuando el usuario no entiende en 3 segundos para quién es tu servicio, sigue scrolleando.',
    value: 'Mostrá primero el dolor real del cliente, explicá por qué pasa y da un paso práctico.',
    solution: 'Cambiá el inicio de tus próximos 3 videos por una duda real que recibís por WhatsApp.',
    reveal: 'Mostrá qué problema resolvés antes de hablar de tu marca y cerrá con una pregunta real.',
    question: '¿Qué es lo que más te preguntan tus clientes antes de comprarte?',
    cta: 'Contanos abajo qué rubro tenés y te tiramos una idea.',
    visualResources: 'Plano medio en el local mostrando consultas reales en el celular.',
    messages: ['No es falta de constancia', 'Es falta de foco en el problema']
  });
  assert.equal(goodCheck.status, 'green');
  assert.equal(goodCheck.passed, true);
  assert.equal(goodCheck.passedCount, 10);
});

test('callStudioAiJson hace fallback automático de Gemini (429) a Pollinations/OpenAI sin fallar', async () => {
  let calls = 0;
  const mockFetch = async (url) => {
    calls++;
    if (String(url).includes('generativelanguage.googleapis.com')) {
      return { ok: false, status: 429, json: async () => ({ error: { message: 'Quota exceeded' } }) };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: '{"ok":true,"source":"fallback"}' } }]
      })
    };
  };

  const res = await callStudioAiJson({
    prompt: 'Devolvé JSON',
    geminiKey: 'fake-gem-key',
    fetchImpl: mockFetch
  });
  assert.ok(calls >= 2);
  assert.equal(res.fallbackUsed, true);
  assert.equal(res.provider, 'Pollinations IA');
  assert.deepEqual(res.data, { ok: true, source: 'fallback' });
});

test('qualityDecision rechaza con redo cuando fallan 2 o más criterios críticos en checklist10', () => {
  const rev = normalizeReview({
    score: 78,
    publishable: true,
    checklist10: {
      clearIdea: false,
      concreteValue: true,
      solvesProblem: true,
      interestingToStrangers: true,
      authenticHook: true,
      visualsMatch: true,
      reasonToWatch: true,
      sparksInteraction: true,
      soundsNatural: true,
      humanNotAd: false
    }
  });
  assert.equal(qualityDecision(rev, { minScore: 60 }), 'redo');
});

test('buildReelScriptPrompt y parseReelScripts integran dossier y generan ficha de 13 puntos', () => {
  const client = {
    businessName: 'Clínica Piel Sana',
    niche: 'Estética facial',
    nicheDossier: normalizeNicheDossier({
      verifiedFacts: ['[Cliente · Pregunta frecuente] ¿Puedo usar retinol en verano?'],
      voiceAndLimits: { neverSay: ['cura milagrosa'] }
    }, { niche: 'Estética facial' }),
    posts: []
  };
  const prompt = buildReelScriptPrompt({ count: 2, topicLabel: 'Estética facial', client });
  assert.ok(prompt.includes('DOSSIER DE INVESTIGACIÓN DEL CLIENTE'));
  assert.ok(prompt.includes('¿Puedo usar retinol en verano?'));
  assert.ok(prompt.includes('cura milagrosa'));

  const parsed = parseReelScripts(JSON.stringify([{
    gancho: '¿Usás retinol todos los días sin protector solar?',
    gancho2: 'Ese hábito te puede manchar la piel aunque esté nublado',
    tipoContenido: 'C · Mitos y realidades',
    problema: 'Muchas personas aplican activos fuertes sin proteger la barrera cutánea.',
    desarrollo: 'El sol sensibiliza la piel tratada y multiplica el riesgo de manchas.',
    valor: 'Usar protector SPF 50 cada mañana sostiene el efecto del tratamiento.',
    solucion: 'Espaciá el retinol 3 noches por semana y sumá protector diario.',
    porQueImporta: 'Evita gastar en tratamientos que después se arruinan por un error diario.',
    mensajes: ['No es el producto', 'Es cómo protegés la piel', 'SPF 50 cada mañana'],
    revelacion: 'El activo funciona mejor cuando la piel está protegida de día con SPF 50.',
    preguntaInteraccion: '¿Te pasó que un producto te irritó la piel?',
    cta: 'Contanos qué rutina usás hoy.',
    vozEnOff: '¿Usás retinol todos los días sin protector solar? Ese hábito te puede manchar la piel aunque esté nublado. Muchas personas aplican activos fuertes sin proteger la barrera cutánea. El sol sensibiliza la piel tratada y multiplica el riesgo de manchas. Usar protector SPF 50 cada mañana sostiene el efecto del tratamiento. Espaciá el retinol 3 noches por semana y sumá protector diario. ¿Te pasó que un producto te irritó la piel? Contanos qué rutina usás hoy.',
    recursosVisuales: 'Primer plano aplicando protector solar con luz natural.',
    estiloEdicion: 'Cortes dinámicos 9:16 con subtítulos legibles.',
    musicaEfectos: 'Base suave sin tapar la voz.',
    descripcion: 'Cuidá tu rutina diaria.',
    palabrasClave: 'retinol, protector solar, cuidado facial',
    hashtags: '#skincare #estetica #retinol',
    serie: 'Mitos de consultorio'
  }]), 1, 'Estética facial');

  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].contentTypeCode, 'C');
  assert.equal(parsed[0].seriesName, 'Mitos de consultorio');
  assert.ok(parsed[0].productionSheet.whyItMatters.includes('Evita gastar'));
  assert.equal(parsed[0].bibleChecklist.passed, true);
});
