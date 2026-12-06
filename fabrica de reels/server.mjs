import { createServer } from 'node:http';
import { createReadStream, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const HOST = '127.0.0.1';
const PORT = Number(process.env.REELS_PORT || 4173);
const MODEL = 'gemini-2.5-flash';
const THEMES = {
  marketing: 'Marketing', trading: 'Trading', dinero: 'Dinero personal', ia: 'IA y automatización',
  emprendimiento: 'Emprendimiento', productividad: 'Productividad', creadores: 'Creación de contenido',
  finanzas: 'Educación financiera', psicologia: 'Psicología y hábitos', tendencias: 'Tendencias virales 2026'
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
    path.join(projectRoot, '.env.local'),
    path.join(path.resolve(ROOT, '..'), '.env.local'),
    path.join(projectRoot, 'aurora-os', '.env.aurora'),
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

function send(res, status, value) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(value));
}

async function readJson(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 20_000) throw Object.assign(new Error('La solicitud es demasiado grande.'), { status: 413 });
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
  if (!apiKey) return send(res, 503, { error: 'No encontré GEMINI_API_KEY en el entorno local ni en la configuración de Aurora.' });
  let input;
  try { input = await readJson(req); }
  catch (err) { return send(res, err.status || 400, { error: err.message }); }

  const topicId = String(input.topic || 'marketing');
  const topic = topicId === 'all' ? 'Marketing, dinero, trading, IA, negocios, productividad, creadores, finanzas, hábitos y tendencias culturales 2026' : THEMES[topicId];
  if (!topic) return send(res, 400, { error: 'El tema elegido no está en la lista disponible.' });
  const count = Math.max(1, Math.min(25, Math.trunc(Number(input.count) || 12)));
  const brief = String(input.brief || '').trim().slice(0, 240);
  const prompt = `Actúa como estratega editorial de videos cortos en español latino, con tono directo, útil y humano. Crea exactamente ${count} ideas originales de reels sobre: ${topic}.${brief ? ` Enfoque pedido: ${brief}.` : ''}
Entrega SOLO un array JSON válido. Cada objeto debe tener exactamente estas cuatro claves de texto: "gancho", "revelacion", "descripcion", "hashtags".
Requisitos: ganchos breves que despierten curiosidad sin engañar; revelación con un aprendizaje o desarrollo concreto; descripción lista para acompañar el reel; 3 a 5 hashtags pertinentes separados por espacios. No repitas ideas ni uses afirmaciones inventadas como hechos. En temas de dinero o trading, mantén el contenido educativo general, no prometas ganancias ni des instrucciones de inversión personal. No presentes una tendencia como viral ahora si no tienes datos actuales que lo prueben.`;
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

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${HOST}:${PORT}`);
  if (req.method === 'GET' && url.pathname === '/api/status') return send(res, 200, { success: true, geminiReady: Boolean(getGeminiKey()), model: MODEL });
  if (req.method === 'POST' && url.pathname === '/api/generate-ideas') return generateIdeas(req, res);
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

server.listen(PORT, HOST, () => console.log(`Fábrica de Reels disponible en http://${HOST}:${PORT}`));
