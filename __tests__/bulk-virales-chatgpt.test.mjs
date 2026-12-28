import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { buildViralNicheIntelligence, mergeConcurrent } from '../viral-hunter-routes.mjs';
import {
  buildChatgptCarouselPlan,
  parseChatgptBotStdout,
  parseChatgptLimitLine,
  parseChatgptLimitEvent,
  parseChatgptLimitResetAt,
  extractChatgptLimitInfo,
  getChatgptCooldown,
  recordChatgptCooldown,
  clearChatgptCooldown,
  runChatgptCarouselBot,
  CHATGPT_EXIT,
  CHATGPT_LIMIT_RE
} from '../chatgpt-carousel-bot.mjs';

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

test('extractChatgptLimitInfo y parseChatgptLimitResetAt detectan "mañana a las 12:11 p.m." con espacio fino', () => {
  const now = new Date(2026, 11, 28, 19, 25, 36, 0); // 28/12/2026 19:25:36 local
  const exactMsg = 'Alcanzaste tu límite de creación de imágenes\nPor ahora no te quedan generaciones de imágenes. Comienza una prueba gratis de Business para continuar o espera a que se restablezcan mañana a las 12:11\u202fp.m..';
  const info = extractChatgptLimitInfo(exactMsg, now);
  assert.ok(info);
  const until = new Date(info.resetAt);
  assert.equal(until.getFullYear(), 2026);
  assert.equal(until.getMonth(), 11);
  assert.equal(until.getDate(), 29);
  assert.equal(until.getHours(), 12);
  assert.equal(until.getMinutes(), 11);
  assert.match(info.resetText, /mañana 29\/12 a las 12:11/i);

  const evt = parseChatgptLimitEvent(`LIMIT:${JSON.stringify(info)}`);
  assert.equal(evt.resetAt, info.resetAt);
  assert.equal(parseChatgptLimitLine(`LIMIT:${JSON.stringify(info)}`), info.message);

  // Variantes de horario
  const am = parseChatgptLimitResetAt('Vuelve mañana a las 12:11 a.m.', now);
  assert.equal(am.getDate(), 29);
  assert.equal(am.getHours(), 0);
  assert.equal(am.getMinutes(), 11);

  const pm = parseChatgptLimitResetAt('Resets tomorrow at 3:05 PM', now);
  assert.equal(pm.getDate(), 29);
  assert.equal(pm.getHours(), 15);
  assert.equal(pm.getMinutes(), 5);

  const h24 = parseChatgptLimitResetAt('Se restablecen mañana a las 14:30.', now);
  assert.equal(h24.getDate(), 29);
  assert.equal(h24.getHours(), 14);
  assert.equal(h24.getMinutes(), 30);

  const rel = parseChatgptLimitResetAt('Intenta en 2 horas y 30 minutos', now);
  assert.equal(Math.round((rel.getTime() - now.getTime()) / 60_000), 150);

  const timeOnlyPassed = parseChatgptLimitResetAt('Se restablecen a las 12:11 p.m.', now);
  assert.equal(timeOnlyPassed.getDate(), 29);
  assert.equal(timeOnlyPassed.getHours(), 12);
  assert.equal(timeOnlyPassed.getMinutes(), 11);

  const morning = new Date(2026, 11, 28, 9, 0, 0, 0);
  const timeOnlyToday = parseChatgptLimitResetAt('Se restablecen a las 12:11 p.m.', morning);
  assert.equal(timeOnlyToday.getDate(), 28);
  assert.equal(timeOnlyToday.getHours(), 12);
  assert.equal(timeOnlyToday.getMinutes(), 11);

  const esDate = parseChatgptLimitResetAt('Se restablecen el 30 de diciembre a las 10:45 a.m.', now);
  assert.equal(esDate.getDate(), 30);
  assert.equal(esDate.getHours(), 10);
  assert.equal(esDate.getMinutes(), 45);

  assert.equal(parseChatgptLimitResetAt('Límite alcanzado sin hora explícita', now), null);
});

test('cooldown persistente por cuenta bloquea antes de abrir Chrome y vence exactamente a la hora indicada', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cgpt-limit-test-'));
  const prevStateFile = process.env.CHATGPT_LIMIT_STATE_FILE;
  process.env.CHATGPT_LIMIT_STATE_FILE = path.join(tmpDir, 'limits.json');
  try {
    const now = new Date(2026, 11, 28, 19, 25, 36, 0);
    const future = new Date(Date.now() + 60 * 60_000);
    const jobFile = path.join(tmpDir, 'job.json');
    fs.writeFileSync(jobFile, JSON.stringify({ outDir: path.join(tmpDir, 'out'), sheets: [{ sheetIndex: 1, gridPrompt: 'test', slides: [] }] }));

    recordChatgptCooldown('@ClienteTest', {
      message: 'Alcanzaste tu límite de creación de imágenes',
      resetAt: future.toISOString(),
      resetText: 'mañana a las 12:11'
    });
    assert.ok(getChatgptCooldown('clientetest'));
    assert.equal(getChatgptCooldown('clientetest', new Date(future.getTime() + 1000)), null);

    // El bot debe salir con código LIMIT (3) sin intentar abrir Chrome
    const code = await runChatgptCarouselBot({ job: jobFile, account: 'clientetest' });
    assert.equal(code, CHATGPT_EXIT.LIMIT);

    // Sin hora explícita cae a la próxima medianoche local
    const savedFallback = recordChatgptCooldown('sinhora', { message: 'Daily limit' }, now);
    const fbDate = new Date(savedFallback.resetAt);
    assert.equal(fbDate.getDate(), 29);
    assert.equal(fbDate.getHours(), 0);
    assert.equal(fbDate.getMinutes(), 0);

    clearChatgptCooldown('clientetest');
    assert.equal(getChatgptCooldown('clientetest'), null);
  } finally {
    if (prevStateFile === undefined) delete process.env.CHATGPT_LIMIT_STATE_FILE;
    else process.env.CHATGPT_LIMIT_STATE_FILE = prevStateFile;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
