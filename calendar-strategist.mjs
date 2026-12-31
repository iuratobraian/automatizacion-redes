/**
 * calendar-strategist.mjs — Agente Estratega de Calendario y Programaciones (Sofía Mendoza)
 * ──────────────────────────────────────────────────────────────────────────────────────────
 * Maneja TODO el calendario de cada cuenta (Feed de fotos y carruseles, Reels e Historias):
 *   - Audita choques de horario, días sobrecargados, piezas sin fecha y temas repetidos.
 *   - NUNCA programa contenido movible o nuevo para el día actual (siempre desde mañana en adelante),
 *     salvo `fillTodayGaps`: repone huecos de hoy (por descartes) con piezas listas del final del banco.
 *   - Separa horarios para evitar encimamientos:
 *       · Entre Feed / Reel y otro Feed / Reel: ≥ 90 minutos.
 *       · Entre dos Historias: ≥ 90 minutos (≥ 45 min solo si el plan pide > 8 por día).
 *       · Entre una Historia y un Feed / Reel: ≥ 30 minutos.
 *   - Respeta siempre el cupo mensual contratado (posts/mes, reels/mes), el tope diario del régimen
 *     y las historias por día del plan.
 *   - Separa al máximo publicaciones con temas o títulos parecidos.
 *   - NUNCA elimina publicaciones ni modifica las ya publicadas o en curso.
 *   - Las piezas en `pending_approval` reciben horario ordenado pero conservan su estado (no auto-aprueba).
 */
import {
  regimeFor, monthlyQuota, slotKind, dayKey, isoAt, nextSlots, PRIME_HOURS
} from './publishing-regimes.mjs';
import { callFreeLlmApi } from './llm-router.mjs';
import { buildTrainedSystemPrompt } from './agency-ai-bible.mjs';

const DAY_MS = 86_400_000;
const MIN_FEED_REEL_GAP_MS = 90 * 60_000;
const MIN_STORY_GAP_MS = 90 * 60_000;
const MIN_STORY_TIGHT_GAP_MS = 45 * 60_000;
const MIN_CROSS_GAP_MS = 30 * 60_000;

export const SAFE_DAILY_CAPS = {
  maxFeedReel: 2, // Tope de seguridad: nunca más de 2 publicaciones de feed/reel por día
  maxStories: 4,  // Tope de seguridad: nunca más de 4 historias por día
  maxTotal: 6     // Tope de seguridad: nunca más de 6 publicaciones totales por día
};

// Rotación equilibrada de horarios (mañana, mediodía, tarde y noche ART) para probar alcance en distintas franjas
const STORY_ROTATION_SETS = [
  ['09:00', '12:00', '16:30', '20:30'],
  ['09:30', '13:45', '17:30', '21:30'],
  ['10:30', '14:30', '18:30', '21:45'],
  ['08:45', '11:45', '15:30', '19:45'],
  ['10:00', '13:15', '17:00', '20:45']
];

const FEED_ROTATION_HOURS = ['10:00', '12:30', '16:30', '19:00', '14:00', '18:00'];
const REEL_ROTATION_HOURS = ['19:30', '12:30', '21:00', '17:00', '13:30', '18:30'];

