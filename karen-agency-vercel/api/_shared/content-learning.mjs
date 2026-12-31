/**
 * content-learning.mjs — Circuito de aprendizaje por cuenta (puro, sin fs: corre en el puente y en la nube).
 * ─────────────────────────────────────────────────────────────
 * Lee lo que YA pasó con las piezas de una cuenta y lo resume para el prompt de la próxima producción:
 *  - métricas reales de Instagram (vistas, alcance, guardados, compartidos, comentarios, retención);
 *  - decisiones de calidad de Gemini guardadas en cada post (`quality`, `premiumEvaluation`);
 *  - descartes (`discardReason`) y aprobaciones (`approvedBy`);
 *  - eventos extra del registro de aprendizaje (carruseles evaluados, dibujos, rechazos del dueño).
 * Regla de oro: solo números que están en los datos. Si no hay datos, no se dice nada.
 */

import { classifyHookFormula, hookFormulaName } from './reel-copy.mjs';

const DAY = 86_400_000;
const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const num = v => (v === null || v === undefined || v === '' ? null : (Number.isFinite(Number(v)) ? Number(v) : null));

/** Formato de la pieza: reel · carrusel · historia · post. */
export function postFormat(p = {}) {
  const raw = `${p.format || ''} ${p.targetFormat || ''} ${p.type || ''}`.toLowerCase();
  if (/story|historia/.test(raw)) return 'historia';
  if (/carousel|carrusel/.test(raw) || (Array.isArray(p.carouselSlides) && p.carouselSlides.length > 1)) return 'carrusel';
  if (/reel|video/.test(raw)) return 'reel';
  return 'post';
}

/** Gancho o idea principal de la pieza, como la vio el público. */
export function postHookText(p = {}) {
  const first = String(p.caption || '').split('\n').map(s => s.trim()).find(Boolean) || '';
  return clip(p.hook || p.storyText || p.title || first, 90);
}

function metricsOf(p = {}) {
  const m = p.metrics && typeof p.metrics === 'object' ? p.metrics : {};
  const pick = k => num(m[k] ?? p[k]);
  return {
    views: pick('views'),
    reach: pick('reach'),
    likes: pick('likes'),
    comments: pick('comments'),
    saved: pick('saved'),
    shares: pick('shares'),
    avgWatchSec: pick('avgWatchSec'),
    durationSec: num(p.durationSec)
  };
}

/** Retención real (segundos vistos en promedio / duración), solo si IG la midió. */
export function retentionOf(p = {}) {
  const m = metricsOf(p);
  if (!(m.avgWatchSec > 0) || !(m.durationSec > 0)) return null;
  return Math.max(0, Math.min(1.5, m.avgWatchSec / m.durationSec));
}

/**
 * Puntaje relativo DENTRO de la cuenta (no es una cifra para mostrar): pesa lo que Instagram más valora
 * (compartidos, guardados, comentarios, retención) sobre la base de alcance o vistas.
 */
export function relativePerformance(p = {}) {
  const m = metricsOf(p);
  const base = Math.max(1, m.reach || m.views || 0);
  const hasSignal = [m.views, m.reach, m.likes, m.comments, m.saved, m.shares].some(v => v != null);
  if (!hasSignal) return null;
  const interactions = (m.likes || 0) + (m.comments || 0) * 3 + (m.saved || 0) * 4 + (m.shares || 0) * 5;
  const ret = retentionOf(p);
  return Number(((interactions / base) * 100 + Math.log10(1 + (m.views || m.reach || 0)) * 8 + (ret != null ? ret * 20 : 0)).toFixed(3));
}

function isPublished(p = {}) {
  return p.status === 'published' || Boolean(p.publishedAt && (p.igPostUrl || p.igMediaId));
}

function describeMetrics(p) {
  const m = metricsOf(p);
  const bits = [];
  if (m.views != null) bits.push(`${m.views} vistas`);
  else if (m.reach != null) bits.push(`${m.reach} de alcance`);
  if (m.saved) bits.push(`${m.saved} guardados`);
  if (m.shares) bits.push(`${m.shares} compartidos`);
  if (m.comments) bits.push(`${m.comments} comentarios`);
  const ret = retentionOf(p);
  if (ret != null) bits.push(`vieron en promedio ${Math.round(ret * 100)}% del video`);
  return bits.join(' · ');
}

