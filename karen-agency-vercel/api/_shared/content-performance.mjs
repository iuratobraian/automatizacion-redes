/**
 * content-performance.mjs — Qué contenido le funciona a cada cliente, con los números oficiales de Meta.
 * ─────────────────────────────────────────────────────────────
 * Lógica compartida (puente local y Vercel). Solo lee el objeto del cliente: no escribe nada.
 *
 * Toma las publicaciones con métricas de la API de Meta (alcance, guardados, compartidos, retención)
 * y las compara con lo normal de ESA cuenta (la mediana), no con números ideales. Agrupa por tipo A–G
 * de la Biblia, pilar, formato y arquetipo, y solo da un veredicto cuando hay al menos 3 publicaciones.
 * No inventa: si faltan datos, lo dice.
 */
import { CONTENT_TYPES_KS } from './studio-ks-bible.mjs';

const DAY = 86_400_000;
const MIN_SAMPLE = 3;
const GOOD = 1.2;
const WEAK = 0.8;

const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const round = (v, d = 2) => (v === null ? null : Math.round(v * 10 ** d) / 10 ** d);
const pct = v => (v === null ? null : round(v * 100, 2));
const typeLabel = code => CONTENT_TYPES_KS.find(t => t.code === code)?.label || 'Sin tipo A–G';