function hashSeed(str) {
  let h = 0;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

function reliableLearnedHours(client) {
  const gi = client?.growthInsights;
  if (!gi || !gi.confidence || gi.confidence === 'baja') return [];
  return (Array.isArray(gi.bestHours) ? gi.bestHours : [])
    .filter(h => /^([01]?\d|2[0-3]):[0-5]\d$/.test(String(h)))
    .map(h => String(h).padStart(5, '0'));
}

function rotateArray(arr, offset) {
  if (!arr.length) return [];
  const k = ((offset % arr.length) + arr.length) % arr.length;
  return [...arr.slice(k), ...arr.slice(0, k)];
}

/**
 * Plan diario rotativo por cuenta y día (orientado al crecimiento):
 *   - Varía la cantidad diaria dentro de límites seguros en lugar de repetir siempre el mismo número.
 *   - Rota horarios entre mañana, mediodía, tarde y noche para no estancar el alcance en una sola franja.
 *   - Prioriza `growthInsights.bestHours` cuando la cuenta ya tiene datos confiables (confianza media/alta).
 */
export function dailyGrowthPlanFor(day, client = {}) {
  const seed = hashSeed(client?.id || client?.igHandle || 'ks');
  const dayNum = Math.round(Date.parse(`${day}T12:00:00Z`) / DAY_MS);
  const wd = new Date(`${day}T12:00:00Z`).getUTCDay(); // 0=dom … 6=sáb
  const phase = (seed + dayNum) % 7;
  const isWeekend = wd === 0 || wd === 6;

  const r = regimeFor(client);
  const quota = monthlyQuota(client);
  const storyCap = storyCapFor(client);
  const learned = reliableLearnedHours(client);
  const hasHighVolume = (Number(quota.feed) || 0) >= 30 || (Number(quota.reel) || 0) >= 30 || r.id === 'agresivo';

  // Mix rotativo de formato del día (varía feed/reel y días más livianos)
  let feedTarget = 1;
  let reelTarget = 1;
  if (!hasHighVolume) {
    // Planes livianos/medianos: alterna feed y reel según el día
    feedTarget = phase % 2 === 0 ? 1 : 0;
    reelTarget = phase % 2 === 1 ? 1 : 0;
  }
  // Volumen alto = CONSTANCIA (pedido del dueño, 29-dic): todos los días 1 feed + 1 reel y las historias del plan,
  // también el fin de semana. Antes rotaba días de foco y olas de 2-4 historias y quedaban días sin reel.

  let storyTarget = storyCap;
  if (hasHighVolume) {
    // constante: las historias del plan, todos los días
  } else if (storyCap >= 4) {
    const storyWave = [4, 3, 2, 4, 3, 3, 2];
    storyTarget = Math.min(storyCap, isWeekend ? Math.min(storyWave[phase], 3) : storyWave[phase]);
  } else if (storyCap === 3) {
    storyTarget = [3, 2, 3, 2, 3, 2, 2][phase];
  }

  // Con volumen alto los horarios son fijos por cuenta (la audiencia aprende cuándo publicás); si no, rotan por día
  const rot = hasHighVolume ? seed : seed + dayNum;
  const storySet = STORY_ROTATION_SETS[rot % STORY_ROTATION_SETS.length];
  const feedHours = [...new Set([...learned, ...rotateArray(FEED_ROTATION_HOURS, rot), ...FEED_REEL_EXTRA_HOURS])];
  const reelHours = [...new Set([...learned, ...rotateArray(REEL_ROTATION_HOURS, rot), ...FEED_REEL_EXTRA_HOURS])];
  const storyHours = [...new Set([...storySet, ...STORY_CANDIDATE_HOURS])];

  return {
    day,
    weekday: wd,
    feedTarget,
    reelTarget,
    storyTarget,
    feedHours,
    reelHours,
    storyHours,
    usedLearnedHours: learned.length > 0
  };
}

export const CAL_VISIBLE_STATUSES = new Set(['published', 'publishing', 'scheduled', 'pending_publish', 'pending_approval']);
export const CAL_LOCKED_STATUSES = new Set(['published', 'publishing']);

const STORY_CANDIDATE_HOURS = [
  '08:30', '09:00', '09:30', '10:15', '10:45', '11:30', '12:00',
  '13:15', '13:45', '14:15', '15:00', '15:30', '16:15', '16:45',
  '17:30', '18:00', '18:30', '19:00', '19:45', '20:15', '20:45',
  '21:30', '22:00', '22:30'
];

const FEED_REEL_EXTRA_HOURS = [
  '09:30', '10:00', '11:30', '12:30', '14:00', '15:30', '16:30', '18:00', '19:00', '19:30', '21:00', '22:00'
];

const STOP_WORDS = new Set([
  'para', 'como', 'cuando', 'donde', 'porque', 'pero', 'sobre', 'entre', 'hasta',
  'desde', 'todos', 'todas', 'este', 'esta', 'estos', 'estas', 'that', 'with',
  'todo', 'toda', 'solo', 'mas', 'menos', 'sin', 'con', 'por', 'que', 'del',
  'las', 'los', 'una', 'uno', 'unos', 'unas', 'sus', 'tus', 'mis', 'nos', 'vos',
  'qui', 'muy', 'bien', 'mal', 'hoy', 'ayer', 'dia', 'dias', 'mes', 'ano',
  'aqui', 'ahi', 'cual', 'quien', 'nada', 'algo', 'otro', 'otra', 'otros', 'otras',
  'antes', 'despues', 'hacer', 'hace', 'haces', 'hago', 'puedo', 'puede', 'puedes',
  'tengo', 'tiene', 'tienen', 'debo', 'debe', 'siempre', 'nunca', 'mejor', 'peor',
  'real', 'reales', 'guia', 'mito', 'error', 'errores', 'clave', 'paso', 'marca',
  'cuenta', 'cuentas', 'negocio', 'contenido', 'marketing', 'trading', 'meta',
  'saber', 'ver', 'deja', 'dejar', 'evita', 'evitar', 'pierdo', 'pierdes', 'ganar',
  'no', 'si', 'te', 'se', 'me', 'le', 'lo', 'la', 'el', 'en', 'de', 'al', 'es', 'son',
  'un', 'mi', 'tu', 'su', 'ya', 'ni', 'o', 'u', 'y', 'a'
]);

const THEME_PATTERNS = [
  ['software_auto', /\b(software|herramienta|automatiz|integrac|api|crm|stack|plataforma)\b/],
  ['portafolio_marca', /\b(portafolio|identidad|tono|generico|casos reales|creativo|estilo)\b/],
  ['influencer_colab', /\b(influencer|colaboracion|audiencia|comunidad|grupos|toxica)\b/],
  ['metricas_reportes', /\b(metrica|grafico|informe|reporte|datos|likes|vanidad|alcance|conversion|roi|estadistica|kpi)\b/],
  ['campanas_ads', /\b(campana|anuncio|clic|trafico|oferta|demanda|post.?campana|inversion|timing|publicitar)\b/],
  ['copy_senales', /\b(copy\s*trading|senal|senales|replicar|curso|estafa|macro|noticia)\b/],
  ['stop_loss_riesgo', /\b(stop\s*loss|riesgo|capital|arriesgar|spread|broker|comision|oculta)\b/],
  ['fomo_emocion', /\b(fomo|miedo|frenetic|emocion|ansiedad|quemar|quemarse|ritmo|estudio|cansancio)\b/],
  ['journal_registro', /\b(journal|diario|registro|historial|seguimiento|aprendizaje)\b/],
  ['contratos_alcance', /\b(contrato|entregable|letra chica|firmar|alcance|proveedor|agencia|freelance)\b/],
  ['barato_precio', /\b(barato|barata|precio|costo|presupuesto|ahorrar|pagar|pagas|paga|cobra|car[oa])\b/],
  ['diy_improvisacion', /\b(improvis|diy|casero|prueba y error|solo|intentos|esfuerzo|basico|rapido|impulso)\b/],
  ['indicadores_tecnica', /\b(indicador|estrategia|setup|tecnic|entrada|salida)\b/],
  ['inversion_vs_trading', /\b(largo plazo|separar|mezcles|mezclar|10 dias|invertir vs|inversion)\b/]
];

function stripAccents(str) {
  return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function tokenizeTitle(text) {
  return stripAccents(text)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length >= 3 && !STOP_WORDS.has(w));
}

function postTimeMs(p) {
  const raw = p?.publishedAt || p?.scheduledAt;
  if (!raw) return NaN;
  return Date.parse(raw);
}

function addLocalDays(day, n) {
  const ts = Date.parse(`${day}T12:00:00Z`) + n * DAY_MS;
  return new Date(ts).toISOString().slice(0, 10);
}

function storyCapFor(client) {
  const q = monthlyQuota(client);
  const raw = Math.max(1, Number(q.storyPerDay || regimeFor(client).stories || 3));
  return Math.min(raw, SAFE_DAILY_CAPS.maxStories);
}

function pairMinGapMs(aKind, bKind, storyLimit = 8) {
  if (aKind !== 'story' && bKind !== 'story') return MIN_FEED_REEL_GAP_MS;
  if (aKind === 'story' && bKind === 'story') {
    return storyLimit > 8 ? MIN_STORY_TIGHT_GAP_MS : MIN_STORY_GAP_MS;
  }
  return MIN_CROSS_GAP_MS;
}

export function detectPostTheme(post) {
  const mainTitle = stripAccents(String(post?.title || ''));
  const slidesText = stripAccents((post?.carouselSlides || []).map(s => s?.headline || '').join(' '));
  const fullText = `${mainTitle} ${slidesText} ${stripAccents(post?.caption || '').slice(0, 240)}`;
  // 1) Priorizar el título principal de la pieza (más preciso que el cuerpo)
  for (const [theme, re] of THEME_PATTERNS) {
    if (mainTitle && re.test(mainTitle)) return theme;
  }
  // 2) Luego los titulares de las placas
  for (const [theme, re] of THEME_PATTERNS) {
    if (slidesText && re.test(slidesText)) return theme;
  }
  // 3) Finalmente el caption completo
  for (const [theme, re] of THEME_PATTERNS) {
    if (re.test(fullText)) return theme;
  }
  if (post?.carouselTheme) return String(post.carouselTheme);
  const tokens = tokenizeTitle(post?.title || post?.caption || '');
  if (tokens.length) return `kw_${tokens[0]}`;
  return 'general';
}

function titleSimilarity(a, b) {
  const ta = new Set(tokenizeTitle(`${a?.title || ''} ${(a?.carouselSlides?.[0]?.headline) || ''}`));
  const tb = new Set(tokenizeTitle(`${b?.title || ''} ${(b?.carouselSlides?.[0]?.headline) || ''}`));
  if (!ta.size || !tb.size) return 0;
  let common = 0;
  for (const w of ta) if (tb.has(w)) common++;
  return common / Math.min(ta.size, tb.size);
}

/**
 * Ordena una lista de publicaciones (carruseles, fotos o reels) maximizando la distancia
 * entre temas y títulos similares.
 */
export function orderCarouselsStrategically(posts = []) {
  const items = posts.map(p => ({
    post: p,
    theme: detectPostTheme(p),
    createdMs: Date.parse(p.createdAt || '') || 0
  }));

  const themeCounts = new Map();
  for (const it of items) {
    themeCounts.set(it.theme, (themeCounts.get(it.theme) || 0) + 1);
  }

  const ordered = [];
  const remaining = [...items];

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestScore = -Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const cand = remaining[i];
      const themeFreq = Math.min(themeCounts.get(cand.theme) || 1, 5);

      let minThemeDist = 999;
      let minSimDist = 999;
      let recentSimPenalty = 0;
      const lookback = Math.min(ordered.length, 8);
      for (let d = 1; d <= lookback; d++) {
        const prev = ordered[ordered.length - d];
        if (prev.theme === cand.theme && minThemeDist === 999) {
          minThemeDist = d;
        }
        const sim = titleSimilarity(prev.post, cand.post);
        if (sim >= 0.45) {
          if (minSimDist === 999) minSimDist = d;
          recentSimPenalty += (lookback + 1 - d) * sim * 18;
        }
      }

      const score =
        Math.min(minThemeDist, 10) * 20 +
        Math.min(minSimDist, 10) * 14 +
        themeFreq * 4 -
        recentSimPenalty;

      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    const picked = remaining.splice(bestIdx, 1)[0];
    themeCounts.set(picked.theme, Math.max(0, (themeCounts.get(picked.theme) || 1) - 1));
    ordered.push(picked);
  }

  return ordered;
}

