import { generateVoiceWithFallback } from '../free-tts.mjs';
import { createServer } from 'node:http';
import { createReadStream, readFileSync, existsSync, mkdirSync, writeFileSync, statSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildHyperframesHtml, HYPERFRAMES_THEMES, resolveTheme } from './hyperframes-builder.mjs';
import { buildSceneReelHtml } from './hyperframes-scenes.mjs';
import { buildReelScriptPrompt, parseReelScripts, callChatGPTForIdeas, REEL_TOPICS } from '../reel-scripts.mjs';
import { mergeFactoryLibraries, appendScriptsToLibrary, deleteListFromLibrary, extractExistingHooks, libraryStats } from '../karen-agency-vercel/api/shared/factory-library-store.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const HF_DIR = path.join(ROOT, 'hyperframes-projects');
const HF_PREVIEW_DIR = path.join(HF_DIR, 'preview');
const HF_RENDERS_DIR = path.join(HF_DIR, 'renders');
const HOST = '127.0.0.1';
const PORT = Number(process.env.REELS_PORT || 4173);
const MODEL = 'gemini-2.5-flash';
const THEMES = {
  marketing: 'Marketing digital y ventas',
  trading: 'Trading y gestión de riesgo',
  dinero: 'Dinero personal y finanzas diarias',
  ia: 'IA y automatización de negocios',
  emprendimiento: 'Emprendimiento y clientes',
  productividad: 'Productividad y hábitos de alto impacto',
  creadores: 'Creación de contenido y crecimiento en redes',
  finanzas: 'Educación financiera práctica',
  psicologia: 'Psicología, mentalidad y hábitos',
  tendencias: 'Tendencias virales 2026',
  estetica: 'Estética, belleza y cuidado personal',
  gastronomia: 'Gastronomía, restaurantes y locales',
  fitness: 'Salud, entrenamiento y fitness',
  inmobiliaria: 'Inmobiliaria y bienes raíces',
  'saludo-hora': 'Saludo interactivo según la hora del día',
  'buenos-dias': 'Buenos días motivador e interactivo',
  'buenas-tardes': 'Buenas tardes cercano e interactivo',
  'buenas-noches': 'Buenas noches reflexivo e interactivo'
};

function envFileValue(file, key) {
  if (!existsSync(file)) return '';
  try {
    const line = readFileSync(file, 'utf8').split(/\r?\n/).find(row => row.trim().startsWith(`${key}=`));
    if (!line) return '';
    return line.slice(line.indexOf('=') + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
  } catch { return ''; }
}

function getGeminiKey() {
  for (const key of ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_AI_API_KEY']) {
    if (process.env[key]) return process.env[key].trim();
  }
  const projectRoot = path.resolve(ROOT, '../..');
  const candidates = [
    '/home/biurato/Documentos/tradeshare/trade-share/aurora-os/.env.aurora',
    '/home/biurato/Documentos/tradeshare/trade-share/.env.local',
    '/home/biurato/Documentos/tradeshare/trade-share/.env',
    path.join(projectRoot, 'aurora-os', '.env.aurora'),
    path.join(projectRoot, '.env.local'),
    path.join(projectRoot, '.env'),
    path.join(path.resolve(ROOT, '..'), '.env.local'),
    path.join(path.resolve(ROOT, '..'), '.env'),
    path.join(path.resolve(projectRoot, '..'), 'aurora-os', '.env.aurora')
  ];
  for (const file of candidates) {
    for (const key of ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_AI_API_KEY']) {
      const value = envFileValue(file, key);
      if (value) return value;
    }
  }
  return '';
}

function getCurrentTimeSlotLabel(hour = new Date().getHours()) {
  if (hour >= 5 && hour < 13) return 'Buenos días (mañana)';
  if (hour >= 13 && hour < 20) return 'Buenas tardes (tarde)';
  return 'Buenas noches (noche)';
}

function send(res, status, value) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(value));
}

const AGENCY_DB_CANDIDATES = [
  path.resolve(ROOT, '../.agent/agency-db.json'),
  path.resolve(ROOT, '../../.agent/agency-db.json')
];
const STANDALONE_LIB_PATH = path.join(ROOT, 'factory-library-db.json');

