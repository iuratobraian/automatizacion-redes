/**
 * reel-viral-score.mjs — Predicción de viralidad del reel ANTES de publicarlo, ajustada a cada cuenta.
 * ─────────────────────────────────────────────────────────────
 * Lo mismo que miden los "predictores de viralidad" de afuera, pero dentro de nuestra revisión de Gemini:
 *  - 5 criterios (0-10): gancho de los primeros 3 s, retención, remate, ganas de compartir/guardar, audio;
 *  - problemas con el segundo exacto donde pasan ("issues");
 *  - calibración con lo que pasó de verdad en la cuenta: cuando hay reels publicados que ya tienen el
 *    puntaje viral y sus métricas, cada criterio pesa según cuánto se relacionó con el rendimiento real.
 * Nunca inventa: sin datos suficientes los 5 criterios pesan igual y se avisa que no está calibrado.
 */

export const VIRAL_KEYS = ['hook3s', 'hold', 'payoff', 'shareTrigger', 'audio'];
const MIN_CALIBRATION_POSTS = 8;
const MIN_HISTORY_POSTS = 6;
const MATURE_MS = 36 * 3600_000; // a las 36 h las métricas de un reel ya son comparables

const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
/** Número solo si vino como número o texto numérico; null, '', booleanos y listas dan NaN. */
const toNum = v => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);

/** Puntaje de rendimiento comparable entre reels de una misma cuenta. */
export function performanceScore(m = {}, followers = 0) {
  const views = Number(m.views) || 0;
  const likes = Number(m.likes) || 0;
  const comments = Number(m.comments) || 0;
  const base = Math.max(1, views || followers || 1);
  return Number((((likes + comments * 3) / base) * 100 + Math.log10(1 + views) * 10).toFixed(2));
}

/** Limpia lo que respondió Gemini: 5 criterios 0-10 (null si falta) y hasta 6 problemas con su segundo. */
export function normalizeViral(rawViral, rawIssues) {
  let viral = null;
  if (rawViral && typeof rawViral === 'object') {
    viral = {};
    for (const k of VIRAL_KEYS) {
      const v = toNum(rawViral[k]);
      viral[k] = Number.isFinite(v) ? Math.max(0, Math.min(10, Math.round(v * 10) / 10)) : null;
    }
    if (VIRAL_KEYS.every(k => viral[k] === null)) viral = null;
  }
  const issues = (Array.isArray(rawIssues) ? rawIssues : [])
    .map(i => {
      const at = toNum(i?.at);
      const what = clip(i?.what, 160);
      return what ? { at: Number.isFinite(at) ? Math.max(0, Math.min(180, Math.round(at * 10) / 10)) : null, what } : null;
    })
    .filter(Boolean)
    .sort((a, b) => (a.at ?? 999) - (b.at ?? 999))
    .slice(0, 6);
  return { viral, issues };
}

function maturePosts(client, now) {
  return (client?.posts || []).filter(p => p?.metrics && p.publishedAt && now - Date.parse(p.publishedAt) >= MATURE_MS);
}

function ranks(values) {
  const order = values.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const out = new Array(values.length);
  for (let i = 0; i < order.length;) {
    let j = i;
    while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
    const avg = (i + j) / 2;
    for (let k = i; k <= j; k++) out[order[k][1]] = avg;
    i = j + 1;
  }
  return out;
}

/** Correlación de Spearman (por rangos): resiste los reels que explotan y deforman un promedio. */
export function spearman(xs, ys) {
  if (xs.length !== ys.length || xs.length < 3) return 0;
  const rx = ranks(xs), ry = ranks(ys);
  const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
  const mx = mean(rx), my = mean(ry);
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < rx.length; i++) {
    num += (rx[i] - mx) * (ry[i] - my);
    dx += (rx[i] - mx) ** 2;
    dy += (ry[i] - my) ** 2;
  }
  return dx && dy ? Number((num / Math.sqrt(dx * dy)).toFixed(3)) : 0;
}

/**
 * Cuánto pesa cada criterio en ESTA cuenta. Usa los reels publicados hace 36 h o más que tienen
 * puntaje viral y métricas. Peso = 1 + 2·correlación (entre 0,25 y 3); sin datos, todos pesan 1.
 */
export function calibrateViralWeights(client, { now = Date.now(), minPosts = MIN_CALIBRATION_POSTS } = {}) {
  const equal = Object.fromEntries(VIRAL_KEYS.map(k => [k, 1]));
  const followers = Number(client?.metrics?.followers || client?.stats?.followers || 0);
  const rows = maturePosts(client, now)
    .filter(p => p.type === 'reel' && p.quality?.viral && typeof p.quality.viral === 'object')
    .map(p => ({ viral: p.quality.viral, perf: performanceScore(p.metrics, followers) }));
  if (rows.length < minPosts) return { weights: equal, correlations: null, basedOn: rows.length, calibrated: false };
  const weights = {}, correlations = {};
  for (const k of VIRAL_KEYS) {
    const pairs = rows.filter(r => Number.isFinite(r.viral[k]));
    const corr = pairs.length >= minPosts ? spearman(pairs.map(r => r.viral[k]), pairs.map(r => r.perf)) : 0;
    correlations[k] = corr;
    weights[k] = Number(Math.max(0.25, Math.min(3, 1 + 2 * corr)).toFixed(2));
  }
  return { weights, correlations, basedOn: rows.length, calibrated: true };
}

/** Puntaje viral 0-100: promedio ponderado de los criterios que Gemini sí puntuó. null si no puntuó ninguno. */
export function viralScore(viral, weights = {}) {
  if (!viral || typeof viral !== 'object') return null;
  let sum = 0, wsum = 0;
  for (const k of VIRAL_KEYS) {
    const v = viral[k];
    if (!Number.isFinite(v)) continue;
    const w = Number.isFinite(weights[k]) ? weights[k] : 1;
    sum += v * w;
    wsum += w;
  }
  return wsum ? Math.round((sum / wsum) * 10) : null;
}

/** Los reels que más y menos rindieron en la cuenta, para que Gemini compare contra lo que ya funcionó. */
export function accountViralHistoryBlock(client, { now = Date.now(), minPosts = MIN_HISTORY_POSTS } = {}) {
  const followers = Number(client?.metrics?.followers || client?.stats?.followers || 0);
  const rows = maturePosts(client, now)
    .filter(p => p.type === 'reel' && clip(p.title || p.hook, 90))
    .map(p => ({ hook: clip(p.title || p.hook, 90), views: Number(p.metrics.views) || 0, perf: performanceScore(p.metrics, followers) }))
    .sort((a, b) => b.perf - a.perf);
  if (rows.length < minPosts) return '';
  const fmt = r => `- "${r.hook}" (${r.views} reproducciones)`;
  return `Historial real de ESTA cuenta (compará el gancho y el tema contra esto):
Los que MÁS rindieron:
${rows.slice(0, 3).map(fmt).join('\n')}
Los que MENOS rindieron:
${rows.slice(-3).reverse().map(fmt).join('\n')}`;
}