function measureMinThemeGap(ordered = []) {
  let minGap = Infinity;
  let consecutiveSameTheme = 0;
  for (let i = 0; i < ordered.length; i++) {
    if (i > 0 && ordered[i].theme === ordered[i - 1].theme) consecutiveSameTheme++;
    for (let j = i + 1; j < ordered.length; j++) {
      if (ordered[i].theme === ordered[j].theme) {
        const gap = j - i;
        if (gap < minGap) minGap = gap;
        break;
      }
    }
  }
  return {
    minGap: minGap === Infinity ? ordered.length : minGap,
    consecutiveSameTheme
  };
}

/**
 * Audita el calendario activo de un cliente.
 * Ignora publicaciones descartadas, archivadas o borradas.
 */
export function auditClientCalendar(client = {}, { now = new Date() } = {}) {
  const r = regimeFor(client);
  const storyLimit = storyCapFor(client);
  const maxFeedReel = Math.min(Math.max(1, Number(r.maxFeedReel) || 2), SAFE_DAILY_CAPS.maxFeedReel);
  const posts = (Array.isArray(client?.posts) ? client.posts : [])
    .filter(p => p && CAL_VISIBLE_STATUSES.has(p.status));

  const byDay = {};
  const timed = [];
  const unscheduledActive = [];
  const futureFeedReel = [];

  for (const p of posts) {
    const k = slotKind(p);
    const ts = postTimeMs(p);
    const locked = CAL_LOCKED_STATUSES.has(p.status);
    if (!Number.isFinite(ts)) {
      if (!locked) {
        unscheduledActive.push({ id: p.id, type: p.type, kind: k, status: p.status, title: String(p.title || '').slice(0, 60) });
      }
      continue;
    }
    const d = dayKey(ts);
    if (!byDay[d]) byDay[d] = { feed: 0, reel: 0, story: 0, total: 0, movableCount: 0, feedReelMovable: 0, storyMovable: 0 };
    byDay[d][k]++;
    byDay[d].total++;
    if (!locked) {
      byDay[d].movableCount++;
      if (k === 'story') byDay[d].storyMovable++;
      else byDay[d].feedReelMovable++;
    }
    timed.push({ post: p, kind: k, ts, day: d, locked });
    if (!locked && k !== 'story') futureFeedReel.push({ post: p, kind: k, ts, theme: detectPostTheme(p) });
  }

  timed.sort((a, b) => a.ts - b.ts);
  const overlaps = [];
  const fixableOverlaps = [];
  for (let i = 0; i < timed.length; i++) {
    const a = timed[i];
    for (let j = i + 1; j < timed.length; j++) {
      const b = timed[j];
      const diffMs = b.ts - a.ts;
      if (diffMs > MIN_FEED_REEL_GAP_MS) break;
      const minGap = pairMinGapMs(a.kind, b.kind, storyLimit);
      if (diffMs < minGap) {
        const entry = {
          day: a.day,
          gapMinutes: Math.round(diffMs / 60_000),
          minRequiredMinutes: Math.round(minGap / 60_000),
          fixable: !(a.locked && b.locked),
          a: { id: a.post.id, kind: a.kind, status: a.post.status, at: new Date(a.ts).toISOString() },
          b: { id: b.post.id, kind: b.kind, status: b.post.status, at: new Date(b.ts).toISOString() }
        };
        overlaps.push(entry);
        if (entry.fixable) fixableOverlaps.push(entry);
      }
    }
  }

  const overloadedDays = [];
  const movableOverloadedDays = [];
  for (const [day, info] of Object.entries(byDay).sort()) {
    const feedReel = info.feed + info.reel;
    const tooManyFeedReel = feedReel > maxFeedReel;
    const tooManyStories = info.story > storyLimit;
    const tooManyTotal = info.total > SAFE_DAILY_CAPS.maxTotal;
    if (tooManyFeedReel || tooManyStories || tooManyTotal) {
      const fixable = (tooManyFeedReel && info.feedReelMovable > 0)
        || (tooManyStories && info.storyMovable > 0)
        || (tooManyTotal && info.movableCount > 0);
      const entry = {
        day,
        feed: info.feed,
        reel: info.reel,
        story: info.story,
        total: info.total,
        maxFeedReel,
        storyLimit,
        maxTotal: SAFE_DAILY_CAPS.maxTotal,
        fixable
      };
      overloadedDays.push(entry);
      if (fixable) movableOverloadedDays.push(entry);
    }
  }

  futureFeedReel.sort((a, b) => a.ts - b.ts);
  let consecutiveSameTheme = 0;
  for (let i = 1; i < futureFeedReel.length; i++) {
    if (futureFeedReel[i].theme && futureFeedReel[i].theme === futureFeedReel[i - 1].theme) {
      consecutiveSameTheme++;
    }
  }

  const today = dayKey(now);
  const todayInfo = byDay[today] || { feed: 0, reel: 0, story: 0, total: 0, movableCount: 0 };

  return {
    regime: r.id,
    maxFeedReel,
    storyLimit,
    totalVisible: posts.length,
    today,
    todayCount: todayInfo.total,
    todayMovable: todayInfo.movableCount,
    overlaps,
    fixableOverlaps,
    overloadedDays,
    movableOverloadedDays,
    unscheduledActive,
    consecutiveSameTheme,
    byDay,
    needsOptimization: fixableOverlaps.length > 0 || movableOverloadedDays.length > 0 || unscheduledActive.length > 0
  };
}

