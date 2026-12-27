import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { buildViralNicheIntelligence, mergeConcurrent } from '../viral-hunter-routes.mjs';
import { buildChatgptCarouselPlan, parseChatgptBotStdout, parseChatgptLimitLine, CHATGPT_LIMIT_RE } from '../chatgpt-carousel-bot.mjs';

test('buildViralNicheIntelligence normaliza respuesta IA y cae en respaldo si falla LLM', async () => {
  const aiRes = await buildViralNicheIntelligence({
    niche: 'trading',
    items: [
      { platform: 'instagram', views: 50000, outlier: 4.2, caption: 'Por qué quemar tu cuenta es culpa del stop loss', viralScore: 92 }
    ],
    prevInsights: { learnedPatterns: ['Los ganchos de error retienen mejor'] },
    problemsFn: async () => [{ problem: 'Operar sin stop loss por miedo', debateAngle: 'Disciplina vs intuición' }],
    llmFn: async () => ({
      parsed: {
        trendSummary: 'Hoy rinden fuerte los videos de gestión de riesgo.',
        winningHooks: ['Dejá de mover el stop loss', 'El error que quema cuentas'],
        nicheProblems: ['Operar sin plan', 'Sobreoperar tras perder'],
        learnedPatterns: ['Error + cifra concreta aumenta comentarios'],
        recommendedAngles: ['Mito vs realidad']
      }
    })
  });
  assert.equal(aiRes.trendSummary, 'Hoy rinden fuerte los videos de gestión de riesgo.');
  assert.equal(aiRes.winningHooks.length, 2);
  assert.equal(aiRes.nicheProblems.length, 2);
  assert.equal(aiRes.learnedPatterns[0], 'Error + cifra concreta aumenta comentarios');
  assert.ok(aiRes.updatedAt);

  const fallbackRes = await buildViralNicheIntelligence({
    niche: 'trading',
    items: [{ platform: 'youtube', views: 10000, outlier: 2.1, caption: 'Error fatal al operar', viralScore: 80 }],
    prevInsights: { learnedPatterns: ['Patrón previo'] },
    problemsFn: async () => [{ problem: 'Sobreapalancamiento en principiantes', debateAngle: 'Riesgo controlado' }],
    llmFn: async () => { throw new Error('pool offline'); }
  });
  assert.ok(fallbackRes.trendSummary.includes('trading'));
  assert.deepEqual(fallbackRes.nicheProblems, ['Sobreapalancamiento en principiantes']);
  assert.deepEqual(fallbackRes.learnedPatterns, ['Patrón previo']);
});

test('mergeConcurrent conserva aiInsights existentes si la corrida no trajo nuevos', () => {
  const ran = { config: { accounts: ['a'] }, items: [], hidden: [], weights: {} };
  const latest = { config: { accounts: ['a'] }, items: [], hidden: [], weights: {}, aiInsights: { trendSummary: 'ok' } };
  const merged = mergeConcurrent(ran, latest, JSON.stringify(ran.config));
  assert.deepEqual(merged.aiInsights, { trendSummary: 'ok' });
});

test('buildChatgptCarouselPlan arma hoja 2x2 de 4 placas con texto en español y respaldo seguro', async () => {
  const plan = await buildChatgptCarouselPlan({
    client: { businessName: 'TradeShare', niche: 'trading', tone: 'directo' },
    problems: [{ problem: 'Mover el stop loss cuando el precio baja', whyItHurts: 'Convierte pérdidas chicas en desastres.', debateAngle: 'Disciplina', interactionQuestion: '¿Te pasó esto?' }],
    sheets: 1,
    llmFn: async () => ({
      parsed: {
        topic: 'La trampa del stop loss',
        problem: 'Mover el stop loss cuando el precio baja',
        caption: 'No muevas tu stop loss.',
        hashtags: '#trading #riesgo',
        slides: [
          { slide: 1, kicker: 'TRADING', headline: 'Dejá de mover tu stop loss', subline: 'Es el error #1' },
          { slide: 2, kicker: 'ERROR', headline: 'Convertís pérdida chica en desastre', subline: 'Cuando no hay plan' },
          { slide: 3, kicker: 'EL PLAN', headline: 'El riesgo se define antes', subline: 'No en medio de la vela' },
          { slide: 4, kicker: 'DEBATE', headline: '¿Respetás tu stop loss?', subline: 'Contame abajo' }
        ]
      }
    })
  });
  assert.equal(plan.topic, 'La trampa del stop loss');
  assert.equal(plan.slides.length, 4);
  assert.equal(plan.sheets.length, 1);
  assert.match(plan.sheets[0].gridPrompt, /CUADRÍCULA EXACTA DE 2×2/i);

  const fb = await buildChatgptCarouselPlan({
    client: { businessName: 'MiNegocio', niche: 'estética' },
    problems: [],
    sheets: 1,
    llmFn: async () => { throw new Error('offline'); }
  });
  assert.equal(fb.slides.length, 4);
  assert.ok(fb.topic.length > 5);
});

test('parseChatgptBotStdout y parseChatgptLimitLine parsean líneas del bot correctamente', () => {
  const img = parseChatgptBotStdout('IMAGE:{"slide":2,"file":"/tmp/slide-2.png","headline":"Clave 1","sizeBytes":120300}');
  assert.deepEqual(img, { slide: 2, file: '/tmp/slide-2.png', headline: 'Clave 1', sizeBytes: 120300 });
  assert.equal(parseChatgptBotStdout('log normal'), null);
  assert.equal(parseChatgptBotStdout('IMAGE:{broken'), null);

  const lim = parseChatgptLimitLine('LIMIT:{"message":"Llegaste al límite diario de imágenes"}');
  assert.equal(lim, 'Llegaste al límite diario de imágenes');
  assert.match("You've reached your daily limit for creating images", CHATGPT_LIMIT_RE);
});