function resolveAgencyDbPath() {
  for (const p of AGENCY_DB_CANDIDATES) {
    if (existsSync(p)) return p;
  }
  return '';
}

function readLocalFactoryLibrary() {
  const dbPath = resolveAgencyDbPath();
  if (dbPath) {
    try {
      const db = JSON.parse(readFileSync(dbPath, 'utf8'));
      return db?.factoryLibrary || null;
    } catch {}
  }
  if (existsSync(STANDALONE_LIB_PATH)) {
    try { return JSON.parse(readFileSync(STANDALONE_LIB_PATH, 'utf8')); } catch {}
  }
  return null;
}

function saveLocalFactoryLibrary(nextLib) {
  const dbPath = resolveAgencyDbPath();
  if (dbPath) {
    let db = {};
    try { db = JSON.parse(readFileSync(dbPath, 'utf8')) || {}; } catch {}
    db.factoryLibrary = nextLib;
    writeFileSync(dbPath, JSON.stringify(db, null, 2), 'utf8');
    return;
  }
  writeFileSync(STANDALONE_LIB_PATH, JSON.stringify(nextLib, null, 2), 'utf8');
}

async function readJson(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 2_000_000) throw Object.assign(new Error('La solicitud es demasiado grande.'), { status: 413 });
  }
  try { return JSON.parse(body || '{}'); }
  catch { throw Object.assign(new Error('El cuerpo debe ser JSON válido.'), { status: 400 }); }
}

const GENERIC_FILLER_RE = [
  /lluvia de reaccion/i,
  /esto (te )?va a cambiar(te)? la vida/i,
  /no vas a creer (esto|lo que)/i,
  /se volvi[oó] viral/i,
  /el (secreto|truco) que (todos|nadie)/i,
  /revoluciona(r|ndo)? tu/i,
  /esto lo cambia todo/i,
  /explot[oó] en (las )?redes/i
];

function parseModelJson(text) {
  const clean = String(text || '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  try { return JSON.parse(clean); }
  catch {
    const start = clean.indexOf('['), end = clean.lastIndexOf(']');
    if (start >= 0 && end > start) return JSON.parse(clean.slice(start, end + 1));
    throw new Error('Gemini no devolvió una lista JSON válida. Intenta generar un lote menor.');
  }
}

async function generateIdeas(req, res) {
  const apiKey = getGeminiKey();
  let input;
  try { input = await readJson(req); }
  catch (err) { return send(res, err.status || 400, { error: err.message }); }

  const topicId = String(input.topic || 'marketing');
  const providerPref = ['gemini', 'chatgpt'].includes(String(input.provider || '').toLowerCase()) ? String(input.provider).toLowerCase() : 'auto';
  const ksMode = Boolean(input.ksMode) || topicId === 'ks-disenos';
  const greetingSlot = getCurrentTimeSlotLabel();
  const customTopic = String(input.customTopic || '').trim().slice(0, 120);
  const topic = customTopic
    || (topicId === 'all'
      ? 'Marketing, trading, dinero, IA, negocios, productividad, creadores, finanzas, hábitos y rubros comerciales'
      : topicId === 'saludo-hora'
        ? `Guiones de ${greetingSlot} cercanos, energéticos e interactivos para iniciar conversación con la audiencia`
        : (REEL_TOPICS[topicId] || THEMES[topicId] || topicId));
  const count = Math.max(1, Math.min(25, Math.trunc(Number(input.count) || 12)));
  const brief = String(input.brief || '').trim().slice(0, 260);
  const existingHooks = extractExistingHooks(readLocalFactoryLibrary(), topicId, 25);
  const prompt = buildReelScriptPrompt({
    count,
    topicLabel: topic,
    brief,
    ksMode,
    greeting: (topicId === 'saludo-hora' || topicId.startsWith('buen')) ? greetingSlot : '',
    existingHooks,
    platform: String(input.platform || 'instagram'),
    targetDuration: String(input.targetDuration || 'medio')
  });
  const tryGemini = async () => {
    if (!apiKey) throw new Error('No encontré GEMINI_API_KEY en el entorno local.');
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.85, maxOutputTokens: 16384, responseMimeType: 'application/json' }
      }),
      signal: AbortSignal.timeout(60_000)
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload?.error?.message || `Gemini respondió ${response.status}.`);
    const text = payload?.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('\n') || '';
    const ideas = parseReelScripts(text, count, topic, { ksMode });
    if (!ideas.length) throw new Error('Gemini no devolvió ideas completas.');
    return { model: MODEL, provider: 'Gemini 2.5 Flash', ideas };
  };
  const tryChatGPT = async () => {
    const out = await callChatGPTForIdeas({ prompt, openAiKey: process.env.OPENAI_API_KEY || '' });
    const ideas = parseReelScripts(out.text, count, topic, { ksMode });
    if (!ideas.length) throw new Error('ChatGPT no devolvió ideas completas.');
    return { model: out.model, provider: out.provider, ideas };
  };
  try {
    let out;
    if (providerPref === 'chatgpt') out = await tryChatGPT();
    else if (providerPref === 'gemini') out = await tryGemini();
    else {
      try { out = await tryGemini(); }
      catch { out = await tryChatGPT(); }
    }
    let dbSaved = { saved: false };
    if (input.saveToDb !== false && Array.isArray(out.ideas) && out.ideas.length) {
      try {
        const cleanSlug = String(topicId).replace(/[^a-z0-9-]/gi, '').slice(0, 26) || 'variados';
        const listId = String(input.listId || `ia-${ksMode ? 'ks-' : ''}${cleanSlug}`);
        const label = String(input.listLabel || `🤖 IA${ksMode ? ' KS+' : ''} · ${String(topic).split('(')[0].trim().slice(0, 48)}`);
        const saved = appendScriptsToLibrary(readLocalFactoryLibrary(), { listId, label, source: 'ai', items: out.ideas });
        saveLocalFactoryLibrary(saved.library);
        dbSaved = { saved: true, listId: saved.listId, label: saved.label, addedCount: saved.addedCount, totalCustomScripts: saved.customScriptsCount };
      } catch (e) {
        dbSaved = { saved: false, error: e.message };
      }
    }
    return send(res, 200, { success: true, ...out, dbSaved });
  } catch (err) {
    return send(res, 502, { error: err.name === 'TimeoutError' ? 'La IA tardó demasiado en responder.' : err.message || 'Falló la generación con IA.' });
  }
}

