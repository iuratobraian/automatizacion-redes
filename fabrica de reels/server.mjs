import { generateVoiceWithFallback } from '../free-tts.mjs';
import { createServer } from 'node:http';
import { createReadStream, readFileSync, existsSync, mkdirSync, writeFileSync, statSync, rmSync, readdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildHyperframesHtml, HYPERFRAMES_THEMES, resolveTheme } from './hyperframes-builder.mjs';
import { buildSceneReelHtml } from './hyperframes-scenes.mjs';
import { probeMedia } from './media-probe.mjs';
import { buildReelScriptPrompt, parseReelScripts, callChatGPTForIdeas, polishReelScripts, REEL_TOPICS } from '../reel-scripts.mjs';
import { clientFromStrategySnapshot } from '../karen-agency-vercel/api/_shared/client-strategy.mjs';
import { searchStock, pixabayKey, pexelsKey, isAllowedPixabayFile } from '../karen-agency-vercel/api/_shared/pixabay.mjs';
import { transcribeVideo } from '../video-transcribe.mjs';
import { searchViralVideos, extractVideoScript, analyzeAndRewrite } from '../viral-script-extractor.mjs';
import { downloadYoutubeAudio } from '../youtube-audio-downloader.mjs';
import { mergeFactoryLibraries, appendScriptsToLibrary, deleteListFromLibrary, extractExistingHooks, libraryStats } from '../karen-agency-vercel/api/_shared/factory-library-store.mjs';
import { ensureInstagramMp4 } from '../video-compat.mjs';
import { geminiTextModels, shouldTryNextModel, isRetiredModelError, isModelRetired, markModelRetired } from '../gemini-models.mjs';
import { callFreeLlmApi } from '../llm-router.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const HF_DIR = path.join(ROOT, 'hyperframes-projects');
const HF_PREVIEW_DIR = path.join(HF_DIR, 'preview');
const HF_RENDERS_DIR = path.join(HF_DIR, 'renders');

function cleanupStaleHyperframes(maxAgeMs = 24 * 3600_000) {
  const cutoff = Date.now() - maxAgeMs;
  for (const dir of [HF_PREVIEW_DIR, HF_RENDERS_DIR]) {
    if (!existsSync(dir)) continue;
    try {
      for (const entry of readdirSync(dir)) {
        const full = path.join(dir, entry);
        try {
          const st = statSync(full);
          if (st.mtimeMs < cutoff) rmSync(full, { recursive: true, force: true });
        } catch {}
      }
    } catch {}
  }
}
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

function localPixabayKey() {
  return pixabayKey()
    || envFileValue(path.join(path.resolve(ROOT, '..'), '.env.local'), 'PIXABAY_API_KEY')
    || envFileValue(path.join(path.resolve(ROOT, '..'), '.env'), 'PIXABAY_API_KEY');
}

