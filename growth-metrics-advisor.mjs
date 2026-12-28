/**
 * growth-metrics-advisor.mjs — Asesor diario de crecimiento basado en MÉTRICAS REALES.
 * ──────────────────────────────────────────────────────────────────────────────
 * Analiza las publicaciones, métricas (likes, comentarios, alcance, guardados),
 * frecuencia de los últimos 7/30 días y material pendiente de cada perfil.
 * Genera una recomendación concreta para HOY (ej: "1 carrusel y 2 historias")
 * y guarda cada estudio diario en `.agent/growth-metrics-history.json` para
 * aprender qué ritmo y qué formato hace crecer más cada cuenta.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { buildTrainedSystemPrompt } from './agency-ai-bible.mjs';
import { callFreeLlmApi } from './llm-router.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_CANDIDATE = path.resolve(__dirname, '..');
const PROJECT_ROOT = fs.existsSync(path.join(ROOT_CANDIDATE, '.agent'))
  ? ROOT_CANDIDATE
  : (fs.existsSync(path.join(process.cwd(), '.agent')) ? process.cwd() : __dirname);

export const DEFAULT_GROWTH_HISTORY_PATH = path.join(PROJECT_ROOT, '.agent', 'growth-metrics-history.json');
const MAX_HISTORY_PER_CLIENT = 60;

function writeAtomic(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

export function readGrowthHistory(filePath = DEFAULT_GROWTH_HISTORY_PATH) {
  try {
    if (!fs.existsSync(filePath)) return { version: 1, updatedAt: null, clients: {} };
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!raw || typeof raw !== 'object' || typeof raw.clients !== 'object') {
      return { version: 1, updatedAt: null, clients: {} };
    }
    return { version: 1, updatedAt: raw.updatedAt || null, clients: raw.clients };
  } catch {
    return { version: 1, updatedAt: null, clients: {} };
  }
}

function classifyFormat(post = {}) {
  const raw = String(post.format || post.type || '').toLowerCase();
  if (/story|historia/.test(raw)) return 'historia';
  if (/reel|video/.test(raw)) return 'reel';
  if (/carousel|carrusel/.test(raw) || (Array.isArray(post.mediaUrls) && post.mediaUrls.length >= 2) || (Array.isArray(post.carouselSlides) && post.carouselSlides.length >= 2)) {
    return 'carrusel';
  }
  return 'post';
}

function postTimestamp(post = {}) {
  const t = Date.parse(post.publishedAt || post.scheduledAt || post.createdAt || '');
  return Number.isFinite(t) ? t : null;
}

function engagementOf(post = {}) {
  const likes = Number(post.likes ?? post.metrics?.likes ?? 0) || 0;
  const comments = Number(post.comments ?? post.metrics?.comments ?? 0) || 0;
  const saves = Number(post.saves ?? post.saved ?? post.metrics?.saves ?? post.metrics?.saved ?? 0) || 0;
  const shares = Number(post.shares ?? post.metrics?.shares ?? 0) || 0;
  const reach = Number(post.reach ?? post.views ?? post.metrics?.reach ?? post.metrics?.views ?? 0) || 0;
  const totalEng = likes + comments * 2 + saves * 3 + shares * 3;
  return { likes, comments, saves, shares, reach, totalEng, hasData: likes > 0 || comments > 0 || saves > 0 || shares > 0 || reach > 0 };
}

/**
 * Calcula métricas reales a partir del cliente en agency-db.json (sin inventar cifras).
 */
