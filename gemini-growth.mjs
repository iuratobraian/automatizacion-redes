/**
 * gemini-growth.mjs — Gemini como director creativo de la agencia.
 * ─────────────────────────────────────────────────────────────
 * 1. analyzeClientVideo: Gemini VE el video del cliente (imagen + audio) y escribe un guion
 *    que habla de lo que realmente se muestra, elige el mejor tramo y propone caption/hashtags.
 * 2. reviewRenderedReel: Gemini revisa el reel ya armado y le pone puntaje (0-100) con motivos.
 * 3. buildGrowthInsights: con las métricas reales de cada reel, Gemini explica qué funcionó
 *    y deja reglas que se usan en los próximos guiones (ganchos, temas, plantillas, horarios).
 *
 * Reglas: nunca inventar cifras, testimonios ni resultados; español rioplatense; sin emojis en
 * el texto de pantalla. Los videos se mandan como versión liviana (360 px, máx. 60 s) para que
 * la consulta sea rápida y barata.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
export const GEMINI_MODEL = 'gemini-2.5-flash';
const API = 'https://generativelanguage.googleapis.com/v1beta';
const MAX_INLINE_BYTES = 18 * 1024 * 1024;

// ── Utilidades ──────────────────────────────────────────────────
export function extractJson(text) {
  const raw = String(text || '').trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : raw;
  const start = body.search(/[[{]/);
  if (start < 0) throw new Error('Gemini no devolvió JSON');
  const open = body[start];
  const close = open === '{' ? '}' : ']';
  const end = body.lastIndexOf(close);
  return JSON.parse(body.slice(start, end + 1));
}

const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const noEmoji = s => String(s || '').replace(/\p{Extended_Pictographic}|️/gu, '').replace(/\s+/g, ' ').trim();

async function callGemini({ apiKey, parts, temperature = 0.7, fetchImpl = fetch, timeoutMs = 120_000 }) {
  if (!apiKey) throw new Error('Falta GEMINI_API_KEY');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(`${API}/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: ctrl.signal,
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: { temperature, responseMimeType: 'application/json' }
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Gemini ${res.status}: ${data?.error?.message || 'error'}`);
    const text = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
    return extractJson(text);
  } finally {
    clearTimeout(timer);
  }
}

/** Versión liviana del video para mandar a Gemini (360 px de ancho, 60 s máx., audio mono). */
export async function makeVideoProxy(inputPath, { maxSeconds = 60 } = {}) {
  const out = path.join(os.tmpdir(), `gem_proxy_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}.mp4`);
  await execFileAsync('ffmpeg', [
    '-v', 'error', '-y', '-i', inputPath, '-t', String(maxSeconds),
    '-vf', 'scale=360:-2,fps=12', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '32',
    '-c:a', 'aac', '-ac', '1', '-b:a', '48k', '-movflags', '+faststart', out
  ], { timeout: 180_000 });
  return out;
}

async function videoPart(filePath) {
  const proxy = await makeVideoProxy(filePath);
  try {
    const buf = fs.readFileSync(proxy);
    if (buf.length > MAX_INLINE_BYTES) throw new Error('El video liviano sigue siendo muy pesado para Gemini');
    return { inline_data: { mime_type: 'video/mp4', data: buf.toString('base64') } };
  } finally {
    try { fs.unlinkSync(proxy); } catch {}
  }
}

function clientBrief(client = {}) {
  return [
    `Marca: ${client.businessName || 'cliente'}`,
    client.igHandle ? `Instagram: @${client.igHandle}` : '',
    `Rubro: ${client.niche || 'sin especificar'}`,
    client.brandTone ? `Tono: ${client.brandTone}` : '',
    client.targetAudience ? `Público: ${client.targetAudience}` : '',
    client.city || client.location ? `Ubicación: ${client.city || client.location}` : ''
  ].filter(Boolean).join('\n');
}