function getHyperframesBin() {
  const localBin = path.join(ROOT, 'node_modules', '.bin', 'hyperframes');
  return existsSync(localBin) ? localBin : '';
}

function getFfmpegPath() {
  if (process.env.HYPERFRAMES_FFMPEG_PATH && existsSync(process.env.HYPERFRAMES_FFMPEG_PATH)) {
    return process.env.HYPERFRAMES_FFMPEG_PATH;
  }
  const staticBin = path.join(ROOT, 'node_modules', 'ffmpeg-static', 'ffmpeg');
  return existsSync(staticBin) ? staticBin : '';
}

function parseQualitySpec(spec) {
  const m = String(spec || '1080x1920@30').match(/^(\d+)x(\d+)@(\d+)$/);
  return {
    width: m ? Number(m[1]) : 1080,
    height: m ? Number(m[2]) : 1920,
    fps: m ? Number(m[3]) : 30
  };
}

function runHyperframesRender({ htmlPath, mp4Path, fps, quality }) {
  return new Promise((resolve, reject) => {
    const bin = getHyperframesBin();
    if (!bin) return reject(new Error('HyperFrames no está instalado. Ejecuta `npm install` en la carpeta del proyecto.'));
    const env = { ...process.env, HYPERFRAMES_TELEMETRY: '0' };
    const ffmpegBin = getFfmpegPath();
    if (ffmpegBin) env.HYPERFRAMES_FFMPEG_PATH = ffmpegBin;

    const args = ['render', '-c', htmlPath, '-o', mp4Path, '--fps', String(fps || 30), '--quality', quality || 'high'];
    const child = spawn(bin, args, { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', d => { out += d.toString(); });
    child.stderr.on('data', d => { err += d.toString(); });
    child.on('error', e => reject(e));
    child.on('close', code => {
      if (code === 0 && existsSync(mp4Path)) {
        resolve({ stdout: out, stderr: err });
      } else {
        const msg = (err || out || `HyperFrames salió con código ${code}`).trim().split('\n').slice(-6).join(' | ');
        reject(new Error(msg));
      }
    });
  });
}

async function previewHyperframes(req, res) {
  let input;
  try { input = await readJson(req); }
  catch (err) { return send(res, err.status || 400, { error: err.message }); }

  const { width, height } = parseQualitySpec(input.quality || '1080x1920@30');
  const html = input.engine === 'scenes'
    ? buildSceneReelHtml({ ...input, width, height, isPreview: true })
    : buildHyperframesHtml({ ...input, width, height, isPreview: true });
  mkdirSync(HF_PREVIEW_DIR, { recursive: true });
  const filePath = path.join(HF_PREVIEW_DIR, 'index.html');
  writeFileSync(filePath, html, 'utf8');
  return send(res, 200, {
    success: true,
    theme: resolveTheme(input.theme, input.style),
    previewUrl: `/hyperframes-projects/preview/index.html?t=${Date.now()}`
  });
}

async function renderHyperframes(req, res) {
  const bin = getHyperframesBin();
  if (!bin) return send(res, 503, { error: 'HyperFrames no está instalado en este servidor. Ejecuta `npm install`.' });

  let input;
  try { input = await readJson(req); }
  catch (err) { return send(res, err.status || 400, { error: err.message }); }

  const startedAt = Date.now();
  const { width, height, fps } = parseQualitySpec(input.quality || '1080x1920@30');
  const safeBase = String(input.filename || `reel-${String((Number(input.reelIndex) || 0) + 1).padStart(3, '0')}`)
    .replace(/\.mp4$/i, '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 64) || 'reel-001';
  const uniqueName = `${safeBase}-${Date.now().toString(36)}.mp4`;
  const jobDir = path.join(HF_RENDERS_DIR, safeBase);
  mkdirSync(jobDir, { recursive: true });

  const htmlPath = path.join(jobDir, 'index.html');
  const mp4Path = path.join(HF_RENDERS_DIR, uniqueName);
  const html = input.engine === 'scenes'
    ? buildSceneReelHtml({ ...input, width, height, isPreview: false })
    : buildHyperframesHtml({ ...input, width, height, isPreview: false });
  writeFileSync(htmlPath, html, 'utf8');

  try {
    await runHyperframesRender({
      htmlPath,
      mp4Path,
      fps,
      quality: width >= 1080 ? 'high' : 'standard'
    });
    const size = statSync(mp4Path).size;
    return send(res, 200, {
      success: true,
      filename: `${safeBase}.mp4`,
      storedFilename: uniqueName,
      downloadUrl: `/api/hyperframes/download/${encodeURIComponent(uniqueName)}?name=${encodeURIComponent(`${safeBase}.mp4`)}`,
      size,
      durationMs: Date.now() - startedAt,
      theme: resolveTheme(input.theme, input.style)
    });
  } catch (err) {
    return send(res, 500, { error: `Error al renderizar con HyperFrames: ${err.message}` });
  }
}

function downloadHyperframes(req, res, storedName, downloadAs) {
  const safe = path.basename(storedName || '');
  if (!safe || !safe.endsWith('.mp4')) {
    res.writeHead(400);
    return res.end('Invalid filename');
  }
  const target = path.resolve(HF_RENDERS_DIR, safe);
  if (!target.startsWith(HF_RENDERS_DIR + path.sep) || !existsSync(target)) {
    res.writeHead(404);
    return res.end('Render not found');
  }
  const outName = path.basename(downloadAs || safe).replace(/[^a-zA-Z0-9._-]/g, '_');
  const stat = statSync(target);
  res.writeHead(200, {
    'content-type': 'video/mp4',
    'content-length': String(stat.size),
    'content-disposition': `attachment; filename="${outName}"`,
    'cache-control': 'no-store'
  });
  createReadStream(target).pipe(res);
}

/* ───────────── VoxStudio (voz en off) ───────────── */
let cachedVoxstudioPort = null;
async function findVoxstudioPort() {
  if (cachedVoxstudioPort) return cachedVoxstudioPort;
  const candidates = [Number(process.env.VOXSTUDIO_PORT) || 0, 3000, 3001, 3002, 3003, 3004, 3005, 3006].filter(Boolean);
  for (const port of candidates) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1500) });
      if (r.ok) { cachedVoxstudioPort = port; return port; }
    } catch { /* probar el siguiente puerto */ }
  }
  return null;
}

