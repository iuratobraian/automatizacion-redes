import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateVideoUrl,
  detectPlatform,
  scoreEntries,
  parseVtt,
  segmentsToSentences,
  toLibraryItems,
  youtubeSearchSp,
  analyzeAndRewrite
} from '../viral-script-extractor.mjs';
import { geminiTextModels, resetRetiredModels, shouldTryNextModel } from '../gemini-models.mjs';

test('validateVideoUrl acepta URLs públicas y rechaza locales/privadas', () => {
  assert.equal(validateVideoUrl('Mirá esto https://www.youtube.com/shorts/abc123'), 'https://www.youtube.com/shorts/abc123');
  assert.equal(validateVideoUrl('https://www.instagram.com/reel/XYZ/'), 'https://www.instagram.com/reel/XYZ/');
  assert.throws(() => validateVideoUrl('http://localhost:5680/admin'));
  assert.throws(() => validateVideoUrl('http://foo.localhost:5680/admin'));
  assert.throws(() => validateVideoUrl('http://127.0.0.1:8765/'));
  assert.throws(() => validateVideoUrl('http://192.168.1.10/video'));
  assert.throws(() => validateVideoUrl('http://100.64.1.5/video'));
  assert.throws(() => validateVideoUrl('http://service.internal/x'));
  assert.throws(() => validateVideoUrl('file:///etc/passwd'));
  assert.throws(() => validateVideoUrl('sin enlace'));
});

test('detectPlatform reconoce plataformas principales', () => {
  assert.equal(detectPlatform('https://youtu.be/abc'), 'youtube');
  assert.equal(detectPlatform('https://www.youtube.com/shorts/abc'), 'youtube');
  assert.equal(detectPlatform('https://www.tiktok.com/@u/video/123'), 'tiktok');
  assert.equal(detectPlatform('https://www.instagram.com/reel/abc/'), 'instagram');
  assert.equal(detectPlatform('https://x.com/user/status/1'), 'x');
});

test('scoreEntries calcula viewsPerDay, engagement, outlier y viralScore', () => {
  const now = Date.parse('2026-12-22T00:00:00Z');
  const entries = [
    { id: 'a', webpage_url: 'https://www.youtube.com/shorts/a', title: 'Short viral', view_count: 1000000, like_count: 60000, comment_count: 2000, duration: 45, upload_date: '20261212' },
    { id: 'b', webpage_url: 'https://www.youtube.com/shorts/b', title: 'Normal', view_count: 10000, like_count: 200, comment_count: 10, duration: 120, upload_date: '20261212' },
    { id: 'c', webpage_url: 'https://www.youtube.com/watch?v=c', title: 'Largo', view_count: 10000, like_count: 100, comment_count: 5, duration: 600, upload_date: '20261212' }
  ];
  const scored = scoreEntries(entries, now);
  assert.equal(scored[0].isShort, true);
  assert.equal(scored[1].isShort, true);
  assert.equal(scored[2].isShort, false);
  assert.equal(scored[0].outlier, 100);
  assert.equal(scored[0].engagement, 6.2);
  assert.ok(scored[0].viewsPerDay >= 90000 && scored[0].viewsPerDay <= 110000);
  assert.ok(scored[0].viralScore > scored[1].viralScore);
});

test('parseVtt limpia subtítulos rodantes de YouTube', () => {
  const vtt = `WEBVTT

00:00:00.000 --> 00:00:02.000
<c>Hola</c> mundo

00:00:02.000 --> 00:00:04.000
Hola mundo
este es un ejemplo.

00:00:04.000 --> 00:00:06.000
este es un ejemplo.
Y acá termina.`;
  const segs = parseVtt(vtt);
  assert.deepEqual(segs.map(s => s.text), ['Hola mundo', 'este es un ejemplo.', 'Y acá termina.']);
  const sentences = segmentsToSentences(segs);
  assert.equal(sentences.length, 2);
  assert.equal(sentences[0].text, 'Hola mundo este es un ejemplo.');
});

test('scoreEntries descarta URLs no http(s) como javascript: o flags', () => {
  const scored = scoreEntries([
    { id: 'bad1', webpage_url: 'javascript:alert(1)', title: 'x' },
    { id: 'bad2', webpage_url: '--exec=touch /tmp/pwn', title: 'y' },
    { id: 'ok', webpage_url: 'https://www.youtube.com/shorts/ok', thumbnail: 'javascript:alert(1)', title: 'ok', view_count: 100 }
  ]);
  assert.equal(scored.length, 1);
  assert.equal(scored[0].id, 'ok');
  assert.equal(scored[0].thumbnail, '');
});

