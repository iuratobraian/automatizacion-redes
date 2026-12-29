import test from 'node:test';
import assert from 'node:assert/strict';
import {
  callDecisionsApi,
  classifyPrivateMessage,
  evaluateContentQuality,
  filterStockCandidatesWithDecision,
  scoreProspectWithDecision,
  rankStoryQuotesWithDecision,
  getDecisionsQuotaStatus,
  resetDecisionsCooldown
} from '../gemini-decisions.mjs';
import { generateWhatsappReply } from '../whatsapp-service.mjs';
import { scoreLeadMessageSmart } from '../lead-scoring-engine.mjs';

function mockJsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() { return body; },
    async text() { return JSON.stringify(body); }
  };
}

test('callDecisionsApi prioriza Google AI Studio directo con gemini-decision-2 cuando hay clave', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return mockJsonResponse(200, {
      model: 'gemini-decision-2',
      answers: { ok: { type: 'noul', noul: 0.92, confidence: 0.9 } },
      usageMetadata: { inputTokenCount: 40, outputTokenCount: 0 }
    });
  };
  const res = await callDecisionsApi({
    state: 'texto de prueba',
    questions: { ok: { type: 'noul', instructions: 'Test?' } },
    env: { GEMINI_API_KEY: 'fake-test-key' },
    fetchImpl
  });
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /generativelanguage\.googleapis\.com\/v1beta\/decisions/);
  assert.equal(calls[0].headers['x-goog-api-key'], 'fake-test-key');
  assert.equal(calls[0].body.model, 'gemini-decision-2');
  assert.equal(calls[0].body.input, 'texto de prueba');
  assert.equal(res.provider, 'google-direct');
  assert.equal(res.engine, 'google-direct/gemini-decision-2');
});

test('callDecisionsApi hace relevo automático a FreeLLMAPI con gemini-decision-1 si falla el directo', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    if (url.includes('generativelanguage')) return mockJsonResponse(503, { error: 'down' });
    return mockJsonResponse(200, {
      model: 'gemini-decision-1',
      provider: 'google',
      answers: { ok: { type: 'noul', noul: 0.8, confidence: 0.8 } },
      usage: { input_tokens: 30, output_tokens: 0 }
    });
  };
  const res = await callDecisionsApi({
    state: 'mensaje',
    questions: { ok: { type: 'noul', instructions: 'Test?' } },
    env: { GEMINI_API_KEY: 'fake-direct', FREELLMAPI_BASE_URL: 'http://127.0.0.1:31415/v1' },
    apiKey: 'fake-pool',
    fetchImpl
  });
  assert.equal(calls.length, 2);
  assert.match(calls[1].url, /\/decisions$/);
  assert.equal(calls[1].body.model, 'gemini-decision-1');
  assert.equal(calls[1].body.state, 'mensaje');
  assert.equal(res.engine, 'decisions/gemini-decision-1');
});

test('callDecisionsApi devuelve null en silencio si está desactivado o sin servicio', async () => {
  const r1 = await callDecisionsApi({
    state: 'hola',
    questions: { q: { type: 'noul', instructions: 'x' } },
    env: { DISABLE_DECISIONS_API: '1' }
  });
  assert.equal(r1, null);

  const r2 = await callDecisionsApi({
    state: 'hola',
    questions: { q: { type: 'noul', instructions: 'x' } },
    env: {},
    apiKey: 'fake-pool',
    fetchImpl: async () => { throw Object.assign(new Error('ECONNREFUSED'), { code: 'ECONNREFUSED' }); }
  });
  assert.equal(r2, null);
});