async function voiceoverStatus(req, res) {
  const port = await findVoxstudioPort();
  if (!port) return send(res, 200, { success: true, online: true, port: null, provider: 'free', fallbackOnly: true, message: 'VoxStudio no está abierto: se usan voces gratis de Microsoft.' });
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(2000) });
    const data = await r.json().catch(() => ({}));
    return send(res, 200, { success: true, online: true, port, hasApiKey: Boolean(data.hasApiKey), model: data.model || 'gemini-3.8-flash-tts' });
  } catch (err) {
    cachedVoxstudioPort = null;
    return send(res, 200, { success: true, online: false, message: err.message });
  }
}

async function voiceoverGenerate(req, res) {
  let input;
  try { input = await readJson(req); }
  catch (err) { return send(res, err.status || 400, { error: err.message }); }
  // Gemini primero; si no hay cuota, está saturado o VoxStudio está cerrado → voz gratis de Microsoft
  const port = await findVoxstudioPort();
  const out = await generateVoiceWithFallback(input, port, { forceFree: input.provider === 'free' });
  if (out.status >= 500 && port) cachedVoxstudioPort = null;
  return send(res, out.status, out.data);
}

function runFfmpegMux({ videoPath, audioPath, outPath }) {
  return new Promise((resolve, reject) => {
    const ffmpegBin = getFfmpegPath() || 'ffmpeg';
    const args = ['-y', '-i', videoPath, '-i', audioPath, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-shortest', outPath];
    const child = spawn(ffmpegBin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    child.stderr.on('data', d => { err += d.toString(); });
    child.on('error', reject);
    child.on('close', code => {
      if (code === 0 && existsSync(outPath)) return resolve();
      reject(new Error((err || `ffmpeg salió con código ${code}`).trim().split('\n').slice(-6).join(' | ')));
    });
  });
}

async function addAudioToRender(req, res) {
  let input;
  try { input = await readJson(req); }
  catch (err) { return send(res, err.status || 400, { error: err.message }); }
  const safe = path.basename(String(input.storedFilename || ''));
  if (!safe || !safe.endsWith('.mp4')) return send(res, 400, { error: 'Falta storedFilename del render ya generado.' });
  const videoPath = path.resolve(HF_RENDERS_DIR, safe);
  if (!videoPath.startsWith(HF_RENDERS_DIR + path.sep) || !existsSync(videoPath)) return send(res, 404, { error: 'No encuentro ese render. Volvé a renderizar el MP4 primero.' });
  const audioDataUrl = String(input.audioUrl || input.audioBase64 || '');
  const cleanBase64 = audioDataUrl.replace(/^data:[^;]+;base64,/, '');
  if (!cleanBase64) return send(res, 400, { error: 'Falta el audio (audioUrl en base64) de la voz en off.' });

  const tmpId = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const audioPath = path.join(HF_RENDERS_DIR, `.vo-${tmpId}.wav`);
  const outName = safe.replace(/\.mp4$/i, '') + '-voz.mp4';
  const outPath = path.join(HF_RENDERS_DIR, outName);
  try {
    writeFileSync(audioPath, Buffer.from(cleanBase64, 'base64'));
    await runFfmpegMux({ videoPath, audioPath, outPath });
    const size = statSync(outPath).size;
    return send(res, 200, {
      success: true,
      storedFilename: outName,
      filename: outName,
      downloadUrl: `/api/hyperframes/download/${encodeURIComponent(outName)}?name=${encodeURIComponent(outName)}`,
      size
    });
  } catch (err) {
    return send(res, 500, { error: `No se pudo mezclar la voz en off con ffmpeg: ${err.message}` });
  } finally {
    try { if (existsSync(audioPath)) rmSync(audioPath); } catch {}
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4'
};
const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${HOST}:${PORT}`);
  if (req.method === 'GET' && (url.pathname === '/api/status' || url.pathname === '/api/hyperframes/status')) {
    const voxPort = await findVoxstudioPort();
    return send(res, 200, {
      success: true,
      geminiReady: Boolean(getGeminiKey()),
      hyperframesReady: Boolean(getHyperframesBin()),
      ffmpegStaticReady: Boolean(getFfmpegPath()),
      voiceoverReady: Boolean(voxPort),
      hyperframesThemes: HYPERFRAMES_THEMES,
      model: MODEL
    });
  }
  if (req.method === 'GET' && url.pathname === '/api/agency/admin/factory-library') {
    const lib = readLocalFactoryLibrary();
    return send(res, 200, { success: true, library: lib, stats: libraryStats(lib) });
  }
  if (req.method === 'PUT' && url.pathname === '/api/agency/admin/factory-library') {
    let input;
    try { input = await readJson(req); } catch (err) { return send(res, err.status || 400, { error: err.message }); }
    const lib = input?.library;
    if (!lib || typeof lib !== 'object') return send(res, 400, { success: false, error: 'Biblioteca inválida' });
    const merged = mergeFactoryLibraries(readLocalFactoryLibrary(), lib);
    saveLocalFactoryLibrary(merged);
    return send(res, 200, { success: true, updatedAt: merged.updatedAt, stats: libraryStats(merged), library: merged });
  }
  if (req.method === 'POST' && url.pathname === '/api/agency/admin/factory-library/scripts') {
    let input;
    try { input = await readJson(req); } catch (err) { return send(res, err.status || 400, { error: err.message }); }
    const { listId, label, source, items } = input || {};
    if (!Array.isArray(items) || !items.length) {
      return send(res, 400, { success: false, error: 'Faltan guiones válidos para guardar en la base de datos.' });
    }
    const out = appendScriptsToLibrary(readLocalFactoryLibrary(), { listId, label, source: source || 'csv', items });
    saveLocalFactoryLibrary(out.library);
    return send(res, 200, {
      success: true,
      listId: out.listId,
      label: out.label,
      addedCount: out.addedCount,
      updatedCount: out.updatedCount,
      duplicateCount: out.duplicateCount,
      totalCustomScripts: out.customScriptsCount,
      totalLists: out.customListsCount,
      updatedAt: out.updatedAt,
      library: out.library
    });
  }
  if (req.method === 'DELETE' && url.pathname.startsWith('/api/agency/admin/factory-library/lists/')) {
    const listId = decodeURIComponent(url.pathname.slice('/api/agency/admin/factory-library/lists/'.length));
    const out = deleteListFromLibrary(readLocalFactoryLibrary(), listId);
    saveLocalFactoryLibrary(out.library);
    return send(res, 200, { success: true, removed: out.removed, totalCustomScripts: out.customScriptsCount, totalLists: out.customListsCount, updatedAt: out.updatedAt });
  }
  if (req.method === 'POST' && (url.pathname === '/api/generate-ideas' || url.pathname === '/api/fabrica-reels/generate-ideas')) return generateIdeas(req, res);
  if (req.method === 'POST' && url.pathname === '/api/hyperframes/preview') return previewHyperframes(req, res);
  if (req.method === 'POST' && url.pathname === '/api/hyperframes/render') return renderHyperframes(req, res);
  if (req.method === 'POST' && url.pathname === '/api/hyperframes/add-audio') return addAudioToRender(req, res);
  if (req.method === 'GET' && url.pathname === '/api/voiceover/status') return voiceoverStatus(req, res);
  if (req.method === 'POST' && url.pathname === '/api/voiceover/generate') return voiceoverGenerate(req, res);
  if (req.method === 'GET' && url.pathname.startsWith('/api/hyperframes/download/')) {
    const file = decodeURIComponent(url.pathname.slice('/api/hyperframes/download/'.length));
    return downloadHyperframes(req, res, file, url.searchParams.get('name'));
  }
  if (url.pathname.startsWith('/api/')) return send(res, 404, { error: 'Ruta API local no encontrada.' });
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end('Method not allowed'); }
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); }
  catch { res.writeHead(400); return res.end('Bad path'); }
  const target = path.resolve(ROOT, `.${pathname === '/' ? '/index.html' : pathname}`);
  if (target !== ROOT && !target.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end('Forbidden'); }
  if (!existsSync(target)) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(target)] || 'application/octet-stream', 'cache-control': 'no-store' });
  if (req.method === 'HEAD') return res.end();
  createReadStream(target).pipe(res);
});

server.listen(PORT, HOST, () => console.log(`Fábrica de Reels disponible en http://${HOST}:${PORT} (HyperFrames: ${getHyperframesBin() ? 'OK' : 'no instalado'})`));