function isSlotSafe(ts, kind, placed, storyLimit) {
  for (const item of placed) {
    const minGap = pairMinGapMs(kind, item.kind, storyLimit);
    if (Math.abs(ts - item.ts) < minGap) return false;
  }
  return true;
}

function pickSafeFeedReelSlot({ virtualClient, kind, candidateQueue, placed, countsByDay, startDay, maxFeedReel, storyLimit, nowMs, usedByMonth }) {
  const quota = monthlyQuota(virtualClient);
  const monthlyCap = quota[kind] ? Number(quota[kind]) : 0;

  // 1) Consumir primero los horarios óptimos precalculados que coinciden con el ritmo rotativo del día
  const leftoverCandidates = [];
  while (candidateQueue.length > 0) {
    const iso = candidateQueue.shift();
    const ts = Date.parse(iso);
    if (!Number.isFinite(ts)) continue;
    const d = dayKey(ts);
    if (d < startDay) continue;
    const ym = d.slice(0, 7);
    if (monthlyCap > 0 && (usedByMonth.get(ym) || 0) >= monthlyCap) continue;
    const dc = countsByDay.get(d) || { feed: 0, reel: 0, story: 0 };
    if (dc[kind] >= 1) continue;
    if (dc.feed + dc.reel >= maxFeedReel) continue;
    if (dc.feed + dc.reel + dc.story >= SAFE_DAILY_CAPS.maxTotal) continue;
    const plan = dailyGrowthPlanFor(d, virtualClient);
    const targetForKind = kind === 'reel' ? plan.reelTarget : plan.feedTarget;
    if (dc[kind] >= targetForKind) {
      leftoverCandidates.push(iso);
      continue;
    }
    // Intentar usar el horario rotado de ese día (mañana, mediodía, tarde o noche)
    const rotatedHours = kind === 'reel' ? plan.reelHours : plan.feedHours;
    let picked = null;
    for (const h of rotatedHours.slice(0, 4)) {
      const rIso = isoAt(d, h);
      const rTs = Date.parse(rIso);
      if (Number.isFinite(rTs) && rTs >= nowMs && isSlotSafe(rTs, kind, placed, storyLimit)) {
        picked = rIso;
        break;
      }
    }
    if (picked) return picked;
    if (isSlotSafe(ts, kind, placed, storyLimit)) return iso;
  }

  // 2) Pasada rotativa día por día (respetando el mix diario y rotando franjas horarias)
  for (let offset = 0; offset < 420; offset++) {
    const d = addLocalDays(startDay, offset);
    const ym = d.slice(0, 7);
    if (monthlyCap > 0 && (usedByMonth.get(ym) || 0) >= monthlyCap) continue;
    const dc = countsByDay.get(d) || { feed: 0, reel: 0, story: 0 };
    if (dc[kind] >= 1) continue;
    if (dc.feed + dc.reel >= maxFeedReel) continue;
    if (dc.feed + dc.reel + dc.story >= SAFE_DAILY_CAPS.maxTotal) continue;
    const plan = dailyGrowthPlanFor(d, virtualClient);
    const targetForKind = kind === 'reel' ? plan.reelTarget : plan.feedTarget;
    if (dc[kind] >= targetForKind) continue;
    const rotatedHours = kind === 'reel' ? plan.reelHours : plan.feedHours;
    for (const h of rotatedHours) {
      const iso = isoAt(d, h);
      const ts = Date.parse(iso);
      if (!Number.isFinite(ts) || ts < nowMs) continue;
      if (!isSlotSafe(ts, kind, placed, storyLimit)) continue;
      return iso;
    }
  }

  // 3) Respaldo suave: si aún quedan piezas sin ubicar, usar cualquier día seguro con cupo disponible
  for (const iso of leftoverCandidates) {
    const ts = Date.parse(iso);
    if (!Number.isFinite(ts)) continue;
    const d = dayKey(ts);
    const ym = d.slice(0, 7);
    if (monthlyCap > 0 && (usedByMonth.get(ym) || 0) >= monthlyCap) continue;
    const dc = countsByDay.get(d) || { feed: 0, reel: 0, story: 0 };
    if (dc[kind] >= 1 || dc.feed + dc.reel >= maxFeedReel || dc.feed + dc.reel + dc.story >= SAFE_DAILY_CAPS.maxTotal) continue;
    if (isSlotSafe(ts, kind, placed, storyLimit)) return iso;
  }
  for (let offset = 0; offset < 420; offset++) {
    const d = addLocalDays(startDay, offset);
    const ym = d.slice(0, 7);
    if (monthlyCap > 0 && (usedByMonth.get(ym) || 0) >= monthlyCap) continue;
    const dc = countsByDay.get(d) || { feed: 0, reel: 0, story: 0 };
    if (dc[kind] >= 1 || dc.feed + dc.reel >= maxFeedReel || dc.feed + dc.reel + dc.story >= SAFE_DAILY_CAPS.maxTotal) continue;
    const plan = dailyGrowthPlanFor(d, virtualClient);
    const rotatedHours = kind === 'reel' ? plan.reelHours : plan.feedHours;
    for (const h of rotatedHours) {
      const iso = isoAt(d, h);
      const ts = Date.parse(iso);
      if (!Number.isFinite(ts) || ts < nowMs) continue;
      if (!isSlotSafe(ts, kind, placed, storyLimit)) continue;
      return iso;
    }
  }
  return null;
}