export function insightsBrief(insights) {
  if (!insights || !Array.isArray(insights.rules) || !insights.rules.length) return '';
  return `Aprendizajes de las publicaciones reales de esta cuenta (aplicalos):\n- ${insights.rules.slice(0, 8).join('\n- ')}`;
}

// ── 1. Gemini ve el video y escribe el guion ────────────────────
export function buildVideoPrompt({ client, notes = '', insights = null, format = 'reel' }) {
  return `Sos el AGENTE MASTER de Studio KS Marketing: director creativo, estratega SEO social y copywriter audiovisual para cuentas de Instagram reales.
Mirá y escuchá el video adjunto (material crudo del cliente) y escribí UN ${format === 'story' ? 'texto para historia' : 'reel'} de alta retención que hable de lo que realmente se ve.

${clientBrief(client)}
${notes ? `Nota del cliente sobre este video: ${clip(notes, 300)}` : ''}
${insightsBrief(insights)}

Reglas:
- El gancho (hook) tiene que tener relación directa con lo que se ve en el video y frenar el scroll en 2 segundos. Máx. 70 caracteres, sin emojis, español rioplatense.
- hook2: segundo gancho corto (máx. 55 caracteres, sin emojis) que profundiza la intriga o el problema sin repetir el primero.
- El reveal es la idea útil, solución o aprendizaje concreto que entrega valor. Máx. 95 caracteres, sin emojis.
- cta: llamado a la acción concreto y específico (guardar, comentar palabra clave, escribir por DM o votar). Máx. 60 caracteres.
- Prohibido inventar cifras, precios, porcentajes, testimonios, premios o resultados que no se vean o escuchen en el video ni estén en la nota.
- Objetivo: retención hasta el final, guardados, compartidos y consultas reales.
- Si el video tiene partes flojas (negro, borroso, tiempos muertos), elegí el mejor tramo continuo de 5 a 15 segundos.
- La caption: 2 a 4 oraciones cortas + pregunta o llamado a la acción; podés usar 1 o 2 emojis. Incluí palabras clave SEO que la gente buscaría.
- hashtags: 4 a 8, específicos del rubro y la zona, en minúscula.
- messages: frases cortas (máx. 45 caracteres, sin emojis) que van apareciendo en el medio del reel y cuentan la historia paso a paso, en el orden en que pasan las cosas en el video. Una cada 3 segundos aprox. del tramo elegido (entre 2 y 8). Sin repetir el gancho ni la revelación.
- visualStyle: elegí el estilo visual que mejor potencia lo que se ve ("impacto-viral" | "editorial-lujo" | "canva-dinamico" | "educativo-estructurado" | "cine-storytelling" | "tech-futuro" | "limpio-organico").

Respondé SOLO este JSON:
{"description":"qué se ve y se escucha, 1 o 2 oraciones","usable":true,"bestStart":0,"bestEnd":0,"pillar":"educar|mostrar_resultado|detras_de_escena|producto|comunidad|venta","hook":"","hook2":"","messages":["",""],"reveal":"","cta":"","visualStyle":"canva-dinamico","caption":"","hashtags":"#a #b","reason":"por qué este enfoque puede crecer la cuenta"}`;
}