export function computeRealClientMetrics(client = {}, nowMs = Date.now()) {
  const posts = Array.isArray(client.posts) ? client.posts : [];
  const uploads = Array.isArray(client.uploads) ? client.uploads : [];
  const dayMs = 86_400_000;
  const d7 = nowMs - 7 * dayMs;
  const d30 = nowMs - 30 * dayMs;

  const formats = {
    reel: { count: 0, last7d: 0, last30d: 0, scheduled: 0, measured: 0, engSum: 0, likesSum: 0, commentsSum: 0 },
    carrusel: { count: 0, last7d: 0, last30d: 0, scheduled: 0, measured: 0, engSum: 0, likesSum: 0, commentsSum: 0 },
    historia: { count: 0, last7d: 0, last30d: 0, scheduled: 0, measured: 0, engSum: 0, likesSum: 0, commentsSum: 0 },
    post: { count: 0, last7d: 0, last30d: 0, scheduled: 0, measured: 0, engSum: 0, likesSum: 0, commentsSum: 0 }
  };

  let measuredTotal = 0;
  for (const p of posts) {
    const fmt = classifyFormat(p);
    const b = formats[fmt];
    const ts = postTimestamp(p);
    const st = String(p.status || '').toLowerCase();
    if (st === 'scheduled' && ts && ts > nowMs) {
      b.scheduled++;
      continue;
    }
    b.count++;
    if (ts && ts >= d7) b.last7d++;
    if (ts && ts >= d30) b.last30d++;
    const eng = engagementOf(p);
    if (eng.hasData) {
      b.measured++;
      b.engSum += eng.totalEng;
      b.likesSum += eng.likes;
      b.commentsSum += eng.comments;
      measuredTotal++;
    }
  }

  const formatSummary = {};
  for (const [k, b] of Object.entries(formats)) {
    formatSummary[k] = {
      total: b.count,
      last7d: b.last7d,
      last30d: b.last30d,
      scheduled: b.scheduled,
      measured: b.measured,
      avgEngagement: b.measured > 0 ? Math.round((b.engSum / b.measured) * 10) / 10 : null,
      avgLikes: b.measured > 0 ? Math.round((b.likesSum / b.measured) * 10) / 10 : null,
      avgComments: b.measured > 0 ? Math.round((b.commentsSum / b.measured) * 10) / 10 : null
    };
  }

  const pendingVideos = uploads.filter(u => u && u.type === 'video' && u.status === 'pending').length;
  const pendingPhotos = uploads.filter(u => u && u.type === 'image' && u.status === 'pending').length;

  // Mejor formato según engagement real medido
  const ranked = Object.entries(formatSummary)
    .filter(([, s]) => s.measured > 0 && s.avgEngagement != null)
    .sort((a, b) => b[1].avgEngagement - a[1].avgEngagement);
  const bestFormat = ranked[0]?.[0] || null;

  return {
    totalPosts: posts.length,
    measuredPosts: measuredTotal,
    pendingVideos,
    pendingPhotos,
    bestFormat,
    formats: formatSummary
  };
}

/**
 * Construye el plan diario recomendado usando las métricas reales y rotación equilibrada.
 */
export function buildDeterministicDailyPlan(metrics, dateKey = new Date().toISOString().slice(0, 10)) {
  const f = metrics.formats;
  const reels = { count: 0 };
  const carousels = { count: 0 };
  const stories = { count: 2 }; // Historias diarias sostienen cercanía y alcance

  const least7 = (a, b) => (f[a]?.last7d || 0) <= (f[b]?.last7d || 0) ? a : b;
  const dayParity = Number(dateKey.replace(/-/g, '')) % 2;

  if (metrics.bestFormat === 'reel' && (f.reel.last7d <= f.carrusel.last7d + 1)) {
    reels.count = 1;
    carousels.count = f.carrusel.last7d === 0 ? 1 : 0;
  } else if (metrics.bestFormat === 'carrusel' && (f.carrusel.last7d <= f.reel.last7d + 1)) {
    carousels.count = 1;
    reels.count = f.reel.last7d === 0 ? 1 : 0;
  } else {
    const pick = least7('reel', 'carrusel');
    if (pick === 'reel') reels.count = 1;
    else carousels.count = 1;
    if (f.reel.last7d === 0 && f.carrusel.last7d === 0) {
      if (dayParity === 0) { carousels.count = 1; reels.count = 0; }
      else { reels.count = 1; carousels.count = 0; }
    }
  }

  // Ajustar si no hay videos pendientes hoy
  if (reels.count > 0 && metrics.pendingVideos === 0 && metrics.pendingPhotos > 0) {
    reels.count = 0;
    carousels.count = 1;
  }

  const parts = [];
  if (reels.count) parts.push(`${reels.count} Reel`);
  if (carousels.count) parts.push(`${carousels.count} Carrusel`);
  if (stories.count) parts.push(`${stories.count} Historias`);
  const headline = parts.join(' y ');

  const reasonParts = [];
  if (metrics.bestFormat && f[metrics.bestFormat]?.avgEngagement != null) {
    reasonParts.push(`Tu formato con mejor respuesta medida es ${metrics.bestFormat} (${f[metrics.bestFormat].avgEngagement} pts promedio en ${f[metrics.bestFormat].measured} pieza(s)).`);
  } else {
    reasonParts.push('Todavía hay pocas piezas con métricas medidas; conviene alternar reels y carruseles para comparar resultados reales.');
  }
  reasonParts.push(`En los últimos 7 días: ${f.reel.last7d} reel(s), ${f.carrusel.last7d} carrusel(es), ${f.historia.last7d} historia(s).`);
  if (metrics.pendingVideos === 0) reasonParts.push('Hoy no hay videos sin usar en carpeta; priorizamos carrusel/historias hasta sumar clips.');

  return {
    dateKey,
    headline,
    counts: { reel: reels.count, carrusel: carousels.count, historia: stories.count },
    reason: reasonParts.join(' '),
    learningNote: ''
  };
}