function pickSafeStorySlot({ client, placed, countsByDay, startDay, storyLimit, nowMs }) {
  const sameGap = storyLimit > 8 ? MIN_STORY_TIGHT_GAP_MS : MIN_STORY_GAP_MS;

  // 1) Pasada rotativa: respeta el objetivo variable del día (2, 3 o 4) y el set horario rotado (mañana a noche)
  for (let offset = 0; offset < 420; offset++) {
    const d = addLocalDays(startDay, offset);
    const dc = countsByDay.get(d) || { feed: 0, reel: 0, story: 0 };
    const plan = dailyGrowthPlanFor(d, client);
    if (dc.story >= plan.storyTarget) continue;
    if (dc.story >= storyLimit) continue;
    if (dc.feed + dc.reel + dc.story >= SAFE_DAILY_CAPS.maxTotal) continue;

    for (const h of plan.storyHours) {
      const iso = isoAt(d, h);
      const ts = Date.parse(iso);
      if (!Number.isFinite(ts) || ts < nowMs) continue;
      let ok = true;
      for (const item of placed) {
        const minGap = item.kind === 'story' ? sameGap : MIN_CROSS_GAP_MS;
        if (Math.abs(ts - item.ts) < minGap) { ok = false; break; }
      }
      if (ok) return iso;
    }
  }

  // 2) Respaldo suave si quedaron historias sin lugar
  for (let offset = 0; offset < 420; offset++) {
    const d = addLocalDays(startDay, offset);
    const dc = countsByDay.get(d) || { feed: 0, reel: 0, story: 0 };
    if (dc.story >= storyLimit) continue;
    if (dc.feed + dc.reel + dc.story >= SAFE_DAILY_CAPS.maxTotal) continue;
    const plan = dailyGrowthPlanFor(d, client);
    for (const h of plan.storyHours) {
      const iso = isoAt(d, h);
      const ts = Date.parse(iso);
      if (!Number.isFinite(ts) || ts < nowMs) continue;
      let ok = true;
      for (const item of placed) {
        const minGap = item.kind === 'story' ? sameGap : MIN_CROSS_GAP_MS;
        if (Math.abs(ts - item.ts) < minGap) { ok = false; break; }
      }
      if (ok) return iso;
    }
  }
  return null;
}

