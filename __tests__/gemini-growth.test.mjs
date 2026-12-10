import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import {
  extractJson, normalizeVideoIdea, normalizeReview, qualityDecision, normalizeInsights,
  performanceScore, summarizePostsForLearning, analyzeClientVideo, buildGrowthInsights, buildVideoPrompt
} from '../gemini-growth.mjs';
import { shortcodeToPk, shortcodeFromUrl } from '../ig-post-metrics.mjs';

const fakeGemini = payload => async (url, opts) => {
  fakeGemini.last = { url, body: JSON.parse(opts.body) };
  return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: '```json\n' + JSON.stringify(payload) + '\n```' }] } }] }) };
};

test('extractJson tolera bloques de código y texto alrededor', () => {
  assert.deepEqual(extractJson('Acá va:\n```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(extractJson('[{"x":2}] listo'), [{ x: 2 }]);
  assert.throws(() => extractJson('sin json'));
});

test('normalizeVideoIdea limpia emojis, recorta tramo y descarta hashtags inválidos', () => {
  const idea = normalizeVideoIdea({ hook: '🔥 Así queda tu pelo', reveal: 'Guardalo ✨', bestStart: 2, bestEnd: 40, hashtags: '#pelo #rulos nada #a-b' }, { duration: 12 });
  assert.equal(idea.hook, 'Así queda tu pelo');
  assert.equal(idea.reveal, 'Guardalo');
  assert.equal(idea.trimStart, 2);
  assert.equal(idea.trimEnd, 12);
  assert.equal(idea.hashtags, '#pelo #rulos');
  const corto = normalizeVideoIdea({ hook: 'x', bestStart: 5, bestEnd: 9 }, { duration: 20 });
  assert.equal(corto.trimEnd, null, 'un tramo de menos de 5 s usa el video entero');
});

test('qualityDecision: rehacer, esperar o aprobar', () => {
  const gate = { minScore: 60, autoApprove: true, autoApproveScore: 80 };
  assert.equal(qualityDecision(normalizeReview({ score: 40 }), gate), 'redo');
  assert.equal(qualityDecision(normalizeReview({ score: 90, publishable: false }), gate), 'redo');
  assert.equal(qualityDecision(normalizeReview({ score: 70 }), gate), 'hold');
  assert.equal(qualityDecision(normalizeReview({ score: 85 }), gate), 'approve');
  assert.equal(qualityDecision(normalizeReview({ score: 95 }), { ...gate, autoApprove: false }), 'hold');
  assert.equal(qualityDecision(null, gate), 'hold');
});

test('el prompt prohíbe inventar cifras e incluye lo aprendido', () => {
  const p = buildVideoPrompt({ client: { businessName: 'Demo', niche: 'peluquería' }, insights: { rules: ['Ganchos con pregunta rinden más'] } });
  assert.match(p, /Prohibido inventar cifras/);
  assert.match(p, /Ganchos con pregunta rinden más/);
});

test('normalizeInsights solo acepta plantillas que existen en los datos y horarios válidos', () => {
  const posts = [{ template: 'tpl-a' }, { template: 'tpl-b' }];
  const ins = normalizeInsights({ summary: 'ok', rules: ['r1'], topTemplates: ['tpl-a', 'inventada'], bestHours: ['19:30', '25:00', 'tarde'], confidence: 'media' }, posts);
  assert.deepEqual(ins.topTemplates, ['tpl-a']);
  assert.deepEqual(ins.bestHours, ['19:30']);
  assert.equal(ins.confidence, 'media');
});

test('summarizePostsForLearning usa solo publicaciones con números y más de 36 h', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  const client = { posts: [
    { title: 'viejo', type: 'reel', publishedAt: '2026-12-05T15:00:00Z', metrics: { views: 1000, likes: 50, comments: 5 }, templateId: 'tpl-a' },
    { title: 'reciente', type: 'reel', publishedAt: '2026-12-10T05:00:00Z', metrics: { views: 10 } },
    { title: 'sin métricas', type: 'reel', publishedAt: '2026-12-01T15:00:00Z' }
  ] };
  const rows = summarizePostsForLearning(client, { now });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].template, 'tpl-a');
  assert.ok(rows[0].perf > 0);
  assert.ok(performanceScore({ views: 1000, likes: 100 }) > performanceScore({ views: 1000, likes: 10 }));
});

test('buildGrowthInsights no consulta a Gemini con menos de 3 publicaciones medidas', async () => {
  let called = false;
  const r = await buildGrowthInsights({ apiKey: 'k', client: { posts: [] }, fetchImpl: async () => { called = true; } });
  assert.equal(r, null);
  assert.equal(called, false);
});

test('analyzeClientVideo manda el video liviano a Gemini y normaliza la respuesta', { skip: !hasFfmpeg() }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gemtest-'));
  const video = path.join(dir, 'clip.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=720x1280:d=6:r=24', '-f', 'lavfi', '-i', 'sine=f=440:d=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', video]);
  const fetchImpl = fakeGemini({ description: 'Barras de color', usable: true, bestStart: 0, bestEnd: 6, pillar: 'educar', hook: 'Mirá este cambio', reveal: '¿Te pasó?', caption: 'Texto', hashtags: '#demo' });
  const idea = await analyzeClientVideo({ apiKey: 'clave-prueba', filePath: video, client: { businessName: 'Demo' }, duration: 6, fetchImpl });
  assert.equal(idea.hook, 'Mirá este cambio');
  assert.equal(idea.trimEnd, 6);
  const part = fakeGemini.last.body.contents[0].parts[0];
  assert.equal(part.inline_data.mime_type, 'video/mp4');
  assert.ok(Buffer.from(part.inline_data.data, 'base64').length < 2_000_000, 'el video liviano pesa poco');
  assert.match(fakeGemini.last.url, /gemini-2\.5-flash:generateContent/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('códigos de Instagram: enlace → código → id numérico', () => {
  assert.equal(shortcodeFromUrl('https://www.instagram.com/reel/DAbc123_-x/?igsh=1'), 'DAbc123_-x');
  assert.equal(shortcodeFromUrl('https://www.instagram.com/cuenta/p/CXyZ/'), 'CXyZ');
  assert.equal(shortcodeFromUrl('https://example.com/x'), '');
  assert.equal(shortcodeToPk('B'), '1');
  assert.equal(shortcodeToPk('BA'), '64');
  assert.equal(shortcodeToPk('no válido!'), '');
});

function hasFfmpeg() {
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; }
}
