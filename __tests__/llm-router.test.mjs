import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  isTextOnlyGeminiParts,
  extractJsonFromText,
  callFreeLlmApi,
  resolveFreeLlmApiKey,
  resetLlmRouterCache
} from '../llm-router.mjs';

test('isTextOnlyGeminiParts identifica solo partes de texto puro', () => {
  assert.equal(isTextOnlyGeminiParts([{ text: 'hola' }]), true);
  assert.equal(isTextOnlyGeminiParts([{ text: 'a' }, { text: 'b' }]), true);
  assert.equal(isTextOnlyGeminiParts([{ text: 'a' }, { inline_data: { mime_type: 'audio/mp3', data: 'abc' } }]), false);
  assert.equal(isTextOnlyGeminiParts([{ inlineData: { mimeType: 'video/mp4', data: 'abc' } }]), false);
  assert.equal(isTextOnlyGeminiParts([{ file_data: { file_uri: 'x' } }]), false);
  assert.equal(isTextOnlyGeminiParts([{ fileData: { fileUri: 'x' } }]), false);
  assert.equal(isTextOnlyGeminiParts([]), false);
  assert.equal(isTextOnlyGeminiParts(null), false);
});

test('extractJsonFromText parsea JSON limpio, fenced y con texto alrededor', () => {
  assert.deepEqual(extractJsonFromText('{"ok":true,"n":1}'), { ok: true, n: 1 });
  assert.deepEqual(extractJsonFromText('```json\n{"ok":true}\n```'), { ok: true });
  assert.deepEqual(extractJsonFromText('Respuesta:\n[{"id":1},{"id":2}]\nFin.'), [{ id: 1 }, { id: 2 }]);
  assert.throws(() => extractJsonFromText('sin json aca'));
});