test('toLibraryItems genera ítems compatibles con la biblioteca y resiste objetos', () => {
  const items = toLibraryItems([
    { hook: 'Gancho propio', hook2: 'Segundo', problem: 'Prob', development: 'Dev', reveal: 'Rev real', cta: 'Comentá YO', voiceover: 'Texto completo', duration: 35 },
    { hook: { bad: true }, voiceover: 'no' }
  ], {
    video: { url: 'https://youtube.com/shorts/abc' },
    analysis: { formula: '[Gancho] -> [CTA]', topic: 'Trading' },
    niche: 'Finanzas'
  });
  assert.equal(items.length, 1);
  assert.equal(items[0].hook, 'Gancho propio');
  assert.equal(items[0].badge, '🔥 Viral');
  assert.equal(items[0].source, 'viral');
  assert.equal(items[0].topic, 'Finanzas');
  assert.equal(items[0].strategyVersion, 'ks-hook-puente-entrega-v2');
  assert.equal(items[0].delivery, 'Rev real');
  assert.equal(items[0].estimatedDuration, 35);
  assert.match(items[0].pinnedComment, /abc/);
});

test('toLibraryItems sobrevive normalizeScriptItem sin pisar reveal ni voiceover', async () => {
  const { normalizeScriptItem } = await import('../karen-agency-vercel/api/_shared/factory-library-store.mjs');
  const [item] = toLibraryItems([{
    hook: 'Dejá de trabajar 12 horas por día.',
    hook2: 'Te explico por qué.',
    problem: 'Estás ocupado pero no avanzás.',
    development: '1) Priorizá\n2) Delegá',
    reveal: 'La clave es medir resultados, no horas.',
    cta: 'Comentá SISTEMA',
    voiceover: 'Dejá de trabajar 12 horas por día. Te explico por qué...'
  }], { video: { url: 'https://youtube.com/shorts/xyz' }, analysis: { topic: 'Productividad' } });
  const norm = normalizeScriptItem(item, 'virales', '🔥 Guiones virales', 0, 'viral');
  assert.equal(norm.hook, 'Dejá de trabajar 12 horas por día.');
  assert.equal(norm.reveal, 'La clave es medir resultados, no horas.');
  assert.equal(norm.voiceover, 'Dejá de trabajar 12 horas por día. Te explico por qué...');
});

test('youtubeSearchSp arma parámetro sp correcto', () => {
  assert.equal(youtubeSearchSp({ period: 'mes', shortsOnly: true }), 'CAMSBAgEGAE%3D');
  assert.equal(youtubeSearchSp({ period: 'todo', shortsOnly: false }), 'CAM%3D');
});

test('analyzeAndRewrite salta un modelo Gemini retirado (404) y usa el siguiente', async () => {
  resetRetiredModels();
  const calls = [];
  const ok = { analysis: { hook: 'Pregunta' }, viralScripts: [{ hook: 'Gancho', body: ['a'], cta: 'Seguime' }] };
  const fetchImpl = async (url, opts) => {
    calls.push(url);
    assert.ok(!url.includes('key='), 'la clave va en el header, no en la URL');
    assert.equal(opts.headers['x-goog-api-key'], 'k');
    if (calls.length === 1) return { ok: false, status: 404, json: async () => ({ error: { message: 'This model models/x is no longer available to new users.' } }) };
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(ok) }] } }] }) };
  };
  const out = await analyzeAndRewrite({ video: { title: 'T' }, transcript: { text: 'hola' }, apiKey: 'k', fetchImpl, count: 1 });
  assert.equal(calls.length, 2);
  assert.equal(out.viralScripts.length, 1);
  const retiredModel = calls[0].match(/models\/([^:]+):/)[1];
  assert.ok(!geminiTextModels().includes(retiredModel), 'el modelo retirado no se vuelve a pedir');
  resetRetiredModels();
});

test('gemini-models: lista por entorno y reglas de relevo', () => {
  assert.deepEqual(geminiTextModels({ GEMINI_TEXT_MODELS: 'models/a, b' }), ['a', 'b']);
  assert.ok(!geminiTextModels({}).some(m => /2\.0-flash|2\.5-flash-lite/.test(m)));
  assert.equal(shouldTryNextModel(503), true);
  assert.equal(shouldTryNextModel(400, 'model is no longer available'), true);
  assert.equal(shouldTryNextModel(400, 'Invalid JSON payload'), false);
  assert.equal(shouldTryNextModel(403, 'API key not valid'), false);
});