function localPexelsKey() {
  return pexelsKey()
    || envFileValue(path.join(path.resolve(ROOT, '..'), '.env.local'), 'PEXELS_API_KEY')
    || envFileValue(path.join(path.resolve(ROOT, '..'), '.env'), 'PEXELS_API_KEY');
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

const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'SAMEORIGIN',
  'referrer-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin'
};
function send(res, status, value) {
  res.writeHead(status, { ...SECURITY_HEADERS, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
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

async function readJson(req, maxBytes = 2_000_000) {
  // Juntamos Buffers y decodificamos una sola vez: sumar chunks como texto rompe acentos/emoji partidos entre chunks.
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw Object.assign(new Error('La solicitud es demasiado grande.'), { status: 413 });
    chunks.push(chunk);
  }
  const body = Buffer.concat(chunks).toString('utf8');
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
  // Sin base de clientes acá: la Fábrica manda la estrategia del cliente (panel 🎯) para usar su dossier
  const strategyClient = clientFromStrategySnapshot(input.strategy);
  const verifiedFacts = strategyClient?.nicheDossier?.verifiedFacts || [];
  const prompt = buildReelScriptPrompt({
    count,
    topicLabel: topic,
    brief,
    client: strategyClient,
    preferredContentTypes: Array.isArray(input.preferredContentTypes) ? input.preferredContentTypes : [],
    ksMode,
    greeting: (topicId === 'saludo-hora' || topicId.startsWith('buen')) ? greetingSlot : '',
    existingHooks,
    platform: String(input.platform || 'instagram'),
    targetDuration: String(input.targetDuration || 'medio')
  });
  // Pool local FreeLLMAPI primero (rápido y con rotación de claves), con respaldo automático a Gemini/ChatGPT
  const tryPool = async () => {
    const pooled = await callFreeLlmApi({ userPrompt: prompt, profile: 'script', temperature: 0.85, maxTokens: 16384, json: false, timeoutMs: 60_000 });
    if (!pooled?.text) throw new Error('FreeLLMAPI no disponible.');
    const ideas = parseReelScripts(pooled.text, count, topic, { ksMode, verifiedFacts });
    if (!ideas.length) throw new Error('FreeLLMAPI no devolvió ideas completas.');
    return { model: pooled.model, provider: `FreeLLMAPI (${pooled.model})`, ideas };
  };
  // Lista centralizada de modelos Gemini con relevo automático (sin modelos viejos fijos)
  const poolModels = geminiTextModels();
  const GEMINI_MODELS = isModelRetired(MODEL) ? poolModels : [...new Set([MODEL, ...poolModels])];
  const tryGemini = async () => {
    if (!apiKey) throw new Error('No encontré GEMINI_API_KEY en el entorno local.');
    let lastErr = null;
    const deadline = Date.now() + 120_000;
    for (const model of GEMINI_MODELS) {
      const remaining = deadline - Date.now();
      if (remaining < 3_000) break;
      try {
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.85, maxOutputTokens: 16384, responseMimeType: 'application/json' }
          }),
          signal: AbortSignal.timeout(Math.min(90_000, remaining))
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          const msg = payload?.error?.message || `Gemini respondió ${response.status}.`;
          lastErr = new Error(msg);
          if (isRetiredModelError(response.status, msg)) markModelRetired(model);
          if (shouldTryNextModel(response.status, msg)) continue;
          throw lastErr;
        }
        const text = payload?.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('\n') || '';
        const ideas = parseReelScripts(text, count, topic, { ksMode, verifiedFacts });
        if (!ideas.length) { lastErr = new Error('Gemini no devolvió ideas completas.'); continue; }
        return { model, provider: `Gemini (${model})`, ideas };
      } catch (err) {
        lastErr = err;
        if (err?.name === 'AbortError' || err?.name === 'TimeoutError' || /JSON|timeout|aborted|fetch failed/i.test(String(err?.message || ''))) continue;
        throw err;
      }
    }
    throw lastErr || new Error('Gemini no respondió.');
  };
  const tryChatGPT = async () => {
    const out = await callChatGPTForIdeas({ prompt, openAiKey: process.env.OPENAI_API_KEY || '' });
    const ideas = parseReelScripts(out.text, count, topic, { ksMode, verifiedFacts });
    if (!ideas.length) throw new Error('ChatGPT no devolvió ideas completas.');
    return { model: out.model, provider: out.provider, ideas };
  };
  try {
    let out;
    if (providerPref === 'chatgpt') out = await tryChatGPT();
    else if (providerPref === 'gemini') out = await tryGemini();
    else {
      // Orden optimizado: FreeLLMAPI pool local → Gemini (con relevo) → respaldo ChatGPT/Pollinations
      let poolErr = null;
      try { out = await tryPool(); } catch (e0) { poolErr = e0; }
      let geminiErr = null;
      if (!out) {
        try { out = await tryGemini(); }
        catch (e1) {
          geminiErr = e1;
          try { await new Promise(r => setTimeout(r, 2500)); out = await tryGemini(); geminiErr = null; }
          catch (e2) { geminiErr = e2; }
        }
      }
      if (!out) {
        try { out = await tryChatGPT(); }
        catch (e3) { throw new Error(`Pool: ${poolErr?.message || 'sin respuesta'} · Gemini: ${geminiErr?.message || 'sin respuesta'} · Respaldo ChatGPT: ${e3.message}`); }
      }
    }
    // Segunda pasada: los guiones que el juez rechaza se reescriben con un modelo mejor (si mejora, se reemplaza)
    if (Array.isArray(out.ideas) && out.ideas.length) {
      const pol = await polishReelScripts(out.ideas, { client: strategyClient, topic, geminiKey: apiKey, openAiKey: process.env.OPENAI_API_KEY || '', verifiedFacts });
      out = { ...out, ideas: pol.scripts, polished: pol.polished };
    }
    let dbSaved = { saved: false };
    if (input.saveToDb !== false && Array.isArray(out.ideas) && out.ideas.length) {
      try {
        // El cliente siempre manda listId/listLabel (elegidos en el diálogo de carpetas). Si falta, se usa
        // el id del tema tal cual (tema base = su carpeta) y nunca un id derivado de una etiqueta nueva.
        const cleanSlug = String(topicId).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40);
        const listId = String(input.listId || (cleanSlug && cleanSlug !== 'all' ? cleanSlug : 'ia-variados'));
        const label = String(input.listLabel || String(topic).split('(')[0].trim().slice(0, 48) || 'Variados');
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

// Mata el proceso hijo si pasa el tiempo máximo o si el cliente corta (AbortSignal)
function guardChild(child, { timeoutMs, signal, onFail, label }) {
  // SIGTERM primero: el CLI de HyperFrames cierra su Chrome y su ffmpeg; si no termina en 5 s, SIGKILL
  const kill = () => {
    try { child.kill('SIGTERM'); } catch {}
    setTimeout(() => { if (child.exitCode === null && child.signalCode !== 'SIGKILL') { try { child.kill('SIGKILL'); } catch {} } }, 5000).unref();
  };
  const timer = setTimeout(() => { kill(); onFail(new Error(`${label} tardó más de ${Math.round(timeoutMs / 1000)} s y se canceló.`)); }, timeoutMs);
  const onAbort = () => { kill(); onFail(new Error('Cancelado: el cliente cerró la conexión.')); };
  if (signal) { if (signal.aborted) onAbort(); else signal.addEventListener('abort', onAbort, { once: true }); }
  child.on('close', () => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); });
}