test('callFreeLlmApi retorna éxito en el primer modelo', async () => {
  resetLlmRouterCache();
  const calls = [];
  const res = await callFreeLlmApi({
    userPrompt: 'Deci OK',
    models: ['m1', 'm2'],
    apiKey: 'test-key-1',
    baseUrl: 'http://127.0.0.1:31415/v1',
    env: {},
    fetchImpl: async (url, opts) => {
      calls.push({ url, body: JSON.parse(opts.body) });
      return new Response(
        JSON.stringify({ model: 'm1-actual', choices: [{ message: { content: 'OK' } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'http://127.0.0.1:31415/v1/chat/completions');
  assert.equal(calls[0].body.model, 'm1');
  assert.deepEqual(res, {
    text: 'OK',
    json: null,
    model: 'm1-actual',
    requestedModel: 'm1',
    engine: 'freellmapi'
  });
});

test('callFreeLlmApi hace fallback ante 429/503 al siguiente modelo', async () => {
  const seen = [];
  const res = await callFreeLlmApi({
    userPrompt: 'Dame json',
    models: ['m1', 'm2', 'm3'],
    json: true,
    apiKey: 'test-key-2',
    env: {},
    fetchImpl: async (_url, opts) => {
      const m = JSON.parse(opts.body).model;
      seen.push(m);
      if (m === 'm1') return new Response('rate limit', { status: 429 });
      if (m === 'm2') return new Response('unavailable', { status: 503 });
      return new Response(
        JSON.stringify({ model: 'm3', choices: [{ message: { content: '```json\n{"ok":true}\n```' } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
  });
  assert.deepEqual(seen, ['m1', 'm2', 'm3']);
  assert.equal(res.model, 'm3');
  assert.deepEqual(res.json, { ok: true });
});

test('callFreeLlmApi corta inmediato ante ECONNREFUSED', async () => {
  let attempts = 0;
  const res = await callFreeLlmApi({
    userPrompt: 'Hola',
    models: ['m1', 'm2', 'm3'],
    apiKey: 'test-key-3',
    env: {},
    fetchImpl: async () => {
      attempts += 1;
      const err = new TypeError('fetch failed');
      err.cause = { code: 'ECONNREFUSED' };
      throw err;
    }
  });
  assert.equal(attempts, 1);
  assert.equal(res, null);
});

test('callFreeLlmApi devuelve null con DISABLE_FREELLMAPI=1 o sin apiKey', async () => {
  resetLlmRouterCache();
  let called = false;
  const r1 = await callFreeLlmApi({
    userPrompt: 'Hola',
    apiKey: 'test-key-4',
    env: { DISABLE_FREELLMAPI: '1' },
    fetchImpl: async () => { called = true; return new Response('{}', { status: 200 }); }
  });
  assert.equal(r1, null);
  assert.equal(called, false);

  const r2 = await callFreeLlmApi({
    userPrompt: 'Hola',
    apiKey: '',
    env: {},
    fetchImpl: async () => { called = true; return new Response('{}', { status: 200 }); }
  });
  assert.equal(r2, null);
  assert.equal(called, false);
});

test('resolveFreeLlmApiKey no cachea null permanentemente y detecta cambios en DB', async () => {
  resetLlmRouterCache();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-router-test-'));
  const dbPath = path.join(dir, 'freeapi.db');
  try {
    assert.equal(await resolveFreeLlmApiKey({ env: {}, dbPath }), null);

    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(dbPath);
    db.exec('CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);');
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run('unified_api_key', 'k1');
    db.close();

    assert.equal(await resolveFreeLlmApiKey({ env: {}, dbPath }), 'k1');

    const db2 = new DatabaseSync(dbPath);
    db2.prepare('UPDATE settings SET value = ? WHERE key = ?').run('k2', 'unified_api_key');
    db2.close();
    const bump = new Date(Date.now() + 2000);
    fs.utimesSync(dbPath, bump, bump);

    assert.equal(await resolveFreeLlmApiKey({ env: {}, dbPath }), 'k2');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    resetLlmRouterCache();
  }
});

test('callFreeLlmApi saltea los modelos caídos y no publica texto de un modelo chico', async () => {
  const { callFreeLlmApi, resetModelHealthForTests, freeLlmHealth } = await import('../llm-router.mjs');
  resetModelHealthForTests();
  const calls = [];
  const reply = (status, model, content = '{"ok":true}') => ({ ok: status === 200, status, json: async () => ({ model, choices: [{ message: { content } }] }) });
  const fetchImpl = async (url, opts) => {
    const m = JSON.parse(opts.body).model;
    calls.push(m);
    if (m === 'caido-429') return reply(429, m);
    if (m === 'caido-502') return reply(502, m);
    if (m === 'auto') return reply(200, 'allam-2-7b');
    return reply(200, 'qwen/qwen3.8-27b');
  };
  const opts = { systemPrompt: 's', userPrompt: 'u', json: true, apiKey: 'k', fetchImpl, profile: 'creative' };
  const r1 = await callFreeLlmApi({ ...opts, models: ['caido-429', 'caido-502', 'vivo'] });
  assert.equal(r1.requestedModel, 'vivo');
  assert.deepEqual(calls, ['caido-429', 'caido-502', 'vivo']);
  calls.length = 0;
  const r2 = await callFreeLlmApi({ ...opts, models: ['caido-429', 'caido-502', 'vivo'] });
  assert.equal(r2.requestedModel, 'vivo');
  assert.equal(calls[0], 'vivo', 'la segunda vez va directo al que anda');
  assert.ok(freeLlmHealth().some(h => h.model === 'caido-502' && h.enPausa));
  // 'auto' que cae en un modelo de 7B no sirve para escribir carruseles
  resetModelHealthForTests();
  assert.equal(await callFreeLlmApi({ ...opts, models: ['auto'] }), null);
  resetModelHealthForTests();
});

test('callFreeLlmApi: un 413 (pedido grande) no pone al modelo en pausa', async () => {
  const { callFreeLlmApi, resetModelHealthForTests, freeLlmHealth } = await import('../llm-router.mjs');
  resetModelHealthForTests();
  const fetchImpl = async (url, opts) => {
    const m = JSON.parse(opts.body).model;
    if (m === 'grande') return { ok: false, status: 413, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ model: 'qwen/qwen3.8-27b', choices: [{ message: { content: '{"a":1}' } }] }) };
  };
  const r = await callFreeLlmApi({ userPrompt: 'u', json: true, apiKey: 'k', fetchImpl, models: ['grande', 'otro'] });
  assert.equal(r.requestedModel, 'otro');
  assert.equal(freeLlmHealth().some(h => h.model === 'grande'), false);
  resetModelHealthForTests();
});
