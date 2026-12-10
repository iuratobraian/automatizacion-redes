/**
 * publishing-regimes.mjs — Regímenes de publicación para hacer crecer las cuentas.
 * ─────────────────────────────────────────────────────────────
 * Cada cliente trabaja en un régimen (según lo contratado): cuántos reels, publicaciones de feed
 * e historias tiene que tener PUBLICADOS cada día, en qué horarios y con qué tope de seguridad.
 * Todas las horas son de Argentina (UTC-3).
 *
 * Tope de seguridad: leve y mediano no pasan de 2 publicaciones de feed/reel por día.
 * El agresivo llega a 4 (decisión de la agencia, con más riesgo de que Instagram frene la cuenta).
 * Las historias no cuentan para ese tope.
 */
export const REGIMES = {
  leve: {
    id: 'leve', label: 'Leve', reels: 1, feed: 0, stories: 3, maxFeedReel: 2,
    hours: { reel: ['19:30'], feed: [], story: ['10:30', '15:30', '21:00'] }
  },
  mediano: {
    id: 'mediano', label: 'Mediano', reels: 1, feed: 1, stories: 5, maxFeedReel: 2,
    hours: { reel: ['19:30'], feed: ['12:30'], story: ['09:30', '12:00', '15:30', '18:30', '21:30'] }
  },
  agresivo: {
    id: 'agresivo', label: 'Agresivo', reels: 2, feed: 2, stories: 8, maxFeedReel: 4,
    hours: { reel: ['12:30', '19:30'], feed: ['10:00', '16:30'], story: ['09:00', '10:45', '12:30', '14:15', '16:00', '17:45', '19:45', '21:45'] }
  }
};
export const REGIME_IDS = Object.keys(REGIMES);
const TZ = 'America/Argentina/Buenos_Aires';

/** Régimen del cliente: el elegido a mano, o el que corresponde al plan contratado. */
export function regimeFor(client = {}) {
  if (REGIMES[client.regime]) return REGIMES[client.regime];
  const plan = String(client.plan?.id || client.plan?.name || client.planName || '').toLowerCase();
  if (/premium|pro|full|agres|total|360/.test(plan)) return REGIMES.agresivo;
  if (/medio|mediano|growth|crec|plus|standard|est[aá]ndar/.test(plan)) return REGIMES.mediano;
  return REGIMES.leve;
}

/** Fecha 'AAAA-MM-DD' en hora argentina. */
export function dayKey(date = new Date()) {
  return new Date(date).toLocaleDateString('en-CA', { timeZone: TZ });
}

export function isoAt(day, hhmm) {
  return new Date(`${day}T${hhmm}:00-03:00`).toISOString();
}

/** Tipo de "casillero" de una publicación: reel | feed | story. */
export function slotKind(post = {}) {
  const t = String(post.type || '').toLowerCase();
  if (t === 'story' || t === 'historia') return 'story';
  if (t === 'reel' || t === 'video') return 'reel';
  return 'feed'; // feed, carousel, image, post...
}

const ACTIVE = new Set(['scheduled', 'pending_publish', 'published']);

/** Cuántas piezas de cada tipo tiene el cliente en un día (publicadas o ya programadas). */
export function countsForDay(client, day) {
  const out = { reel: 0, feed: 0, story: 0, published: { reel: 0, feed: 0, story: 0 }, waitingApproval: { reel: 0, feed: 0, story: 0 } };
  for (const p of client.posts || []) {
    const when = p.publishedAt || p.scheduledAt;
    if (!when || dayKey(when) !== day) continue;
    const k = slotKind(p);
    if (p.status === 'pending_approval') { out.waitingApproval[k]++; continue; }
    if (!ACTIVE.has(p.status)) continue;
    out[k]++;
    if (p.status === 'published') out.published[k]++;
  }
  return out;
}

/** Estado del día frente al régimen: metas, cubiertas y faltantes. */
export function dayStatus(client, day = dayKey()) {
  const r = regimeFor(client);
  const c = countsForDay(client, day);
  const target = { reel: r.reels, feed: r.feed, story: r.stories };
  const missing = {
    reel: Math.max(0, target.reel - c.reel),
    feed: Math.max(0, target.feed - c.feed),
    story: Math.max(0, target.story - c.story)
  };
  const done = target.reel + target.feed + target.story;
  const have = Math.min(target.reel, c.reel) + Math.min(target.feed, c.feed) + Math.min(target.story, c.story);
  return { day, regime: r.id, target, counts: c, missing, progress: done ? Math.round((have / done) * 100) : 100 };
}

/**
 * Próximos horarios libres de un tipo, empezando hoy (si queda tiempo) o mañana.
 * Respeta las horas del régimen y lo ya ocupado de ese tipo cada día.
 */
export function nextSlots(client, kind, count, { now = Date.now(), maxDays = 30, minLeadMs = 20 * 60_000, hoursOverride = null } = {}) {
  const r = regimeFor(client);
  // hoursOverride: horarios aprendidos (se usan tantos como pida el régimen para ese tipo)
  const base = r.hours[kind] || [];
  const hours = Array.isArray(hoursOverride) && hoursOverride.length && base.length
    ? [...hoursOverride, ...base].filter((h, i, a) => a.indexOf(h) === i).slice(0, base.length).sort()
    : base;
  if (!hours.length || count <= 0) return [];
  const taken = new Map();
  for (const p of client.posts || []) {
    if (slotKind(p) !== kind || (!ACTIVE.has(p.status) && p.status !== 'pending_approval')) continue;
    const when = p.publishedAt || p.scheduledAt;
    if (!when) continue;
    const d = dayKey(when);
    taken.set(d, (taken.get(d) || 0) + 1);
  }
  const slots = [];
  for (let d = 0; d < maxDays && slots.length < count; d++) {
    const day = dayKey(now + d * 86_400_000);
    let used = taken.get(day) || 0;
    for (let h = used; h < hours.length && slots.length < count; h++) {
      const iso = isoAt(day, hours[h]);
      if (new Date(iso).getTime() < now + minLeadMs) continue;
      slots.push(iso);
      used++;
    }
    taken.set(day, used);
  }
  return slots;
}

/** ¿Se puede publicar ya esta pieza sin pasar el tope del día? (las historias no cuentan) */
export function canPublishToday(client, post, { now = Date.now() } = {}) {
  if (slotKind(post) === 'story') return true;
  const r = regimeFor(client);
  const day = dayKey(now);
  // Cuentan las publicadas hoy y las que ya se lanzaron hoy y están publicándose
  const used = (client.posts || []).filter(p => {
    if (p.id === post.id || slotKind(p) === 'story') return false;
    if (p.status === 'published') return p.publishedAt && dayKey(p.publishedAt) === day;
    return p.autoLaunchedAt && dayKey(p.autoLaunchedAt) === day && p.publishState !== 'error' && ['scheduled', 'pending_publish'].includes(p.status);
  }).length;
  return used < r.maxFeedReel;
}