test('classifyPrivateMessage devuelve intención, hotLead, needsHuman y urgencia', async () => {
  const fetchImpl = async () => mockJsonResponse(200, {
    model: 'gemini-decision-1',
    provider: 'google',
    answers: {
      intent: { choice: 'consulta_precio', confidence: 0.96, type: 'choice' },
      is_hot_lead: { noul: 0.91, confidence: 0.9, type: 'noul' },
      needs_human: { noul: 0.12, confidence: 0.88, type: 'noul' },
      is_spam_or_abuse: { noul: 0.01, confidence: 0.99, type: 'noul' },
      urgency: { score: 1.8, type: 'score' }
    }
  });
  const res = await classifyPrivateMessage('Cuánto sale el plan mensual?', {
    channel: 'instagram_dm',
    niche: 'estetica',
    env: {},
    apiKey: 'fake',
    fetchImpl
  });
  assert.equal(res.intentKey, 'consulta_precio');
  assert.equal(res.hotLead, true);
  assert.equal(res.needsHuman, false);
  assert.equal(res.isSpamOrAbuse, false);
  assert.equal(res.urgency, 'alta');
  assert.equal(res.hotLeadScore, 91);
});

test('evaluateContentQuality calcula score 0-100 y señala áreas débiles', async () => {
  const fetchImpl = async () => mockJsonResponse(200, {
    model: 'gemini-decision-1',
    provider: 'google',
    answers: {
      overall_score: { score: 3.5, confidence: 0.85, type: 'score' },
      hook_strength: { noul: 0.92, type: 'noul' },
      clarity_focus: { noul: 0.88, type: 'noul' },
      no_generic_fluff: { noul: 0.95, type: 'noul' },
      saveable_value: { noul: 0.85, type: 'noul' },
      strong_cta: { noul: 0.45, type: 'noul' },
      niche_fit: { noul: 0.9, type: 'noul' }
    }
  });
  const res = await evaluateContentQuality('El 90% quema su cuenta por esta regla de riesgo.', {
    contentType: 'reel',
    niche: 'trading',
    env: {},
    apiKey: 'fake',
    fetchImpl
  });
  assert.ok(res.score >= 80);
  assert.equal(res.passed, true);
  assert.equal(res.weakestAreas.length, 1);
  assert.match(res.weakestAreas[0], /cierre/i);
});

test('filterStockCandidatesWithDecision elige los relevantes y descarta fuera de tema', async () => {
  const fetchImpl = async () => mockJsonResponse(200, {
    model: 'gemini-decision-1',
    provider: 'google',
    answers: {
      c_0: { noul: 0.12, type: 'noul' },
      c_1: { noul: 0.93, type: 'noul' },
      c_2: { noul: 0.81, type: 'noul' }
    }
  });
  const res = await filterStockCandidatesWithDecision({
    candidates: [
      { id: 'wax', tags: 'candle flame birthday', width: 1080, height: 1920 },
      { id: 'chart1', tags: 'candlestick chart trading', width: 1080, height: 1920 },
      { id: 'chart2', tags: 'stock market screen', width: 1920, height: 1080 }
    ],
    query: 'trading chart',
    niche: 'trading',
    need: 2,
    env: {},
    apiKey: 'fake',
    fetchImpl
  });
  assert.deepEqual(res.picked, ['chart1', 'chart2']);
  assert.equal(res.rejectedCount, 1);
});

test('rankStoryQuotesWithDecision ordena por mayor impacto editorial', async () => {
  const fetchImpl = async () => mockJsonResponse(200, {
    model: 'gemini-decision-1',
    provider: 'google',
    answers: {
      q_0: { score: 0.9, type: 'score' },
      q_1: { score: 2.8, type: 'score' }
    }
  });
  const ranked = await rankStoryQuotesWithDecision([
    { kicker: 'TIP', headline: 'Frase normal' },
    { kicker: 'CLAVE', headline: 'Ganar rompiendo tu plan te enseña a perder después.' }
  ], { niche: 'trading', env: {}, apiKey: 'fake', fetchImpl });
  assert.equal(ranked[0].kicker, 'CLAVE');
  assert.ok(ranked[0].quality.score > ranked[1].quality.score);
});

test('generateWhatsappReply deriva a humano cuando el clasificador detecta reclamo o pedido humano', async () => {
  let llmCalled = false;
  const out = await generateWhatsappReply({
    client: { businessName: 'Test Marca', niche: 'estetica', whatsappConfig: { enabled: true } },
    incomingText: 'Necesito hablar ya con una persona por un problema con mi compra',
    llmFn: async () => { llmCalled = true; return { text: 'no debería' }; },
    classifyFn: async () => ({ needsHuman: true, isSpamOrAbuse: false, intent: 'reclamo / problema', engine: 'decisions/gemini-decision-1' })
  });
  assert.equal(out.handoff, true);
  assert.equal(llmCalled, false);
});