function median(values) {
  const v = values.filter(x => x !== null && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}
const mean = values => {
  const v = values.filter(x => x !== null && Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

/** Código A–G de una publicación ('' si no tiene). Acepta 'C', 'C · Mitos…' o el id ('mitos-realidades'). */
export function contentTypeCodeOf(post) {
  const raw = String(post?.contentType || post?.contentTypeCode || '').trim();
  if (!raw) return '';
  const first = raw[0].toUpperCase();
  if (/^[A-G](?![a-z])/i.test(raw) && CONTENT_TYPES_KS.some(t => t.code === first)) return first;
  return CONTENT_TYPES_KS.find(t => t.id === raw.toLowerCase())?.code || '';
}

const reelOf = (post, reels) => reels.find(x => (post.producedReelId && x.id === post.producedReelId) || (x.postId && x.postId === post.id));

function hookOf(post, reels) {
  if (post.hook) return String(post.hook);
  const r = reelOf(post, reels);
  if (r?.hook) return String(r.hook);
  // producedReels se recorta a 120: en los reels de la Fábrica el título ES el gancho (sin el nombre automático)
  const title = String(post.title || '').trim();
  return /Fábrica/i.test(String(post.createdByAgent || '')) && title && !/^(Reel|Historia)\b/i.test(title) ? title : '';
}

/** Frases que dijo el avatar/clon en el reel, en orden (la primera es la apertura). */
function avatarPhrasesOf(post, reels) {
  const list = Array.isArray(post.avatarPhrases) ? post.avatarPhrases : reelOf(post, reels)?.avatarPhrases;
  return Array.isArray(list) ? list.map(s => String(s || '').trim()).filter(Boolean) : [];
}

/**
 * Lee la cabecera X-Avatar-Phrases que manda la Fábrica (JSON de textos, codificado). Entrada de afuera:
 * solo textos, hasta 6 frases de 140 caracteres. Cualquier otra cosa → [].
 */
export function parseAvatarPhrasesHeader(raw) {
  if (!raw) return [];
  try { return cleanAvatarPhrases(JSON.parse(decodeURIComponent(String(raw)))); } catch { return []; }
}

/** Lista de frases del avatar validada: solo textos, sin repetir, hasta 6 de 140 caracteres. */
export function cleanAvatarPhrases(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const s of list) {
    const t = typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, 140) : '';
    if (t && !out.includes(t)) out.push(t);
    if (out.length >= 6) break;
  }
  return out;
}

/**
 * Estilo del gancho, para comparar retención entre estilos (cada gancho es único; los estilos se repiten).
 * Se toma el primero que aplica, en este orden.
 */
export function hookStyleOf(hook = '') {
  const h = String(hook || '').toLowerCase();
  if (!h.trim()) return '';
  if (/\b(error|errores|equivoc|mito|nadie te|no hagas|dej[aá] de|nunca|evit[aá])/.test(h)) return 'error o mito';
  if (/[¿?]/.test(h)) return 'pregunta';
  if (/\d|\b(dos|tres|cuatro|cinco|seis|siete|diez)\b/.test(h)) return 'número o lista';
  if (/\b(imagin[aá]|me pas[oó]|una clienta|un cliente|cuando yo|historia)/.test(h)) return 'historia o escena';
  if (/\b(no es|en vez de|en lugar de|vs\.?|antes y despu[eé]s|mientras)\b/.test(h)) return 'contraste';
  return 'afirmación';
}

/**
 * Qué ganchos retienen más. Solo reels con tiempo de reproducción de Meta. Con al menos 3 de duración conocida se
 * compara el % visto (tiempo promedio ÷ duración), que no premia a los reels largos; si no, los segundos.
 * Cada gancho es único: se rankean los reels y se agrupan por estilo de gancho y por frase de apertura del avatar
 * (esas sí se repiten). Veredicto solo con 3 o más reels por grupo.
 */
function buildHookRetention(rows, limit = 5) {
  const reels = rows.filter(r => r.type === 'reel' && r.avgWatchSec > 0);
  const withPct = reels.filter(r => r.durationSec > 0);
  const usePct = withPct.length >= MIN_SAMPLE;
  const list = (usePct ? withPct : reels).map(r => ({ ...r, value: usePct ? Math.min(1, r.avgWatchSec / r.durationSec) : r.avgWatchSec }));
  const base = median(list.map(r => r.value));
  for (const r of list) r.retentionIndex = base > 0 ? round(r.value / base) : null;
  const slim = r => ({
    id: r.id, hook: r.hook, hookStyle: r.hookStyle, avatarOpener: r.avatarOpener, avatarPhrases: r.avatarPhrases,
    avgWatchSec: r.avgWatchSec, durationSec: r.durationSec,
    watchedPct: r.durationSec > 0 ? pct(Math.min(1, r.avgWatchSec / r.durationSec)) : null,
    retentionIndex: r.retentionIndex, url: r.url, date: r.date
  });
  const groupBy = keyFn => {
    const map = new Map();
    for (const r of list) {
      const k = keyFn(r);
      if (!k) continue;
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(r);
    }
    return [...map.entries()].map(([key, g]) => {
      const index = round(mean(g.map(r => r.retentionIndex)));
      return {
        key, n: g.length, retentionIndex: index,
        verdict: g.length < MIN_SAMPLE ? 'pocos_datos' : index >= GOOD ? 'funciona' : index <= WEAK ? 'flojo' : 'normal',
        avgWatchSec: round(mean(g.map(r => r.avgWatchSec)), 1),
        watchedPct: usePct ? pct(mean(g.map(r => r.value))) : null
      };
    }).sort((a, b) => (b.retentionIndex ?? -1) - (a.retentionIndex ?? -1) || b.n - a.n);
  };
  const ranked = list.filter(r => r.hook || r.avatarOpener).sort((a, b) => b.value - a.value);
  const byHookStyle = groupBy(r => r.hookStyle);
  const byAvatarOpener = groupBy(r => r.avatarOpener);
  const x = v => String(v).replace('.', ',');
  const insights = [];
  const style = byHookStyle.find(g => g.verdict === 'funciona');
  if (style) insights.push(`Los ganchos de estilo «${style.key}» retienen ${x(style.retentionIndex)}× lo normal de la cuenta (${style.n} reels).`);
  const opener = byAvatarOpener.find(g => g.verdict === 'funciona');
  if (opener) insights.push(`Cuando el avatar abre con «${opener.key}», la gente mira ${x(opener.retentionIndex)}× lo normal (${opener.n} reels).`);
  const weak = byAvatarOpener.filter(g => g.verdict === 'flojo').pop();
  if (weak) insights.push(`La apertura del avatar «${weak.key}» retiene ${x(weak.retentionIndex)}× lo normal (${weak.n} reels): conviene usarla menos.`);
  return {
    metric: usePct ? 'porcentaje_visto' : 'segundos',
    baseline: base === null ? null : usePct ? pct(base) : round(base, 1),
    measured: list.length,
    withAvatar: list.filter(r => r.avatarOpener).length,
    top: ranked.slice(0, limit).map(slim),
    bottom: ranked.slice(Math.max(limit, ranked.length - limit)).reverse().map(slim),
    byHookStyle,
    byAvatarOpener,
    insights
  };
}

/**
 * @param {object} client cliente de la base
 * @param {object} [opts]
 * @param {number} [opts.now]
 * @param {number} [opts.days=60] ventana hacia atrás (se ignora si hay `filter`)
 * @param {number} [opts.minAgeHours=48] las publicaciones más nuevas todavía están juntando números
 * @param {(post:object)=>boolean} [opts.filter] filtro propio (ej. publicaciones de un mes)
 * @param {number} [opts.limit=5] cuántas mejores/peores devolver
 */
export function buildContentPerformance(client, { now = Date.now(), days = 60, minAgeHours = 48, filter = null, limit = 5 } = {}) {
  const all = (Array.isArray(client?.posts) ? client.posts : [])
    .filter(p => p && p.status === 'published' && !p.duplicateOf && p.type !== 'story');
  const inWindow = all.filter(p => {
    const at = Date.parse(p.publishedAt || p.scheduledAt || '');
    if (!Number.isFinite(at) || now - at < minAgeHours * 3600_000) return false;
    return filter ? filter(p) : now - at <= days * DAY;
  });
  const reels = Array.isArray(client?.producedReels) ? client.producedReels : [];

  const rows = inWindow
    .filter(p => num(p.reach) > 0)
    .map(p => {
      const reach = num(p.reach);
      const saved = num(p.saved);
      const shares = num(p.shares);
      const inter = num(p.totalInteractions);
      const hook = hookOf(p, reels).slice(0, 140);
      const avatar = avatarPhrasesOf(p, reels);
      return {
        hookStyle: hookStyleOf(hook),
        avatarOpener: avatar[0] || '',
        avatarPhrases: avatar,
        durationSec: num(p.durationSec),
        id: p.id,
        type: p.type || 'feed',
        contentType: contentTypeCodeOf(p),
        pillar: String(p.pillar || ''),
        archetype: String(p.archetype || ''),
        title: String(p.title || '').slice(0, 80),
        hook,
        date: p.publishedAt || p.scheduledAt || null,
        url: p.igPostUrl || '',
        reach,
        views: num(p.views),
        saved,
        shares,
        likes: num(p.likes),
        comments: num(p.comments),
        avgWatchSec: num(p.avgWatchSec),
        profileVisits: num(p.profileVisits),
        follows: num(p.follows),
        saveRate: saved === null ? null : saved / reach,
        shareRate: shares === null ? null : shares / reach,
        interactionRate: inter === null ? null : inter / reach
      };
    });

  // Índice: cada número dividido por lo normal de la cuenta; 1 = una publicación típica de este cliente.
  const KEYS = ['reach', 'saveRate', 'shareRate', 'interactionRate'];
  const med = Object.fromEntries(KEYS.map(k => [k, median(rows.map(r => r[k]))]));
  med.avgWatchSec = median(rows.filter(r => r.type === 'reel').map(r => r.avgWatchSec));
  for (const r of rows) {
    const parts = KEYS.filter(k => med[k] > 0 && r[k] !== null).map(k => r[k] / med[k]);
    if (r.type === 'reel' && med.avgWatchSec > 0 && r.avgWatchSec !== null) parts.push(r.avgWatchSec / med.avgWatchSec);
    r.index = parts.length ? round(mean(parts)) : null;
  }

  const group = keyFn => {
    const map = new Map();
    for (const r of rows) {
      const k = keyFn(r);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(r);
    }
    return [...map.entries()].map(([key, list]) => {
      const index = round(mean(list.map(r => r.index)));
      const verdict = list.length < MIN_SAMPLE ? 'pocos_datos' : index >= GOOD ? 'funciona' : index <= WEAK ? 'flojo' : 'normal';
      return {
        key,
        n: list.length,
        index,
        verdict,
        avgReach: round(mean(list.map(r => r.reach)), 0),
        saveRatePct: pct(mean(list.map(r => r.saveRate))),
        shareRatePct: pct(mean(list.map(r => r.shareRate))),
        avgWatchSec: round(mean(list.map(r => r.avgWatchSec)), 1)
      };
    }).sort((a, b) => (b.index ?? -1) - (a.index ?? -1) || b.n - a.n);
  };

  const byContentType = group(r => r.contentType || '').map(g => ({ ...g, code: g.key, label: typeLabel(g.key) }));
  const byFormat = group(r => r.type);
  const byPillar = group(r => r.pillar || '').filter(g => g.key);
  const byArchetype = group(r => r.archetype || '').filter(g => g.key);

  const ranked = rows.filter(r => r.index !== null).sort((a, b) => b.index - a.index);
  const slim = r => ({
    id: r.id, type: r.type, contentType: r.contentType, title: r.title, hook: r.hook, date: r.date, url: r.url,
    reach: r.reach, saved: r.saved, shares: r.shares, avgWatchSec: r.avgWatchSec, index: r.index
  });

  const insights = [];
  const x = v => String(v).replace('.', ',');
  const say = (g, what) => {
    if (g.verdict === 'funciona') insights.push(`${what} rinden ${x(g.index)}× lo normal de la cuenta (${g.n} publicaciones).`);
    else if (g.verdict === 'flojo') insights.push(`${what} quedan en ${x(g.index)}× lo normal (${g.n} publicaciones): revisar gancho o formato antes de repetir.`);
  };
  byContentType.filter(g => g.code).forEach(g => say(g, `Los de tipo ${g.label}`));
  byFormat.forEach(g => say(g, g.key === 'reel' ? 'Los reels' : g.key === 'carousel' ? 'Los carruseles' : 'Las publicaciones de feed'));
  byPillar.forEach(g => say(g, `Los del pilar «${g.key}»`));

  const hookRetention = buildHookRetention(rows, limit);
  insights.push(...hookRetention.insights);

  const withType = rows.filter(r => r.contentType).length;
  if (!rows.length) insights.push('Todavía no hay publicaciones con números de Meta en este período: conectá la API de Meta del cliente y sincronizá.');
  else if (withType < MIN_SAMPLE) insights.push(`Solo ${withType} de ${rows.length} publicaciones medidas tienen tipo A–G: las que salen de la Fábrica lo guardan solas; sin eso no se puede comparar por tipo.`);

  return {
    generatedAt: new Date(now).toISOString(),
    window: filter ? 'custom' : `${days}d`,
    source: 'Meta (API oficial de Instagram)',
    coverage: { published: inWindow.length, measured: rows.length, withContentType: withType, withWatchTime: rows.filter(r => r.avgWatchSec !== null).length },
    baseline: {
      reach: round(med.reach, 0),
      saveRatePct: pct(med.saveRate),
      shareRatePct: pct(med.shareRate),
      avgWatchSec: round(med.avgWatchSec, 1)
    },
    byContentType,
    byFormat,
    byPillar,
    byArchetype,
    hookRetention,
    winners: byContentType.filter(g => g.code && g.verdict === 'funciona').map(g => g.code),
    top: ranked.slice(0, limit).map(slim),
    bottom: ranked.slice(Math.max(limit, ranked.length - limit)).reverse().map(slim),
    insights
  };
}