export async function analyzeClientGrowth({
  client = {},
  filePath = DEFAULT_GROWTH_HISTORY_PATH,
  useAI = true,
  llmFn = callFreeLlmApi
} = {}) {
  const clientId = String(client.id || '').trim();
  if (!clientId) return null;
  const now = new Date();
  const dateKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(now);
  const metrics = computeRealClientMetrics(client, now.getTime());
  const plan = buildDeterministicDailyPlan(metrics, dateKey);

  if (useAI) {
    try {
      const systemPrompt = buildTrainedSystemPrompt('marketing_consultant', {
        niche: client.niche || 'general',
        extraRules: 'Sos analista de crecimiento de Studio KS. Basate SOLO en las métricas reales enviadas (nunca inventes números). Respondé SOLO JSON válido: {"reason":"explicación clara en 1-2 frases para el dueño","learningNote":"1 aprendizaje accionable guardado para mejorar la estrategia"}.'
      });
      const userPrompt = JSON.stringify({
        perfil: client.name || client.businessName,
        nicho: client.niche || 'general',
        recomendacionHoy: plan.headline,
        metricasReales: metrics
      });
      const res = await llmFn({
        systemPrompt, userPrompt, profile: 'fast', json: true,
        temperature: 0.35, maxTokens: 320, timeoutMs: 20_000
      });
      if (res?.json?.reason) plan.reason = String(res.json.reason).slice(0, 320);
      if (res?.json?.learningNote) plan.learningNote = String(res.json.learningNote).slice(0, 260);
    } catch {}
  }

  const history = readGrowthHistory(filePath);
  if (!history.clients[clientId]) history.clients[clientId] = { clientName: '', entries: [] };
  const bucket = history.clients[clientId];
  bucket.clientName = String(client.name || client.businessName || '').slice(0, 80);
  const entry = {
    id: `gm_${now.getTime().toString(36)}`,
    at: now.toISOString(),
    dateKey,
    plan,
    metrics
  };
  // Un registro actualizado por día (mantiene los últimos 60 días estudiados)
  bucket.entries = [entry, ...(bucket.entries || []).filter(e => e.dateKey !== dateKey)].slice(0, MAX_HISTORY_PER_CLIENT);
  history.updatedAt = now.toISOString();
  try { writeAtomic(filePath, history); } catch {}
  return entry;
}

export function getClientGrowthSnapshot(clientId = '', { client = null, filePath = DEFAULT_GROWTH_HISTORY_PATH } = {}) {
  const history = readGrowthHistory(filePath);
  const bucket = history.clients[clientId] || { entries: [] };
  const latest = (bucket.entries || [])[0] || null;
  const liveMetrics = client ? computeRealClientMetrics(client) : (latest?.metrics || null);
  return {
    updatedAt: history.updatedAt,
    clientId,
    latest,
    liveMetrics,
    history: (bucket.entries || []).slice(0, 14)
  };
}