/**
 * Reorganiza TODO el calendario de un cliente (Feed, Carruseles, Reels e Historias):
 * - NUNCA elimina ni modifica publicaciones ya publicadas o en curso.
 * - NUNCA programa piezas movibles para el día actual (siempre desde mañana si `startTomorrow` es true).
 * - Respeta cupo mensual, tope diario, historias por día y separación mínima sin choques.
 * - Preserva el estado `pending_approval` si `preserveStatus` es true (no aprueba sin OK).
 */
export function optimizeClientCalendar(client, {
  now = new Date(),
  apply = true,
  includePendingApproval = true,
  preserveStatus = true,
  onlyCarousels = false,
  startTomorrow = true
} = {}) {
  const nowDate = now instanceof Date ? now : new Date(now);
  const nowMs = nowDate.getTime();
  const today = dayKey(nowMs);
  const startDay = startTomorrow ? addLocalDays(today, 1) : today;
  const effectiveNowMs = startTomorrow
    ? Math.max(nowMs, Date.parse(`${startDay}T00:00:00-03:00`))
    : nowMs;

  const r = regimeFor(client);
  const maxFeedReel = Math.min(Math.max(1, Number(r.maxFeedReel) || 2), SAFE_DAILY_CAPS.maxFeedReel);
  const storyLimit = storyCapFor(client);
  const posts = Array.isArray(client?.posts) ? client.posts : [];

  const auditBefore = auditClientCalendar(client, { now: nowDate });

  const isMovable = (p) => {
    if (!p || !CAL_VISIBLE_STATUSES.has(p.status)) return false;
    if (CAL_LOCKED_STATUSES.has(p.status)) return false;
    if (!includePendingApproval && p.status === 'pending_approval') return false;
    if (onlyCarousels && p.type !== 'carousel') return false;
    // Lo que ya está programado para HOY se queda en hoy: si se reordena desde mañana, el día actual quedaba vacío
    if (startTomorrow && p.scheduledAt && dayKey(Date.parse(p.scheduledAt)) === today) return false;
    return true;
  };

  const lockedPosts = [];
  const movableFeed = [];
  const movableReels = [];
  const movableStories = [];

  for (const p of posts) {
    if (!p || !CAL_VISIBLE_STATUSES.has(p.status)) continue;
    if (isMovable(p)) {
      const k = slotKind(p);
      if (k === 'story') movableStories.push(p);
      else if (k === 'reel') movableReels.push(p);
      else movableFeed.push(p);
    } else {
      lockedPosts.push(p);
    }
  }

  const totalMovable = movableFeed.length + movableReels.length + movableStories.length;
  if (!totalMovable) {
    return {
      ok: true,
      clientId: client?.id,
      handle: client?.igHandle || '',
      totalMoved: 0,
      newlyScheduled: 0,
      byKind: { feed: 0, reel: 0, story: 0 },
      themeCount: 0,
      themes: {},
      minThemeGapDays: 0,
      consecutiveSameTheme: 0,
      overlapsBefore: auditBefore.overlaps.length,
      overlapsAfter: auditBefore.overlaps.length,
      overloadedDaysBefore: auditBefore.overloadedDays.length,
      overloadedDaysAfter: auditBefore.overloadedDays.length,
      auditBefore,
      auditAfter: auditBefore,
      summary: 'No hay publicaciones pendientes o programadas para organizar.',
      schedule: []
    };
  }

  // Estado virtual con lo ya bloqueado (publicadas, en curso y cualquier pieza no movible)
  const placed = [];
  const countsByDay = new Map();
  const usedByKindMonth = { feed: new Map(), reel: new Map(), story: new Map() };
  const virtualPosts = [];

  const registerPlaced = (post, kind, iso) => {
    const ts = Date.parse(iso);
    if (!Number.isFinite(ts)) return;
    const d = dayKey(ts);
    const ym = d.slice(0, 7);
    placed.push({ id: post.id, kind, ts, day: d });
    const dc = countsByDay.get(d) || { feed: 0, reel: 0, story: 0 };
    dc[kind]++;
    countsByDay.set(d, dc);
    usedByKindMonth[kind].set(ym, (usedByKindMonth[kind].get(ym) || 0) + 1);
    virtualPosts.push({
      ...post,
      scheduledAt: iso,
      publishedAt: CAL_LOCKED_STATUSES.has(post.status) ? (post.publishedAt || iso) : post.publishedAt,
      status: CAL_LOCKED_STATUSES.has(post.status) ? post.status : (post.status === 'pending_approval' ? 'pending_approval' : 'scheduled')
    });
  };

  for (const p of lockedPosts) {
    const raw = p.publishedAt || p.scheduledAt;
    const ts = Date.parse(raw || '');
    if (Number.isFinite(ts)) registerPlaced(p, slotKind(p), new Date(ts).toISOString());
    else virtualPosts.push(p);
  }

  // Orden estratégico de temas para feed y reels; orden cronológico para historias
  const orderedFeed = orderCarouselsStrategically(movableFeed);
  const orderedReels = orderCarouselsStrategically(movableReels);
  const orderedStories = movableStories
    .slice()
    .sort((a, b) => (postTimeMs(a) || 0) - (postTimeMs(b) || 0) || (Date.parse(a.createdAt || '') || 0) - (Date.parse(b.createdAt || '') || 0))
    .map(p => ({ post: p, theme: detectPostTheme(p) }));

  const virtualClient = { ...client, posts: virtualPosts };
  const schedule = [];
  const themes = {};
  const byKind = { feed: 0, reel: 0, story: 0 };
  let newlyScheduled = 0;

  const assignPost = (item, kind, iso) => {
    const p = item.post;
    const prevDate = p.scheduledAt || null;
    const prevStatus = p.status;
    if (!prevDate || prevStatus === 'pending_approval') newlyScheduled++;

    const nextStatus = (preserveStatus && prevStatus === 'pending_approval')
      ? 'pending_approval'
      : 'scheduled';

    if (kind !== 'story') themes[item.theme] = (themes[item.theme] || 0) + 1;
    byKind[kind]++;

    schedule.push({
      postId: p.id,
      kind,
      type: p.type,
      title: String(p.title || '').slice(0, 80),
      theme: item.theme,
      previousDate: prevDate,
      previousStatus: prevStatus,
      nextStatus,
      scheduledAt: iso
    });

    registerPlaced(p, kind, iso);

    if (apply) {
      p.scheduledAt = iso;
      p.status = nextStatus;
      if (nextStatus === 'scheduled') {
        if (p.autoPublish === undefined) p.autoPublish = true;
        if (!p.approvedAt) p.approvedAt = nowDate.toISOString();
      }
      if (p.type === 'carousel') p.carouselTheme = item.theme;
      p.calendarOrganizedBy = 'calendar-strategist';
      p.calendarOrganizedAt = nowDate.toISOString();
    }
  };

  // 1) Feed (carruseles y fotos) — precalcular lote de horarios óptimos (usando horarios aprendidos si son confiables)
  const learnedHours = reliableLearnedHours(client);
  const feedQueue = orderedFeed.length
    ? nextSlots(virtualClient, 'feed', orderedFeed.length + 12, { now: effectiveNowMs, maxDays: 366, startTomorrow: false, hoursOverride: learnedHours })
    : [];
  for (const item of orderedFeed) {
    const iso = pickSafeFeedReelSlot({
      virtualClient, kind: 'feed', candidateQueue: feedQueue, placed, countsByDay, startDay, maxFeedReel, storyLimit, nowMs: effectiveNowMs, usedByMonth: usedByKindMonth.feed
    });
    if (iso) assignPost(item, 'feed', iso);
  }

  // 2) Reels — precalcular lote de horarios óptimos tomando ya en cuenta el feed asignado
  const reelQueue = orderedReels.length
    ? nextSlots(virtualClient, 'reel', orderedReels.length + 12, { now: effectiveNowMs, maxDays: 366, startTomorrow: false, hoursOverride: learnedHours })
    : [];
  for (const item of orderedReels) {
    const iso = pickSafeFeedReelSlot({
      virtualClient, kind: 'reel', candidateQueue: reelQueue, placed, countsByDay, startDay, maxFeedReel, storyLimit, nowMs: effectiveNowMs, usedByMonth: usedByKindMonth.reel
    });
    if (iso) assignPost(item, 'reel', iso);
  }

  // 3) Historias (al final, acomodándose sin chocar con ningún feed ni reel)
  for (const item of orderedStories) {
    const iso = pickSafeStorySlot({
      client, placed, countsByDay, startDay, storyLimit, nowMs: effectiveNowMs
    });
    if (iso) assignPost(item, 'story', iso);
  }

  const auditAfter = apply
    ? auditClientCalendar(client, { now: nowDate })
    : auditClientCalendar({ ...client, posts: virtualPosts }, { now: nowDate });

  const gap = measureMinThemeGap([...orderedFeed, ...orderedReels]);
  const sortedDates = schedule.map(s => s.scheduledAt).filter(Boolean).sort();
  const firstDay = sortedDates[0]?.slice(0, 10) || '';
  const lastDay = sortedDates[sortedDates.length - 1]?.slice(0, 10) || '';
  const themeCount = Object.keys(themes).length;

  const summaryParts = [];
  if (byKind.feed) summaryParts.push(`${byKind.feed} de feed/carrusel`);
  if (byKind.reel) summaryParts.push(`${byKind.reel} reel(s)`);
  if (byKind.story) summaryParts.push(`${byKind.story} historia(s)`);

  const ovText = auditBefore.overlaps.length > 0
    ? `Superposiciones: ${auditBefore.overlaps.length} → ${auditAfter.overlaps.length}.`
    : 'Sin superposiciones.';

  const ovDayText = auditBefore.overloadedDays.length > 0
    ? ` Días sobrecargados: ${auditBefore.overloadedDays.length} → ${auditAfter.overloadedDays.length}.`
    : '';

  return {
    ok: true,
    clientId: client?.id,
    handle: client?.igHandle || '',
    totalMoved: schedule.length,
    newlyScheduled,
    byKind,
    themeCount,
    themes,
    minThemeGapDays: gap.minGap,
    consecutiveSameTheme: gap.consecutiveSameTheme,
    overlapsBefore: auditBefore.overlaps.length,
    overlapsAfter: auditAfter.overlaps.length,
    overloadedDaysBefore: auditBefore.overloadedDays.length,
    overloadedDaysAfter: auditAfter.overloadedDays.length,
    dateRange: { from: firstDay, to: lastDay },
    auditBefore,
    auditAfter,
    summary: `Calendario ordenado de forma rotativa: ${summaryParts.join(', ')}${firstDay ? ` desde el ${firstDay} al ${lastDay}` : ''} (alternando franjas de mañana, mediodía, tarde y noche, sin cargar hoy). ${ovText}${ovDayText}`,
    schedule
  };
}