export function normalizeVideoIdea(raw = {}, { duration = 0 } = {}) {
  let start = Math.max(0, Number(raw.bestStart) || 0);
  let end = Number(raw.bestEnd) || 0;
  if (duration > 0) {
    start = Math.min(start, Math.max(0, duration - 1));
    end = end > start ? Math.min(end, duration) : 0;
  }
  if (end && end - start < 5) end = 0; // tramo de menos de 5 s: se usa el video entero (un reel más corto no funciona)
  const hashtags = clip(raw.hashtags, 300).split(/\s+/).filter(h => /^#[\p{L}\p{N}_]+$/u.test(h)).slice(0, 8).join(' ');
  return {
    description: clip(raw.description, 300),
    usable: raw.usable !== false,
    trimStart: end ? Number(start.toFixed(2)) : null,
    trimEnd: end ? Number(end.toFixed(2)) : null,
    pillar: clip(raw.pillar, 40) || 'educar',
    hook: clip(noEmoji(raw.hook), 90),
    hook2: clip(noEmoji(raw.hook2), 80),
    reveal: clip(noEmoji(raw.reveal), 120),
    cta: clip(noEmoji(raw.cta), 80),
    visualStyle: clip(raw.visualStyle, 40),
    caption: clip(raw.caption, 900),
    hashtags,
    messages: (Array.isArray(raw.messages) ? raw.messages : []).map(m => clip(noEmoji(m), 60)).filter(Boolean).slice(0, 8),
    reason: clip(raw.reason, 240)
  };
}

export async function analyzeClientVideo({ apiKey, filePath, client, notes = '', insights = null, format = 'reel', duration = 0, fetchImpl }) {
  const part = await videoPart(filePath);
  const raw = await callGemini({ apiKey, fetchImpl, temperature: 0.8, parts: [part, { text: buildVideoPrompt({ client, notes, insights, format }) }] });
  const idea = normalizeVideoIdea(raw, { duration });
  if (!idea.hook) throw new Error('Gemini no escribió gancho');
  return idea;
}

// ── 2. Control de calidad del reel terminado ────────────────────
export function buildReviewPrompt({ client, hook = '', reveal = '', caption = '', format = 'reel' }) {
  return `Sos el editor jefe de Studio KS Marketing (criterio Agente Master). Revisá este ${format === 'story' ? 'historia' : 'reel'} YA EDITADO antes de publicarlo en la cuenta del cliente.

${clientBrief(client)}
Texto en pantalla: "${clip(hook, 120)}" / "${clip(reveal, 160)}"
Caption: ${clip(caption, 900)}

Evaluá de 0 a 100 qué tan publicable es (gancho, claridad, relevancia para el nicho, retención, ritmo visual, fidelidad a lo que se ve). Bajá mucho el puntaje si:
- el texto no tiene que ver con lo que se ve, o el video se ve mal (negro, borroso, cortado, al revés);
- el texto en pantalla se corta, se superpone con algo importante, tiene poco contraste o no se puede leer;
- el ritmo es plano, genérico o usa clickbait vacío;
- la caption inventa cifras, precios o testimonios, o tiene errores;
- el contenido podría dañar la imagen de la marca.

Respondé SOLO este JSON:
{"score":0,"publishable":true,"problems":["..."],"strengths":["..."],"summary":"una oración"}`;
}

export function normalizeReview(raw = {}) {
  const score = Math.max(0, Math.min(100, Math.round(Number(raw.score) || 0)));
  const list = v => (Array.isArray(v) ? v : []).map(x => clip(x, 160)).filter(Boolean).slice(0, 5);
  return {
    score,
    publishable: raw.publishable !== false && score > 0,
    problems: list(raw.problems),
    strengths: list(raw.strengths),
    summary: clip(raw.summary, 240),
    reviewedAt: new Date().toISOString(),
    model: GEMINI_MODEL
  };
}

export async function reviewRenderedReel({ apiKey, filePath, client, hook, reveal, caption, format, fetchImpl }) {
  const part = await videoPart(filePath);
  const raw = await callGemini({ apiKey, fetchImpl, temperature: 0.2, parts: [part, { text: buildReviewPrompt({ client, hook, reveal, caption, format }) }] });
  return normalizeReview(raw);
}

/** Qué hacer con un reel según su puntaje: 'approve' | 'hold' | 'redo'. */
export function qualityDecision(review, { minScore = 60, autoApprove = false, autoApproveScore = 80 } = {}) {
  if (!review) return 'hold';
  if (!review.publishable || review.score < minScore) return 'redo';
  if (autoApprove && review.score >= autoApproveScore) return 'approve';
  return 'hold';
}

// ── 3. Aprendizaje con métricas reales ──────────────────────────
/** Puntaje de rendimiento comparable entre reels de una misma cuenta. */
export function performanceScore(m = {}, followers = 0) {
  const views = Number(m.views) || 0;
  const likes = Number(m.likes) || 0;
  const comments = Number(m.comments) || 0;
  const base = Math.max(1, views || followers || 1);
  return Number((((likes + comments * 3) / base) * 100 + Math.log10(1 + views) * 10).toFixed(2));
}

export function summarizePostsForLearning(client, { now = Date.now(), maxPosts = 30 } = {}) {
  const followers = Number(client?.metrics?.followers || client?.stats?.followers || 0);
  return (client.posts || [])
    .filter(p => p.metrics && p.publishedAt && now - new Date(p.publishedAt).getTime() >= 36 * 3600_000)
    .sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)))
    .slice(0, maxPosts)
    .map(p => ({
      type: p.type,
      hook: clip(p.title || p.hook, 90),
      pillar: p.pillar || '',
      template: p.templateId || p.reelStyle || '',
      quality: p.quality?.score ?? null,
      hourAR: new Date(p.publishedAt).toLocaleTimeString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', hour: '2-digit', minute: '2-digit' }),
      weekday: new Date(p.publishedAt).toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', weekday: 'long' }),
      views: p.metrics.views ?? null,
      likes: p.metrics.likes ?? null,
      comments: p.metrics.comments ?? null,
      perf: performanceScore(p.metrics, followers)
    }));
}

