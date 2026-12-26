import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { curateStockMedia, getUsedStockIds, markStockIdsUsed, sanitizeStockQuery } from '../stock-curator.mjs';
import { researchNicheProblems, formatNicheProblemsBlock } from '../niche-problems.mjs';
import { buildReelScriptPrompt } from '../karen-agency-vercel/api/_shared/reel-scripts.mjs';

test('curateStockMedia evita repetidos persistentes y selecciona los elegidos por IA', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stock-curator-test-'));
  const historyPath = path.join(dir, 'stock-history.json');
  try {
    markStockIdsUsed('cli_1', ['px-1'], { filePath: historyPath });
    const catalog = [
      { id: 'px-1', source: 'pixabay', tags: 'stock chart trading', duration: 8, width: 720, height: 1280, url: 'https://pixabay.com/v1.mp4' },
      { id: 'px-2', source: 'pixabay', tags: 'cute cat sleeping', duration: 8, width: 720, height: 1280, url: 'https://pixabay.com/v2.mp4' },
      { id: 'px-3', source: 'pexels', tags: 'trader analyzing candlestick chart', duration: 10, width: 1080, height: 1920, url: 'https://videos.pexels.com/v3.mp4' },
      { id: 'px-4', source: 'pixabay', tags: 'cartoon logo subscribe', duration: 6, width: 720, height: 1280, url: 'https://pixabay.com/v4.mp4' }
    ];
    const res = await curateStockMedia({
      query: 'trading chart',
      phrase: 'No entres al mercado sin revisar tu riesgo',
      niche: 'trading',
      clientId: 'cli_1',
      kind: 'video',
      need: 1,
      historyPath,
      apiKey: 'k',
      searchFn: async () => ({ ok: true, items: catalog }),
      fetchImpl: async () => new Response(
        JSON.stringify({ model: 'qwen', choices: [{ message: { content: '{"picked":["px-3"],"rejectedReason":"px-2 fuera de tema","betterQuery":""}' } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    });
    assert.equal(res.curatedByAi, true);
    assert.deepEqual(res.items.map(i => i.id), ['px-3']);
    assert.deepEqual(getUsedStockIds('cli_1', { filePath: historyPath }), ['px-1', 'px-3']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('curateStockMedia hace segunda búsqueda si la IA propone betterQuery y cae a local sin pool', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stock-curator-q2-'));
  const historyPath = path.join(dir, 'stock-history.json');
  try {
    const queries = [];
    const res = await curateStockMedia({
      query: 'abstract success',
      phrase: 'Errores en limpieza facial',
      niche: 'estetica',
      need: 1,
      historyPath,
      apiKey: 'k',
      searchFn: async ({ q }) => {
        queries.push(q);
        if (q === 'abstract success') {
          return { ok: true, items: [{ id: 'a1', source: 'pixabay', tags: 'mountains clouds', duration: 9, width: 720, height: 1280, url: 'https://pixabay.com/a1.mp4' }] };
        }
        return { ok: true, items: [{ id: 'b1', source: 'pexels', tags: 'facial skincare treatment spa', duration: 11, width: 1080, height: 1920, url: 'https://videos.pexels.com/b1.mp4' }] };
      },
      fetchImpl: async (_u, opts) => {
        const body = JSON.parse(opts.body);
        const isFirst = body.messages[1].content.includes('abstract success');
        const content = isFirst
          ? '{"picked":[],"rejectedReason":"paisaje no encaja","betterQuery":"facial skincare spa"}'
          : '{"picked":["b1"],"rejectedReason":"","betterQuery":""}';
        return new Response(JSON.stringify({ model: 'qwen', choices: [{ message: { content } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
    });
    assert.ok(queries.includes('facial skincare spa'));
    assert.deepEqual(res.items.map(i => i.id), ['b1']);

    // Fallback local si el pool no responde
    const fb = await curateStockMedia({
      query: 'skincare',
      niche: 'estetica_fb',
      need: 1,
      historyPath,
      apiKey: 'k',
      searchFn: async () => ({
        ok: true,
        items: [
          { id: 'h1', source: 'pixabay', tags: 'skincare', duration: 8, width: 1280, height: 720, url: 'https://pixabay.com/h1.mp4' },
          { id: 'v1', source: 'pixabay', tags: 'skincare facial', duration: 8, width: 720, height: 1280, url: 'https://pixabay.com/v1.mp4' }
        ]
      }),
      fetchImpl: async () => {
        const err = new TypeError('fetch failed');
        err.cause = { code: 'ECONNREFUSED' };
        throw err;
      }
    });
    assert.equal(fb.curatedByAi, false);
    assert.deepEqual(fb.items.map(i => i.id), ['v1']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('researchNicheProblems cachea por nicho y buildReelScriptPrompt incluye el bloque', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'niche-prob-test-'));
  const cachePath = path.join(dir, 'niche-problems.json');
  try {
    let aiCalls = 0;
    const mockFetch = async () => {
      aiCalls++;
      return new Response(JSON.stringify({
        model: 'gemini-3.5-flash',
        choices: [{
          message: {
            content: JSON.stringify({
              problems: [
                { problem: 'Entrar sin plan y quemar la cuenta en dos días', whyItHurts: 'Genera frustración y pérdida real', debateAngle: '¿Disciplina o estrategia?', interactionQuestion: '¿Te pasó operar por impulso después de una pérdida?' },
                { problem: 'Mirar demasiados indicadores que se contradicen', whyItHurts: 'Paraliza la decisión', debateAngle: 'Simple vs complejo', interactionQuestion: '¿Cuántos indicadores dejás hoy en tu gráfico?' },
                { problem: 'Copiar entradas sin entender dónde poner el stop', whyItHurts: 'Depender de otros sin criterio', debateAngle: 'Señales vs aprendizaje', interactionQuestion: '¿Usás stop fijo o según la estructura del mercado?' }
              ]
            })
          }
        }]
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    };

    const p1 = await researchNicheProblems({ niche: 'trading', cachePath, apiKey: 'k', fetchImpl: mockFetch });
    const p2 = await researchNicheProblems({ niche: 'trading', cachePath, apiKey: 'k', fetchImpl: mockFetch });
    assert.equal(p1.length, 3);
    assert.equal(p2.length, 3);
    assert.equal(aiCalls, 1);

    const block = formatNicheProblemsBlock(p1);
    const prompt = buildReelScriptPrompt({ count: 3, topicLabel: 'Trading', nicheProblemsBlock: block });
    assert.ok(prompt.includes('PROBLEMÁTICAS REALES INVESTIGADAS DEL NICHO'));
    assert.ok(prompt.includes('Entrar sin plan y quemar la cuenta'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('sanitizeStockQuery y filtro de trading descartan velas de fuego y palabras ambiguas', async () => {
  assert.equal(sanitizeStockQuery('trader stress candle', 'trading'), 'trader stress candlestick chart');
  assert.equal(sanitizeStockQuery('red candles', 'finanzas'), 'red candlestick chart');
  assert.equal(sanitizeStockQuery('angry bull', 'trading'), 'angry bull stock market');
  assert.equal(sanitizeStockQuery('romantic candle dinner', 'gastronomia'), 'romantic candle dinner');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stock-curator-amb-'));
  const historyPath = path.join(dir, 'stock-history.json');
  try {
    const res = await curateStockMedia({
      query: 'trading candle',
      phrase: 'El error de operar sin stop loss',
      niche: 'trading',
      need: 2,
      historyPath,
      apiKey: 'k',
      searchFn: async () => ({
        ok: true,
        items: [
          { id: 'fire-1', source: 'pixabay', tags: 'candle, red-candle, flame, wick, burning', duration: 15, width: 720, height: 1280, url: 'https://pixabay.com/f1.mp4' },
          { id: 'ok-1', source: 'pixabay', tags: 'stock market candlestick chart trading', duration: 10, width: 720, height: 1280, url: 'https://pixabay.com/ok1.mp4' }
        ]
      }),
      fetchImpl: async () => {
        const err = new TypeError('fetch failed');
        err.cause = { code: 'ECONNREFUSED' };
        throw err;
      }
    });
    assert.equal(res.queryUsed, 'trading candlestick chart');
    assert.deepEqual(res.items.map(i => i.id), ['ok-1']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