const HF_RENDER_TIMEOUT_MS = Number(process.env.HF_RENDER_TIMEOUT_MS) || 10 * 60_000;
const FFMPEG_MUX_TIMEOUT_MS = 5 * 60_000;
const MAX_HEAVY_JOBS = Math.max(1, Math.min(2, Number(process.env.FABRICA_MAX_HEAVY_JOBS) || 1));

// Cola ordenada para tareas pesadas (render, normalización y mezcla): evita saturar CPU/RAM en paralelo.
const heavyQueue = (() => {
  let active = 0;
  const waiting = [];
  const next = () => {
    while (active < MAX_HEAVY_JOBS && waiting.length) {
      const job = waiting.shift();
      active++;
      Promise.resolve()
        .then(job.fn)
        .then(job.resolve, job.reject)
        .finally(() => { active--; next(); });
    }
  };
  return {
    run: (fn) => new Promise((resolve, reject) => { waiting.push({ fn, resolve, reject }); next(); }),
    stats: () => ({ active, queued: waiting.length, limit: MAX_HEAVY_JOBS })
  };
})();

function runHyperframesRender({ htmlPath, mp4Path, fps, quality, signal }) {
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
    guardChild(child, { timeoutMs: HF_RENDER_TIMEOUT_MS, signal, onFail: reject, label: 'El render de HyperFrames' });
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
  cleanupStaleHyperframes();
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
  // Carpeta de trabajo única: dos renders con el mismo nombre no se pisan el index.html
  const jobDir = path.join(HF_RENDERS_DIR, `${safeBase}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`);
  mkdirSync(jobDir, { recursive: true });
  cleanupStaleHyperframes();
  // Si el cliente corta antes de la respuesta, se mata el render
  const abort = new AbortController();
  res.on('close', () => { if (!res.writableEnded) abort.abort(); });

  const htmlPath = path.join(jobDir, 'index.html');
  const mp4Path = path.join(HF_RENDERS_DIR, uniqueName);
  let html;
  try {
    html = input.engine === 'scenes'
      ? buildSceneReelHtml({ ...input, width, height, isPreview: false })
      : buildHyperframesHtml({ ...input, width, height, isPreview: false });
  } catch (err) {
    try { rmSync(jobDir, { recursive: true, force: true }); } catch {}
    throw err;
  }
  try {
    writeFileSync(htmlPath, html, 'utf8');
    await heavyQueue.run(() => runHyperframesRender({
      htmlPath,
      mp4Path,
      fps,
      quality: width >= 1080 ? 'high' : 'standard',
      signal: abort.signal
    }));
    const size = statSync(mp4Path).size;
    const videoSeconds = Number(/data-duration="([\d.]+)"/.exec(html)?.[1]) || null;
    const probe = await safeProbe(mp4Path, { width, height, minSeconds: videoSeconds || 1 });
    return send(res, 200, {
      success: true,
      filename: `${safeBase}.mp4`,
      storedFilename: uniqueName,
      downloadUrl: `/api/hyperframes/download/${encodeURIComponent(uniqueName)}?name=${encodeURIComponent(`${safeBase}.mp4`)}`,
      size,
      durationMs: Date.now() - startedAt,
      // Duración real de la composición: el editor la usa para mezclar voz y música al mismo largo
      videoSeconds,
      probe,
      theme: resolveTheme(input.theme, input.style)
    });
  } catch (err) {
    try { rmSync(mp4Path, { force: true }); } catch {}
    if (res.writableEnded || res.destroyed) return;
    return send(res, 500, { error: `Error al renderizar con HyperFrames: ${err.message}` });
  } finally {
    // El mp4 final vive en HF_RENDERS_DIR (fuera de jobDir): solo se borran los archivos de trabajo
    try { rmSync(jobDir, { recursive: true, force: true }); } catch {}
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
  // Si el archivo se borra entre la comprobación y la lectura, se corta la respuesta en vez de tumbar el servidor
  createReadStream(target).on('error', () => res.destroy()).pipe(res);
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

function runFfmpegMux({ videoPath, audioPath, outPath, timeoutMs = FFMPEG_MUX_TIMEOUT_MS }) {
  return new Promise((resolve, reject) => {
    const ffmpegBin = getFfmpegPath() || 'ffmpeg';
    const args = ['-y', '-i', videoPath, '-i', audioPath, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-shortest', outPath];
    const child = spawn(ffmpegBin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    child.stderr.on('data', d => { err += d.toString(); });
    child.on('error', reject);
    guardChild(child, { timeoutMs, onFail: reject, label: 'ffmpeg' });
    child.on('close', code => {
      if (code === 0 && existsSync(outPath)) return resolve();
      reject(new Error((err || `ffmpeg salió con código ${code}`).trim().split('\n').slice(-6).join(' | ')));
    });
  });
}

/** Validación final del archivo (duración, tamaño, audio, negros, silencios). Nunca rompe la entrega. */
async function safeProbe(file, expect) {
  try { return await probeMedia(file, { ffmpeg: getFfmpegPath() || 'ffmpeg', expect }); }
  catch (err) { return { ok: null, error: `No se pudo analizar el video: ${err.message}` }; }
}

async function normalizeExportVideo(req, res) {
  const MAX_BYTES = 350 * 1024 * 1024;
  const rawName = String(req.headers['x-filename'] || 'reel.webm').replace(/[^a-zA-Z0-9._-]/g, '_');
  const rawExt = path.extname(rawName) || '.webm';
  const tmpId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  mkdirSync(HF_RENDERS_DIR, { recursive: true });
  const inPath = path.join(HF_RENDERS_DIR, `.norm-in-${tmpId}${rawExt}`);
  const outPath = path.join(HF_RENDERS_DIR, `.norm-out-${tmpId}.mp4`);
  try {
    const chunks = [];
    let total = 0;
    for await (const chunk of req) {
      total += chunk.length;
      if (total > MAX_BYTES) return send(res, 413, { error: 'Video demasiado grande para normalizar.' });
      chunks.push(chunk);
    }
    if (!total) return send(res, 400, { error: 'Video vacío.' });
    writeFileSync(inPath, Buffer.concat(chunks));
    const result = await heavyQueue.run(() => ensureInstagramMp4(inPath, { outPath, normalize: true, preset: 'fast', crf: 20 }));
    const finalPath = result.path && existsSync(result.path) ? result.path : inPath;
    const size = statSync(finalPath).size;
    res.writeHead(200, {
      'Content-Type': 'video/mp4',
      'Content-Length': String(size),
      'X-Normalized': result.converted ? '1' : '0',
      'X-Issues': encodeURIComponent((result.issues || []).join(', '))
    });
    const stream = createReadStream(finalPath);
    stream.on('error', () => { try { res.end(); } catch {} });
    stream.on('close', () => {
      try { rmSync(inPath, { force: true }); } catch {}
      try { rmSync(outPath, { force: true }); } catch {}
    });
    stream.pipe(res);
  } catch (err) {
    try { rmSync(inPath, { force: true }); } catch {}
    try { rmSync(outPath, { force: true }); } catch {}
    return send(res, 500, { error: `No se pudo normalizar el video: ${err.message}` });
  }
}

async function addAudioToRender(req, res) {
  let input;
  // La mezcla de voz + música viaja en base64 (~1 MB cada 15 s de WAV mono): límite propio de 40 MB
  try { input = await readJson(req, 40_000_000); }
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
  // Sufijo único: dos mezclas simultáneas del mismo render no se pisan
  const outName = safe.replace(/\.mp4$/i, '') + `-voz-${tmpId}.mp4`;
  const outPath = path.join(HF_RENDERS_DIR, outName);
  try {
    writeFileSync(audioPath, Buffer.from(cleanBase64, 'base64'));
    await heavyQueue.run(() => runFfmpegMux({ videoPath, audioPath, outPath }));
    const size = statSync(outPath).size;
    const probe = await safeProbe(outPath, { needsAudio: true });
    return send(res, 200, {
      success: true,
      probe,
      storedFilename: outName,
      filename: outName,
      downloadUrl: `/api/hyperframes/download/${encodeURIComponent(outName)}?name=${encodeURIComponent(outName)}`,
      size
    });
  } catch (err) {
    try { rmSync(outPath, { force: true }); } catch {}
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
  '.mp4': 'video/mp4',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg'
};
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
function hostnameOf(hostHeader) {
  const h = String(hostHeader || '').trim().toLowerCase();
  if (h.startsWith('[')) return h.slice(0, h.indexOf(']') + 1);
  return h.split(':')[0];
}
async function handleRequest(req, res) {
  const url = new URL(req.url, `http://${HOST}:${PORT}`);
  // Anti DNS-rebinding: la API solo responde si el Host es local
  if (url.pathname.startsWith('/api/') && !LOCAL_HOSTS.has(hostnameOf(req.headers.host))) {
    return send(res, 403, { success: false, error: 'Host no permitido.' });
  }
  // CSRF mínimo: un POST/PUT/DELETE desde una web ajena (Origin no local) se rechaza
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers.origin) {
    let originHost = '';
    try { originHost = new URL(req.headers.origin).hostname.toLowerCase(); } catch {}
    if (!LOCAL_HOSTS.has(originHost)) return send(res, 403, { success: false, error: 'Origen no permitido.' });
  }
  if (req.method === 'GET' && (url.pathname === '/api/status' || url.pathname === '/api/hyperframes/status')) {
    const voxPort = await findVoxstudioPort();
    return send(res, 200, {
      success: true,
      geminiReady: Boolean(getGeminiKey()),
      hyperframesReady: Boolean(getHyperframesBin()),
      ffmpegStaticReady: Boolean(getFfmpegPath()),
      voiceoverReady: Boolean(voxPort),
      heavyJobs: heavyQueue.stats(),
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
  // 🔥 Extractor de guiones virales: buscar virales, sacar el guion completo y reescribirlo
  if (req.method === 'POST' && url.pathname.startsWith('/api/agency/admin/fabrica/viral/')) {
    const ct = String(req.headers['content-type'] || '').toLowerCase();
    if (!ct.includes('application/json')) return send(res, 415, { success: false, error: 'Se esperaba application/json.' });
    let input;
    try { input = await readJson(req); } catch (err) { return send(res, err.status || 400, { success: false, error: err.message }); }
    const action = url.pathname.slice('/api/agency/admin/fabrica/viral/'.length);
    try {
      if (action === 'search') return send(res, 200, { success: true, ...(await searchViralVideos(input || {})) });
      if (action === 'extract') return send(res, 200, { success: true, ...(await extractVideoScript(input?.url, { apiKey: getGeminiKey(), preferLang: input?.preferLang || 'es' })) });
      if (action === 'rewrite') return send(res, 200, { success: true, ...(await analyzeAndRewrite({ ...(input || {}), apiKey: getGeminiKey() })) });
      return send(res, 404, { success: false, error: 'Acción desconocida.' });
    } catch (err) {
      return send(res, err.status === 400 ? 400 : 502, { success: false, error: err.message });
    }
  }
  // 🎵 Música/audio desde un enlace de YouTube (yt-dlp + ffmpeg)
  if (req.method === 'POST' && url.pathname === '/api/agency/admin/fabrica/youtube-audio') {
    const ct = String(req.headers['content-type'] || '').toLowerCase();
    if (!ct.includes('application/json')) return send(res, 415, { success: false, error: 'Se esperaba application/json.' });
    let input;
    try { input = await readJson(req); } catch (err) { return send(res, err.status || 400, { success: false, error: err.message }); }
    try {
      const out = await downloadYoutubeAudio(input?.url);
      res.writeHead(200, {
        'content-type': out.mimeType,
        'cache-control': 'no-store',
        'x-audio-title': encodeURIComponent(out.title),
        'x-audio-channel': encodeURIComponent(out.channel),
        'x-audio-duration': String(out.duration || 0),
        'access-control-expose-headers': 'X-Audio-Title, X-Audio-Channel, X-Audio-Duration'
      });
      return res.end(out.buffer);
    } catch (err) {
      return send(res, [400, 413].includes(err.status) ? err.status : 502, { success: false, error: err.message });
    }
  }
  // Estilo Charla del Director: transcribe el video (persona hablando) en trozos de 2-4 palabras
  if (req.method === 'POST' && url.pathname === '/api/agency/admin/fabrica/transcribe') {
    const parts = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 300 * 1024 * 1024) return send(res, 413, { success: false, error: 'Video demasiado grande (máx. 300 MB).' });
      parts.push(chunk);
    }
    try {
      const out = await transcribeVideo(Buffer.concat(parts), { apiKey: getGeminiKey(), duration: Number(url.searchParams.get('duration')) || Infinity });
      return send(res, 200, { success: true, ...out });
    } catch (err) {
      return send(res, 502, { success: false, error: err.message });
    }
  }
  // Pixabay + Pexels para el Director (el servidor escucha solo en 127.0.0.1; las claves salen de .env.local)
  if (req.method === 'GET' && url.pathname === '/api/agency/admin/pixabay/search') {
    const out = await searchStock({ q: url.searchParams.get('q'), kind: url.searchParams.get('kind'), page: url.searchParams.get('page'), orientation: url.searchParams.get('orientation'), lang: url.searchParams.get('lang'), provider: url.searchParams.get('provider') || 'all', key: localPixabayKey(), pexels: localPexelsKey() });
    return send(res, out.ok ? 200 : out.status, out.ok ? { success: true, total: out.total, items: out.items } : { success: false, error: out.error });
  }
  if (req.method === 'GET' && url.pathname === '/api/agency/admin/pixabay/file') {
    const fileUrl = url.searchParams.get('url') || '';
    if (!isAllowedPixabayFile(fileUrl)) return send(res, 403, { success: false, error: 'Solo archivos de pixabay.com o pexels.com' });
    const up = await fetch(fileUrl, { signal: AbortSignal.timeout(120_000) }).catch(() => null);
    if (!up?.ok) return send(res, 502, { success: false, error: `Pixabay respondió ${up?.status || 'sin conexión'}` });
    res.writeHead(200, { 'content-type': up.headers.get('content-type') || 'application/octet-stream', 'cache-control': 'no-store' });
    return res.end(Buffer.from(await up.arrayBuffer()));
  }
  if (req.method === 'POST' && (url.pathname === '/api/generate-ideas' || url.pathname === '/api/fabrica-reels/generate-ideas')) return generateIdeas(req, res);
  if (req.method === 'POST' && url.pathname === '/api/hyperframes/preview') return previewHyperframes(req, res);
  if (req.method === 'POST' && url.pathname === '/api/hyperframes/render') return renderHyperframes(req, res);
  if (req.method === 'POST' && url.pathname === '/api/hyperframes/add-audio') return addAudioToRender(req, res);
  if (req.method === 'POST' && url.pathname === '/api/video/normalize') return normalizeExportVideo(req, res);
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
  // Una carpeta (p. ej. /hyperframes-projects/) no es un archivo: antes el stream fallaba con EISDIR
  // y tumbaba el servidor entero.
  let isFile = false;
  try { isFile = existsSync(target) && statSync(target).isFile(); } catch { isFile = false; }
  if (!isFile) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { ...SECURITY_HEADERS, 'content-type': MIME[path.extname(target)] || 'application/octet-stream', 'cache-control': 'no-store' });
  if (req.method === 'HEAD') return res.end();
  const stream = createReadStream(target);
  stream.on('error', () => { if (!res.writableEnded) res.destroy(); });
  stream.pipe(res);
}
const server = createServer((req, res) => {
  handleRequest(req, res).catch(err => {
    console.error('[fabrica] error en', req.method, req.url, err);
    if (!res.headersSent) { try { send(res, 500, { success: false, error: err?.message || 'Error interno.' }); } catch { res.destroy(); } }
    else res.destroy();
  });
});
process.on('unhandledRejection', e => console.error('[fabrica] promesa sin manejar:', e));

cleanupStaleHyperframes();
server.listen(PORT, HOST, () => console.log(`Fábrica de Reels disponible en http://${HOST}:${PORT} (HyperFrames: ${getHyperframesBin() ? 'OK' : 'no instalado'})`));