export function buildInsightsPrompt({ client, posts }) {
  return `Sos el estratega de crecimiento de una agencia de Instagram. Estas son las publicaciones reales y sus números (perf = puntaje de rendimiento comparable dentro de la cuenta).

${clientBrief(client)}
Publicaciones (JSON): ${JSON.stringify(posts)}

Sacá conclusiones SOLO de estos datos (no inventes). Si hay pocos datos, decilo y sé prudente.
Respondé SOLO este JSON:
{"summary":"2 o 3 oraciones para el dueño de la agencia","rules":["reglas concretas para los próximos guiones, máx 8"],"topTemplates":["ids de plantilla que mejor rindieron"],"avoidTemplates":["ids que peor rindieron"],"bestPillars":["..."],"bestHours":["HH:MM"],"confidence":"baja|media|alta"}`;
}

export function normalizeInsights(raw = {}, posts = []) {
  const list = (v, n, len = 160) => (Array.isArray(v) ? v : []).map(x => clip(x, len)).filter(Boolean).slice(0, n);
  const knownTemplates = new Set(posts.map(p => p.template).filter(Boolean));
  const hours = list(raw.bestHours, 4, 5).filter(h => /^([01]?\d|2[0-3]):[0-5]\d$/.test(h));
  return {
    summary: clip(raw.summary, 600),
    rules: list(raw.rules, 8),
    topTemplates: list(raw.topTemplates, 6, 80).filter(t => knownTemplates.has(t)),
    avoidTemplates: list(raw.avoidTemplates, 6, 80).filter(t => knownTemplates.has(t)),
    bestPillars: list(raw.bestPillars, 4, 40),
    bestHours: hours,
    confidence: ['baja', 'media', 'alta'].includes(raw.confidence) ? raw.confidence : 'baja',
    basedOnPosts: posts.length,
    updatedAt: new Date().toISOString()
  };
}

export async function buildGrowthInsights({ apiKey, client, fetchImpl, now = Date.now() }) {
  const posts = summarizePostsForLearning(client, { now });
  if (posts.length < 3) return null; // sin datos suficientes no se saca ninguna conclusión
  const raw = await callGemini({ apiKey, fetchImpl, temperature: 0.3, parts: [{ text: buildInsightsPrompt({ client, posts }) }] });
  return normalizeInsights(raw, posts);
}