test('generateWhatsappReply frena spam evidente sin gastar LLM generativo', async () => {
  let llmCalled = false;
  const out = await generateWhatsappReply({
    client: { businessName: 'Test Marca', niche: 'estetica', whatsappConfig: { enabled: true } },
    incomingText: 'GANÁ 500 USD POR DÍA ENTRA A MI LINK CRYPTO',
    llmFn: async () => { llmCalled = true; return { text: 'no debería' }; },
    classifyFn: async () => ({ needsHuman: false, isSpamOrAbuse: true, spamScore: 97, intent: 'spam', engine: 'decisions/gemini-decision-1' })
  });
  assert.equal(out.blockedSpam, true);
  assert.equal(out.reply, '');
  assert.equal(llmCalled, false);
});

test('scoreProspectWithDecision y scoreLeadMessageSmart refinan casos ambiguos', async () => {
  const fetchImpl = async () => mockJsonResponse(200, {
    model: 'gemini-decision-1',
    provider: 'google',
    answers: {
      tier: { choice: 'Avanzado', confidence: 0.87, type: 'choice' },
      is_good_fit: { noul: 0.86, type: 'noul' },
      fit_score: { score: 3.1, type: 'score' }
    }
  });
  const direct = await scoreProspectWithDecision('Tengo un estudio de arquitectura con 8 empleados y quiero escalar clientes.', {
    niche: 'marketing', env: {}, apiKey: 'fake', fetchImpl
  });
  assert.equal(direct.tier, 'Avanzado');
  assert.equal(direct.isGoodFit, true);

  const smart = await scoreLeadMessageSmart('Manejo carteras de terceros y busco ordenar mis procesos.', {}, {
    niche: 'trading', env: {}, apiKey: 'fake', fetchImpl
  });
  assert.equal(smart.tier, 'Avanzado');
  assert.equal(smart.engine, 'decisions/gemini-decision-1');
});

test('cortacircuito: cuando Google directo agota la cuota diaria, saltea al pool en llamadas siguientes', async () => {
  resetDecisionsCooldown();
  let directCalls = 0;
  let poolCalls = 0;
  const fetchImpl = async (url) => {
    if (url.includes('generativelanguage')) {
      directCalls++;
      return mockJsonResponse(429, { error: { message: 'Quota exceeded per day (RPD limit)' } });
    }
    poolCalls++;
    return mockJsonResponse(200, {
      model: 'gemini-decision-1',
      provider: 'google',
      answers: { ok: { type: 'noul', noul: 0.85, confidence: 0.85 } }
    });
  };
  const r1 = await callDecisionsApi({
    state: 'primer mensaje',
    questions: { ok: { type: 'noul', instructions: 'x' } },
    env: { GEMINI_DECISION_API_KEY: 'fake-direct', FREELLMAPI_BASE_URL: 'http://127.0.0.1:31415/v1' },
    apiKey: 'fake-pool',
    fetchImpl
  });
  assert.equal(r1.engine, 'decisions/gemini-decision-1');
  assert.equal(directCalls, 1);
  assert.equal(poolCalls, 1);
  assert.equal(getDecisionsQuotaStatus().directBlocked, true);
  assert.equal(getDecisionsQuotaStatus().reason, 'cuota_diaria_agotada');

  // Segunda llamada: NO vuelve a pegar al directo agotado; va directo al pool
  const r2 = await callDecisionsApi({
    state: 'segundo mensaje',
    questions: { ok: { type: 'noul', instructions: 'x' } },
    env: { GEMINI_DECISION_API_KEY: 'fake-direct', FREELLMAPI_BASE_URL: 'http://127.0.0.1:31415/v1' },
    apiKey: 'fake-pool',
    fetchImpl
  });
  assert.equal(r2.engine, 'decisions/gemini-decision-1');
  assert.equal(directCalls, 1);
  assert.equal(poolCalls, 2);
  resetDecisionsCooldown();
});