function topCounts(list, limit = 3) {
  const map = new Map();
  for (const raw of list) {
    const key = clip(raw, 140).replace(/[\s.;:,]+$/, '');
    if (!key) continue;
    const norm = key.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ ]/g, '').slice(0, 60);
    const prev = map.get(norm);
    map.set(norm, prev ? { text: prev.text, n: prev.n + 1 } : { text: key, n: 1 });
  }
  return [...map.values()].sort((a, b) => b.n - a.n).slice(0, limit);
}

const CRITERIA_ES = {
  hook: 'gancho', sceneQuality: 'calidad de escenas', creativity: 'creatividad', rhythm: 'ritmo', retention: 'retención',
  motionGraphics: 'gráficos en movimiento', subtitles: 'subtítulos', sound: 'sonido', narrativeCoherence: 'coherencia del relato', overall: 'general'
};

/**
 * Resume lo aprendido de una cuenta. `events` = eventos del registro (ver content-learning-loop.mjs).
 * Devuelve solo lo que tiene respaldo en datos.
 */
export function summarizeClientLearning(client = {}, { now = Date.now(), days = 120, format = '', events = [] } = {}) {
  const since = now - days * DAY;
  const posts = (Array.isArray(client?.posts) ? client.posts : []).filter(p => {
    const t = Date.parse(p.publishedAt || p.createdAt || p.scheduledAt || '');
    return !Number.isFinite(t) || t >= since;
  });
  const inFormat = p => !format || postFormat(p) === format;

  // 1) Métricas reales de IG (solo publicadas hace ≥ 24 h, para que el número sea estable)
  const measured = posts
    .filter(p => isPublished(p) && inFormat(p))
    .filter(p => { const t = Date.parse(p.publishedAt || ''); return !Number.isFinite(t) || now - t >= DAY; })
    .map(p => ({ p, score: relativePerformance(p) }))
    .filter(x => x.score != null && postHookText(x.p));
  measured.sort((a, b) => b.score - a.score);
  const winners = measured.slice(0, 3).map(x => ({ format: postFormat(x.p), hook: postHookText(x.p), detail: describeMetrics(x.p) }));
  const losers = measured.length >= 6
    ? measured.slice(-2).reverse().map(x => ({ format: postFormat(x.p), hook: postHookText(x.p), detail: describeMetrics(x.p) }))
    : [];

  // Formato que mejor rinde en esta cuenta (solo con ≥ 2 piezas medidas por formato)
  const byFormat = new Map();
  for (const x of (format ? [] : measured)) {
    const f = postFormat(x.p);
    const arr = byFormat.get(f) || [];
    arr.push(x.score);
    byFormat.set(f, arr);
  }
  const formatRanking = [...byFormat.entries()]
    .filter(([, arr]) => arr.length >= 2)
    .map(([f, arr]) => ({ format: f, n: arr.length, avg: arr.reduce((a, b) => a + b, 0) / arr.length }))
    .sort((a, b) => b.avg - a.avg);

  // Tipo de gancho que mejor rinde (fórmula reconocida en el gancho; solo con ≥ 2 piezas medidas por fórmula)
  const byFormula = new Map();
  for (const x of measured) {
    const f = x.p.hookFormula || classifyHookFormula(postHookText(x.p));
    if (!f) continue;
    const arr = byFormula.get(f) || [];
    arr.push(x.score);
    byFormula.set(f, arr);
  }
  const formulaRanking = [...byFormula.entries()]
    .filter(([, arr]) => arr.length >= 2)
    .map(([f, arr]) => ({ formula: f, name: hookFormulaName(f) || f, n: arr.length, avg: arr.reduce((a, b) => a + b, 0) / arr.length }))
    .sort((a, b) => b.avg - a.avg);

  // Retención medida: mejores y peores
  const withRetention = posts.filter(p => inFormat(p) && retentionOf(p) != null && postHookText(p))
    .map(p => ({ hook: postHookText(p), ret: retentionOf(p), dur: metricsOf(p).durationSec }))
    .sort((a, b) => b.ret - a.ret);

  // 2) Decisiones de calidad de Gemini (posts revisados, publicados o descartados)
  const reviewed = posts.filter(p => inFormat(p) && p.quality && Number.isFinite(Number(p.quality.score)));
  const qualityAvg = reviewed.length ? Math.round(reviewed.reduce((a, p) => a + Number(p.quality.score), 0) / reviewed.length) : null;
  const problems = [];
  const strengths = [];
  const critSum = {};
  const critN = {};
  for (const p of reviewed) {
    for (const s of p.quality.problems || p.quality.issues || []) problems.push(s);
    for (const s of p.quality.strengths || []) strengths.push(s);
    for (const s of p.quality.weakestAreas || []) problems.push(`Área floja: ${s}`);
    const sc = p.quality.scores10 || {};
    for (const [k, v] of Object.entries(sc)) {
      if (k === 'overall' || !Number.isFinite(Number(v))) continue;
      critSum[k] = (critSum[k] || 0) + Number(v);
      critN[k] = (critN[k] || 0) + 1;
    }
  }
  for (const p of posts.filter(inFormat)) {
    const pe = p.premiumEvaluation;
    if (!pe) continue;
    for (const n of pe.notes || []) problems.push(n);
    for (const f of pe.failedCriteria || []) if (f?.criterion) problems.push(`Criterio flojo: ${CRITERIA_ES[f.criterion] || f.criterion}`);
  }
  const weakCriteria = Object.keys(critSum)
    .filter(k => critN[k] >= 3)
    .map(k => ({ key: k, label: CRITERIA_ES[k] || k, avg: critSum[k] / critN[k] }))
    .sort((a, b) => a.avg - b.avg)
    .slice(0, 2);

  // 3) Descartes y rechazos
  const discarded = posts.filter(p => inFormat(p) && p.status === 'discarded' && p.discardReason);
  const discardReasons = topCounts(discarded.map(p => p.discardReason), 3);
  const rejectedHooks = discarded.filter(p => !/^gemini/i.test(p.discardReason)).map(postHookText).filter(Boolean).slice(0, 3);
  const ownerApproved = posts.filter(p => inFormat(p) && p.approvedAt && p.approvedBy && p.approvedBy !== 'gemini').length;

  // 4) Registro de aprendizaje (eventos que no viven en los posts)
  const evts = (Array.isArray(events) ? events : []).filter(e => e && Date.parse(e.at || '') >= since && (!format || !e.format || e.format === format));
  for (const e of evts) {
    if (e.kind === 'quality' && Number(e.score) < 80) for (const r of e.reasons || []) problems.push(r);
    if (e.kind === 'rejected') for (const r of e.reasons || []) problems.push(`El dueño rechazó: ${r}`);
  }
  const evtRejected = evts.filter(e => e.kind === 'rejected' && e.hook).map(e => clip(e.hook, 90));
  const evtWins = evts.filter(e => (e.kind === 'approved' || (e.kind === 'quality' && Number(e.score) >= 85)) && e.hook).map(e => clip(e.hook, 90));

  const gi = client?.growthInsights && typeof client.growthInsights === 'object' ? client.growthInsights : null;
  return {
    measuredCount: measured.length,
    winners,
    losers,
    formatRanking,
    formulaRanking,
    bestRetention: withRetention.slice(0, 2),
    worstRetention: withRetention.length >= 4 ? withRetention.slice(-1) : [],
    reviewedCount: reviewed.length,
    qualityAvg,
    recurringProblems: topCounts(problems, 3),
    strengths: topCounts(strengths, 2),
    weakCriteria,
    discardReasons,
    rejectedHooks: [...new Set([...rejectedHooks, ...evtRejected])].slice(0, 3),
    praisedHooks: [...new Set(evtWins)].slice(0, 2),
    ownerApproved,
    growthRules: Array.isArray(gi?.rules) ? gi.rules.map(r => clip(r, 160)).filter(Boolean).slice(0, 4) : [],
    growthConfidence: gi?.confidence || '',
    growthBasedOn: Number(gi?.basedOnPosts) || 0
  };
}