/**
 * Audita y optimiza los calendarios de todos los clientes activos de la base.
 */
/**
 * Relleno de huecos del DÍA ACTUAL (excepción acotada a la regla "nunca hoy"):
 * cuando el control de calidad descarta piezas de hoy, el día queda vacío y el estratega no lo repone.
 * Esto trae piezas YA LISTAS (status 'scheduled', con medio, autoPublish no apagado) desde el final del banco
 * (la fecha más lejana, nunca de mañana) a los horarios de hoy que siguen libres, con margen de `leadMs`
 * y respetando el plan del día, los topes seguros y la separación mínima. No toca publicadas ni pendientes de OK.
 */
export function fillTodayGaps(client, { now = new Date(), leadMs = 45 * 60_000, apply = true } = {}) {
  const nowMs = new Date(now).getTime();
  const today = dayKey(nowMs);
  const tomorrow = addLocalDays(today, 1);
  const plan = dailyGrowthPlanFor(today, client);
  const storyLimit = storyCapFor(client);
  const posts = Array.isArray(client?.posts) ? client.posts : [];
  const ACTIVE_TODAY = new Set(['scheduled', 'pending_publish', 'publishing', 'published', 'pending_approval']);

  const placed = [];
  const count = { feed: 0, reel: 0, story: 0 };
  for (const p of posts) {
    if (!p || !ACTIVE_TODAY.has(p.status)) continue;
    const ts = postTimeMs(p);
    if (!Number.isFinite(ts) || dayKey(ts) !== today) continue;
    const k = slotKind(p);
    count[k]++;
    placed.push({ kind: k, ts });
  }

  const target = {
    feed: Math.min(plan.feedTarget, SAFE_DAILY_CAPS.maxFeedReel),
    reel: Math.min(plan.reelTarget, SAFE_DAILY_CAPS.maxFeedReel),
    story: Math.min(plan.storyTarget, SAFE_DAILY_CAPS.maxStories)
  };
  const hasMedia = (p) => !!(p.mediaUrl || p.localFilePath || (Array.isArray(p.mediaUrls) && p.mediaUrls.length));
  const donorsFor = (kind) => posts
    .filter(p => p && p.status === 'scheduled' && p.autoPublish !== false && slotKind(p) === kind && hasMedia(p)
      && Number.isFinite(Date.parse(p.scheduledAt || '')) && dayKey(Date.parse(p.scheduledAt)) > tomorrow)
    .sort((a, b) => Date.parse(b.scheduledAt) - Date.parse(a.scheduledAt));

  const moved = [];
  const minStart = nowMs + leadMs;
  for (const kind of ['reel', 'feed', 'story']) {
    let missing = target[kind] - count[kind];
    if (missing <= 0) continue;
    const donors = donorsFor(kind);
    const hours = kind === 'reel' ? plan.reelHours : kind === 'feed' ? plan.feedHours : plan.storyHours;
    const slots = [...new Set(hours)].map(h => Date.parse(isoAt(today, h))).filter(ts => ts >= minStart).sort((a, b) => a - b);
    for (const ts of slots) {
      if (missing <= 0 || !donors.length) break;
      if (placed.length >= SAFE_DAILY_CAPS.maxTotal) break;
      const free = placed.every(o => Math.abs(o.ts - ts) >= pairMinGapMs(kind, o.kind, storyLimit));
      if (!free) continue;
      const donor = donors.shift();
      const iso = new Date(ts).toISOString();
      moved.push({ id: donor.id, kind, from: donor.scheduledAt, to: iso });
      if (apply) {
        donor.scheduledAt = iso;
        donor.calendarOrganizedBy = 'calendar-strategist:relleno-hoy';
        donor.calendarOrganizedAt = new Date(nowMs).toISOString();
      }
      placed.push({ kind, ts });
      count[kind]++;
      missing--;
    }
  }
  return { clientId: client?.id, today, target, count, moved };
}

