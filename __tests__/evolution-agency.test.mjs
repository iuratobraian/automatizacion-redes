import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { personalizeProspectMessageWithAI } from '../prospect-messages.mjs';
import { analyzeAndReplyDm } from '../agency-manager.mjs';
import {
  recordEvolutionEvent,
  getEvolutionState,
  computeDailyMetrics,
  buildDailyExecutiveSummary
} from '../evolution-memory.mjs';

test('personalizeProspectMessageWithAI reescribe con IA y rechaza placeholders o salida inválida', async () => {
  const base = 'Hola Ana! Te escribo de Karen Studio. Vi @ana_estetica y te quería contar una idea.';
  const ok = await personalizeProspectMessageWithAI({
    prospect: { username: 'ana_estetica', fullName: 'Ana Perez', niche: 'estetica', city: 'Córdoba' },
    baseMessage: base,
    apiKey: 'k',
    fetchImpl: async () => new Response(
      JSON.stringify({ model: 'qwen', choices: [{ message: { content: '"Hola Ana! Pasé por tu perfil de estética en Córdoba y me encantó tu trabajo. ¿Te cuento una idea simple?"' } }] }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    )
  });
  assert.ok(!ok.startsWith('"') && !ok.endsWith('"'));
  assert.ok(ok.includes('Córdoba'));

  const badPlaceholder = await personalizeProspectMessageWithAI({
    prospect: { username: 'ana_estetica' },
    baseMessage: base,
    apiKey: 'k',
    fetchImpl: async () => new Response(
      JSON.stringify({ model: 'qwen', choices: [{ message: { content: 'Hola {nombre}! Vi tu perfil y tengo una idea increíble para vos.' } }] }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    )
  });
  assert.equal(badPlaceholder, base);

  const tooShort = await personalizeProspectMessageWithAI({
    prospect: { username: 'ana_estetica' },
    baseMessage: base,
    apiKey: 'k',
    fetchImpl: async () => new Response(
      JSON.stringify({ model: 'qwen', choices: [{ message: { content: 'Hola!' } }] }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    )
  });
  assert.equal(tooShort, base);
});

test('analyzeAndReplyDm detecta hotLead con JSON y limpia comillas', async () => {
  const r = await analyzeAndReplyDm({
    client: { businessName: 'Clínica Luna', niche: 'estética' },
    incomingText: 'Hola, cuánto sale la limpieza facial y qué turnos tienen?',
    senderUsername: 'lucia_m',
    apiKey: 'k',
    fetchImpl: async () => new Response(
      JSON.stringify({
        model: 'qwen',
        choices: [{
          message: {
            content: '{"reply":"Hola Lucía! Tenemos turnos esta semana, contame qué día te queda cómodo y te paso los valores.","hotLead":true,"intent":"consulta precio y turno","summary":"Pregunta precio y turnos de limpieza facial"}'
          }
        }]
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    )
  });
  assert.equal(r.hotLead, true);
  assert.equal(r.intent, 'consulta precio y turno');
  assert.ok(r.reply.includes('Lucía'));
  assert.equal(r.engine, 'freellmapi/qwen');
});

test('evolution-memory guarda eventos y arma resumen diario determinístico si el pool no responde', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evo-mem-test-'));
  const filePath = path.join(dir, 'evolution-memory.json');
  try {
    recordEvolutionEvent('director', { niche: 'trading', score: 88, verdict: 'Buen ritmo y gancho claro' }, { filePath });
    const state = getEvolutionState({ filePath });
    assert.equal(state.events.length, 1);
    assert.equal(state.events[0].score, 88);

    const today = new Date().toISOString().slice(0, 10);
    const db = {
      clients: [{
        id: 'c1',
        dms: [
          { direction: 'received', username: 'juan_t', timestamp: `${today}T10:00:00Z`, hotLead: true, status: 'replied', repliedAt: `${today}T10:05:00Z` },
          { direction: 'received', username: 'sol_g', timestamp: `${today}T11:00:00Z`, hotLead: false, status: 'unread' }
        ]
      }],
      agencyProspects: [
        { username: 'p1', status: 'contacted', contactedAt: `${today}T09:00:00Z` },
        { username: 'p2', status: 'approved' }
      ]
    };
    const m = computeDailyMetrics({ db, state, dayKey: today });
    assert.equal(m.dmsReceivedToday, 2);
    assert.equal(m.dmsRepliedToday, 1);
    assert.equal(m.hotLeadsToday, 1);
    assert.equal(m.prospectsContactedToday, 1);
    assert.equal(m.prospectsPending, 1);
    assert.equal(m.directorReviewsToday, 1);
    assert.equal(m.directorAvgScore, 88);

    const summary = await buildDailyExecutiveSummary({
      db,
      state,
      filePath,
      fetchImpl: async () => {
        const err = new TypeError('fetch failed');
        err.cause = { code: 'ECONNREFUSED' };
        throw err;
      }
    });
    assert.equal(summary.source, 'local');
    assert.ok(summary.text.includes('@juan_t'));
    assert.ok(getEvolutionState({ filePath }).lastSummary?.text);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
