import { createServer } from 'node:http';
import { createReadStream, readFileSync, existsSync, mkdirSync, writeFileSync, statSync } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildHyperframesHtml, HYPERFRAMES_THEMES, resolveTheme } from './hyperframes-builder.mjs';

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

async function readJson(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 120_000) throw Object.assign(new Error('La solicitud es demasiado grande.'), { status: 413 });
  }
  try { return JSON.parse(body || '{}'); }
  catch { throw Object.assign(new Error('El cuerpo debe ser JSON válido.'), { status: 400 }); }
}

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
  if (!apiKey) return send(res, 503, { error: 'No encontré GEMINI_API_KEY en el entorno local ni en /home/biurato/Documentos/tradeshare/trade-share/.' });
  let input;
  try { input = await readJson(req); }
  catch (err) { return send(res, err.status || 400, { error: err.message }); }

  const topicId = String(input.topic || 'marketing');
  const greetingSlot = getCurrentTimeSlotLabel();
  const customTopic = String(input.customTopic || '').trim().slice(0, 120);
  const topic = customTopic
    || (topicId === 'all'
      ? 'Marketing, trading, dinero, IA, negocios, productividad, creadores, finanzas, hábitos y rubros comerciales'
      : topicId === 'saludo-hora'
        ? `Guiones de ${greetingSlot} cercanos, energéticos e interactivos para iniciar conversación con la audiencia`
        : (THEMES[topicId] || topicId));
  const count = Math.max(1, Math.min(25, Math.trunc(Number(input.count) || 12)));
  const brief = String(input.brief || '').trim().slice(0, 260);
  const prompt = `Actúa como estratega viral y copywriter de Reels/TikTok en español latino, con tono humano, directo y orientado a generar COMENTARIOS, REACCIONES y MENSAJES DIRECTOS (leads).
Crea exactamente ${count} guiones originales de reels sobre: ${topic}.${brief ? ` Enfoque o cliente: ${brief}.` : ''}${topicId === 'saludo-hora' || topicId.startsWith('buen') ? ` Franja horaria actual: ${greetingSlot}. Empieza con un saludo natural acorde a esa franja horaria.` : ''}
Entrega SOLO un array JSON válido. Cada objeto debe tener exactamente estas cuatro claves de texto: "gancho", "revelacion", "descripcion", "hashtags".
Requisitos obligatorios:
1. "gancho": titular corto, potente y directo (6 a 13 palabras) que ataque un dolor real, un error frecuente o haga una pregunta imposible de ignorar.
2. "revelacion": respuesta concreta de alto valor + una pregunta o llamado a la acción que pida comentar una palabra clave o reaccionar (ej: "Comenta 'AYUDA' o reacciona con 🔥 y te escribimos para ayudarte").
3. "descripcion": caption listo para publicar que invite a interactuar y responder.
4. "hashtags": 4 a 5 hashtags relevantes separados por espacios.
No repitas ideas ni hagas promesas falsas o de dinero asegurado.`;
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.85, maxOutputTokens: 8192, responseMimeType: 'application/json' }
      }),
      signal: AbortSignal.timeout(60_000)
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = payload?.error?.message || `Gemini respondió ${response.status}.`;
      const message = response.status === 429
        ? 'Se alcanzó el límite gratuito o la cuota momentánea de Gemini. Espera un poco o carga ideas de la biblioteca local.'
        : response.status === 403
          ? 'Gemini rechazó la clave o no tiene habilitada la API. Revisa la configuración de Google AI Studio.'
          : detail;
      return send(res, response.status === 429 ? 429 : 502, { error: message });
    }
    const text = payload?.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('\n') || '';
    const parsed = parseModelJson(text);
    const list = Array.isArray(parsed) ? parsed : parsed.ideas;
    if (!Array.isArray(list)) throw new Error('Gemini devolvió un formato de ideas inesperado.');
    const ideas = list.slice(0, count).map(item => ({
      hook: String(item.gancho || item.hook || '').trim(),
      reveal: String(item.revelacion || item.revelación || item.reveal || '').trim(),
      description: String(item.descripcion || item.descripción || item.description || '').trim(),
      hashtags: String(item.hashtags || '').trim(),
      topic
    })).filter(item => item.hook && item.reveal);
    if (!ideas.length) throw new Error('Gemini no devolvió ideas completas. Intenta de nuevo.');
    return send(res, 200, { success: true, model: MODEL, provider: 'Aurora / Gemini API', ideas });
  } catch (err) {
    return send(res, 502, { error: err.name === 'TimeoutError' ? 'Gemini tardó demasiado en responder.' : err.message || 'Falló la generación con Gemini.' });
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
  const html = buildHyperframesHtml({ ...input, width, height, isPreview: true });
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
  const html = buildHyperframesHtml({ ...input, width, height, isPreview: false });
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
    return send(res, 200, {
      success: true,
      geminiReady: Boolean(getGeminiKey()),
      hyperframesReady: Boolean(getHyperframesBin()),
      ffmpegStaticReady: Boolean(getFfmpegPath()),
      hyperframesThemes: HYPERFRAMES_THEMES,
      model: MODEL
    });
  }
  if (req.method === 'POST' && url.pathname === '/api/generate-ideas') return generateIdeas(req, res);
  if (req.method === 'POST' && url.pathname === '/api/hyperframes/preview') return previewHyperframes(req, res);
  if (req.method === 'POST' && url.pathname === '/api/hyperframes/render') return renderHyperframes(req, res);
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