const FORMAT_LABEL = { reel: 'reel', carrusel: 'carrusel', historia: 'historia', post: 'post' };

/** Texto listo para el prompt. Vacío si la cuenta todavía no tiene datos. */
export function formatLearningBlock(summary, { maxChars = 1500, title = 'LO QUE APRENDIMOS DE ESTA CUENTA' } = {}) {
  if (!summary) return '';
  const lines = [];
  for (const w of summary.winners || []) lines.push(`Rindió bien (IG real): «${w.hook}» (${FORMAT_LABEL[w.format] || w.format}${w.detail ? ` · ${w.detail}` : ''}). Repetí el MECANISMO (tipo de gancho, tema, formato), no la frase.`);
  for (const l of summary.losers || []) lines.push(`Rindió flojo: «${l.hook}»${l.detail ? ` (${l.detail})` : ''}. No repitas ese enfoque.`);
  if ((summary.formatRanking || []).length >= 2) {
    lines.push(`En esta cuenta rinde más: ${summary.formatRanking.map(f => `${FORMAT_LABEL[f.format] || f.format} (${f.n} medidos)`).join(' > ')}.`);
  }
  if ((summary.formulaRanking || []).length >= 2) {
    const fr = summary.formulaRanking;
    lines.push(`Tipo de gancho que más rinde en esta cuenta: ${fr.slice(0, 3).map(f => `«${f.name}» (${f.n} medidos)`).join(' > ')}. Usalo más; «${fr.at(-1).name}» es el que menos rinde.`);
  }
  for (const r of summary.bestRetention || []) lines.push(`Mejor retención medida: «${r.hook}» (${Math.round(r.ret * 100)}% visto${r.dur ? ` de ${Math.round(r.dur)} s` : ''}).`);
  for (const r of summary.worstRetention || []) lines.push(`Peor retención medida: «${r.hook}» (${Math.round(r.ret * 100)}% visto): la gente se fue antes; revisá gancho y ritmo de ese tipo de pieza.`);
  if (summary.reviewedCount >= 3 && summary.qualityAvg != null) lines.push(`Juez de calidad (Gemini): promedio ${summary.qualityAvg}/100 en ${summary.reviewedCount} piezas revisadas.`);
  for (const p of summary.recurringProblems || []) lines.push(`Falla que se repite${p.n > 1 ? ` (${p.n} veces)` : ''}: ${p.text}. Evitala desde el guion.`);
  if ((summary.weakCriteria || []).length) lines.push(`Criterios más flojos según Gemini: ${summary.weakCriteria.map(c => `${c.label} (${c.avg.toFixed(1)}/10)`).join(', ')}. Ponele foco extra.`);
  for (const s of summary.strengths || []) lines.push(`Fortaleza confirmada: ${s.text}`);
  for (const d of summary.discardReasons || []) lines.push(`Motivo de descarte${d.n > 1 ? ` (${d.n} veces)` : ''}: ${d.text}.`);
  if ((summary.rejectedHooks || []).length) lines.push(`Ideas rechazadas (no las vuelvas a proponer): ${summary.rejectedHooks.map(h => `«${h}»`).join(', ')}.`);
  if ((summary.praisedHooks || []).length) lines.push(`Ideas aprobadas con nota alta: ${summary.praisedHooks.map(h => `«${h}»`).join(', ')}.`);
  if ((summary.growthRules || []).length) {
    const conf = summary.growthConfidence ? `confianza ${summary.growthConfidence}${summary.growthBasedOn ? `, ${summary.growthBasedOn} posts` : ''}` : '';
    lines.push(`Reglas de crecimiento sacadas de métricas reales${conf ? ` (${conf})` : ''}: ${summary.growthRules.join(' | ')}`);
  }
  if (!lines.length) return '';
  let out = `${title} (datos reales medidos; usalos para decidir y NUNCA inventes cifras nuevas):\n- ${lines[0]}`;
  for (const line of lines.slice(1)) {
    if (out.length + line.length + 3 > maxChars) break;
    out += `\n- ${line}`;
  }
  return out;
}
