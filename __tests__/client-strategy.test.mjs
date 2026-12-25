import test from 'node:test';
import assert from 'node:assert/strict';
import { detectUnverifiedClaims } from '../karen-agency-vercel/api/_shared/claims-check.mjs';
import { buildClientStrategySnapshot, clientFromStrategySnapshot } from '../karen-agency-vercel/api/_shared/client-strategy.mjs';
import { evaluateBibleChecklist10 } from '../karen-agency-vercel/api/_shared/studio-ks-bible.mjs';
import { buildReelScriptPrompt } from '../karen-agency-vercel/api/_shared/reel-scripts.mjs';

test('detectUnverifiedClaims marca anécdotas de clientes y cifras sin respaldo', () => {
  const r = detectUnverifiedClaims({
    hook: 'Ayer un cliente me dijo que su tienda online no vendía nada',
    reveal: 'Con esto subimos las ventas un 68% en 2 semanas'
  });
  assert.equal(r.ok, false);
  assert.ok(r.issues.some(i => i.kind === 'anecdote'));
  assert.ok(r.issues.some(i => i.kind === 'figure' && i.text.includes('68')));
});

test('detectUnverifiedClaims acepta cifras que están en los datos comprobados y textos sin cifras', () => {
  assert.equal(detectUnverifiedClaims({ reveal: 'Respondemos el 90% de los DM en menos de 5 minutos' }, ['Responden el 90% de los DM (métrica real de noviembre)']).issues.filter(i => i.text.includes('90')).length, 0);
  assert.equal(detectUnverifiedClaims({ hook: '¿Tu tienda recibe consultas 24/7 y no vende? Son las 2 AM.' }).ok, true);
});

test('la Biblia pone en rojo un guion completo si inventa un testimonio', () => {
  const base = {
    hook: '¿Publicás todos los días y nadie te consulta por tus servicios?',
    hook2: 'El problema no es el algoritmo, es lo que comunicás en los primeros segundos',
    problem: 'Muchos negocios suben placas sueltas sin explicar qué problema concreto resuelven.',
    value: 'Mostrá primero el dolor real del cliente, explicá por qué pasa y da un paso práctico.',
    reveal: 'Mostrá qué problema resolvés antes de hablar de tu marca y cerrá con una pregunta real.',
    question: '¿Qué es lo que más te preguntan tus clientes antes de comprarte?',
    visualResources: 'Plano medio en el local mostrando consultas reales en el celular.'
  };
  assert.equal(evaluateBibleChecklist10(base).status, 'green');
  const bad = evaluateBibleChecklist10({ ...base, hook2: 'Una clienta me contó que vendió 300 pedidos en un día' });
  assert.equal(bad.status, 'red');
  assert.ok(bad.unverifiedClaims.some(i => i.kind === 'anecdote'), 'detecta «me contó» aunque termine en tilde');
  assert.ok(bad.unverifiedClaims.some(i => i.kind === 'figure'));
  assert.match(bad.warnings[0], /Dato no comprobado/);
});

test('buildClientStrategySnapshot resume dossier y balance sin datos sensibles, y vuelve a cliente para el prompt', () => {
  const client = {
    id: 'c1', businessName: 'Pizzería Demo', igHandle: '@pizzademo', niche: 'gastronomía', phone: '11-5555-0000', password: 'no',
    nicheDossier: { researchedAt: '2026-12-01', verifiedFacts: ['Abren de 19 a 1 h'], painPoints: ['Demora del delivery'], voiceAndLimits: { neverSay: ['la mejor pizza del mundo'] } },
    posts: [{ contentType: 'F', status: 'published', publishedAt: new Date().toISOString() }]
  };
  const snap = buildClientStrategySnapshot(client);
  assert.equal(snap.igHandle, 'pizzademo');
  assert.equal(snap.researched, true);
  assert.equal(snap.balance.counts.F, 1);
  assert.ok(snap.balance.recommendedNext.length > 0);
  assert.equal('phone' in snap, false);
  assert.equal(JSON.stringify(snap).includes('5555'), false);

  const back = clientFromStrategySnapshot(snap);
  const prompt = buildReelScriptPrompt({ count: 2, topicLabel: 'gastronomía', client: back, preferredContentTypes: ['B', 'z'] });
  assert.match(prompt, /Demora del delivery/);
  assert.match(prompt, /PROHIBIDO DECIR en esta marca: la mejor pizza del mundo/);
  assert.match(prompt, /PRIORIDAD EDITORIAL DEL MES \(tipos A-G con menor cobertura reciente\): B\n/);
});

test('las historias reales del cliente viajan en el snapshot y llegan al prompt de la Fábrica', () => {
  const story = 'En 2019 abrimos el local con dos hornos prestados y la primera noche se cortó la luz a las 21 h.';
  const snap = buildClientStrategySnapshot({
    id: 'c2', businessName: 'Pizzería Demo', niche: 'gastronomía',
    nicheDossier: { researchedAt: '2026-12-01', verifiedFacts: ['Abren de 19 a 1 h'], realStories: [story] },
    posts: []
  });
  assert.deepEqual(snap.dossier.realStories, [story]);
  const back = clientFromStrategySnapshot(snap);
  assert.deepEqual(back.nicheDossier.realStories, [story]);
  const prompt = buildReelScriptPrompt({ count: 1, topicLabel: 'gastronomía', client: back });
  assert.ok(prompt.includes(story), 'la historia real tiene que llegar entera al prompt');
});