export function optimizeAllClientsCalendars(db, { now = new Date(), apply = true, onlyIfNeeded = true } = {}) {
  const results = [];
  let totalMoved = 0;
  let clientsChanged = 0;
  for (const client of db?.clients || []) {
    if (!client || client.archived || ['inactive', 'cancelled', 'paused', 'archived'].includes(String(client.status || '').toLowerCase())) {
      continue;
    }
    if (onlyIfNeeded) {
      const audit = auditClientCalendar(client, { now });
      if (!audit.needsOptimization) {
        results.push({ clientId: client.id, handle: client.igHandle || '', skipped: true, totalMoved: 0, audit });
        continue;
      }
    }
    const report = optimizeClientCalendar(client, { now, apply });
    results.push(report);
    if (report.totalMoved > 0) {
      totalMoved += report.totalMoved;
      clientsChanged++;
    }
  }
  return {
    ok: true,
    clientsChecked: results.length,
    clientsChanged,
    totalMoved,
    results
  };
}

/**
 * Revisión opcional con IA entrenada (Sofía Mendoza · calendar_strategist) para redactar
 * una recomendación corta sobre el calendario. Nunca bloquea ni falla la organización.
 */
export async function reviewCalendarWithAI(client, report, { fetchImpl = fetch } = {}) {
  try {
    const systemPrompt = buildTrainedSystemPrompt('calendar_strategist', {
      client,
      niche: client?.niche || '',
      format: 'calendario'
    });
    const res = await callFreeLlmApi({
      systemPrompt,
      userPrompt: `Acabás de organizar el calendario de @${client?.igHandle || client?.businessName || 'cliente'}.\nResumen: ${report.summary}\nSuperposiciones antes/después: ${report.overlapsBefore} → ${report.overlapsAfter}.\nDías sobrecargados antes/después: ${report.overloadedDaysBefore} → ${report.overloadedDaysAfter}.\nDistribución: ${JSON.stringify(report.byKind)}.\nEscribí en máximo 2 frases claras y simples para la dueña de la agencia qué mejoraste y una recomendación breve para la semana.`,
      temperature: 0.3,
      maxTokens: 200,
      profile: 'fast',
      fetchImpl
    });
    return { ok: true, advice: String(res?.text || res || '').trim().slice(0, 400), engine: res?.model || 'freellmapi' };
  } catch (err) {
    return { ok: false, advice: '', error: err?.message || 'IA no disponible' };
  }
}
