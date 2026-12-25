import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REEL_TOPICS,
  resolveReelTopic,
  buildReelScriptPrompt,
  parseReelScripts,
  fallbackReelScripts,
  assignVisualPlan,
  evaluateScriptQuality,
  looksGeneric,
  planScriptMix
} from '../karen-agency-vercel/api/_shared/reel-scripts.mjs';
import * as rootReExport from '../reel-scripts.mjs';

test('reel-scripts raíz re-exporta la fuente compartida', () => {
  assert.equal(rootReExport.buildReelScriptPrompt, buildReelScriptPrompt);
  assert.equal(rootReExport.parseReelScripts, parseReelScripts);
  assert.equal(rootReExport.REEL_TOPICS, REEL_TOPICS);
});

test('buildReelScriptPrompt incluye Agente Master, cliente, anti-repetición y KS+', () => {
  const prompt = buildReelScriptPrompt({
    count: 4,
    topicLabel: REEL_TOPICS.estetica,
    brief: 'foco en limpieza facial',
    client: {
      businessName: 'Aura Estética',
      niche: 'Estética facial',
      brandTone: 'cálido y profesional',
      targetAudience: 'mujeres 25-45',
      city: 'Palermo',
      growthInsights: { rules: ['Mostrar el paso a paso real funciona mejor'] }
    },
    ksMode: true,
    existingHooks: ['¿Tu piel se ve apagada después del verano?'],
    seed: 42
  });

  assert.match(prompt, /AGENTE MASTER/);
  assert.match(prompt, /Aura Estética/);
  assert.match(prompt, /Palermo/);
  assert.match(prompt, /Mostrar el paso a paso real funciona mejor/);
  assert.match(prompt, /MODO DISEÑOS KS\+/);
  assert.match(prompt, /¿Tu piel se ve apagada después del verano\?/);
  assert.match(prompt, /PROHIBIDO inventar cifras/);
});

test('parseReelScripts extrae todos los campos, filtra relleno genérico y calcula puntaje >= 8', () => {
  const raw = JSON.stringify([
    {
      gancho: 'El error al limpiar tu piel de noche',
      destacado: 'limpiar tu piel',
      etiqueta: 'ERROR',
      gancho2: 'La mayoría frota con toalla seca',
      mensajes: ['Paso 1: agua tibia', 'Paso 2: gel suave sin alcohol', 'Paso 3: secar con toques'],
      revelacion: 'Cambiá el frote por presión suave con toalla limpia para evitar irritación diaria.',
      cta: 'Comentá "RUTINA" y te pasamos la guía',
      vozEnOff: 'El error al limpiar tu piel de noche. La mayoría frota con toalla seca.',
      descripcion: 'Cuidá tu barrera cutánea con estos 3 pasos simples en casa.',
      hashtags: '#skincare #estetica #cuidadodelapiel #palermo',
      comentarioFijado: '¿Querés que evaluemos tu tipo de piel? Comentá RUTINA.',
      textoPortada: 'Error nocturno de skincare',
      pilar: 'educativo',
      formato: 'Error frecuente',
      formatoAudiovisual: 'tutorial',
      interaccion: 'Comentar palabra clave',
      estiloVisual: 'educativo-estructurado',
      plantillaSugerida: 'mini-tutorial'
    },
    {
      gancho: 'Esto te va a cambiar la vida hoy',
      revelacion: 'Un boom de resultados garantizados.'
    }
  ]);

  const parsed = parseReelScripts(raw, 4, 'Estética');
  assert.equal(parsed.length, 1);
  const s = parsed[0];
  assert.equal(s.hook, 'El error al limpiar tu piel de noche');
  assert.equal(s.hook2, 'La mayoría frota con toalla seca');
  assert.equal(s.messages.length, 3);
  assert.equal(s.suggestedTemplate, 'mini-tutorial');
  assert.equal(s.visualStyle, 'educativo-estructurado');
  assert.ok(s.score.average >= 8, `Se esperaba score >= 8, vino ${s.score.average}`);
  assert.equal(s.score.passed, true);
});

test('looksGeneric y evaluateScriptQuality detectan relleno vacío', () => {
  assert.equal(looksGeneric('Hay una lluvia de reacciones con esto'), true);
  assert.equal(looksGeneric('3 señales de que tu presupuesto tiene fugas'), false);
  const badScore = evaluateScriptQuality({ hook: 'Esto lo cambia todo', reveal: 'Resultados garantizados' });
  assert.equal(badScore.passed, false);
  assert.ok(badScore.average < 8);
});

test('fallbackReelScripts y planScriptMix generan lote variado con metadata visual', () => {
  const mix = planScriptMix(6, 123);
  const fws = new Set(mix.map(m => m.framework.id));
  const pillars = new Set(mix.map(m => m.pillar.id));
  assert.equal(fws.size, 6);
  assert.equal(pillars.size, 6);

  const scripts = fallbackReelScripts({ businessName: 'Café Norte', niche: 'Cafetería', igHandle: 'cafenorte' }, 4, 99);
  assert.equal(scripts.length, 4);
  for (const s of scripts) {
    assert.ok(s.hook && s.hook2 && s.reveal && s.cta);
    assert.ok(Array.isArray(s.messages) && s.messages.length >= 2);
    assert.ok(s.suggestedTemplate);
    assert.ok(Array.isArray(s.suggestedStickers) && s.suggestedStickers.length >= 2);
    assert.ok(Array.isArray(s.suggestedSfx) && s.suggestedSfx.length >= 2);
    // Es el respaldo sin IA (frases fijas por rubro): sirve para no quedar sin nada, pero el juez lo marca para reescribir
    assert.equal(s.template, true);
    assert.equal(s.score.passed, false);
  }
  assert.equal(resolveReelTopic({ niche: 'Tienda online de ropa' }), 'moda');
});

test('assignVisualPlan asigna ksPreset cuando ksMode está activo', () => {
  const plan = assignVisualPlan({ hook: 'Tu marca merece claridad', pillar: 'comercial' }, 0, 5, { ksMode: true });
  assert.equal(plan.visualStyle, 'ks-alto-impacto');
  assert.ok(plan.ksPreset.startsWith('libre_'));
});
