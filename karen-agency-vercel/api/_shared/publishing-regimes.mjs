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
    hours: { reel: ['12:30', '19:30'], feed: ['10:00', '16:30'], story: ['09:00', '10:45', '13:15', '15:00', '16:45', '18:30', '20:15', '21:45'] }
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
export function dayStatus(client, day = dayKey(), { now = Date.now() } = {}) {
  const r = regimeFor(client);
  const c = countsForDay(client, day);
  const quota = monthlyQuota(client);
  // Con cupo contratado, la meta del día es lo que le toca a ese día en el reparto del mes.
  const planned = kind => {
    const span = dayIdx(day) - dayIdx(dayKey(now)) + 1;
    if (span < 1) return 0;
    return nextSlots(client, kind, 4, { now, maxDays: span }).filter(s => dayKey(s) === day).length;
  };
  const target = {
    reel: quota.reel ? c.reel + planned('reel') : r.reels,
    feed: quota.feed ? c.feed + planned('feed') : r.feed,
    story: quota.storyPerDay || r.stories
  };
  const missing = {
    reel: Math.max(0, target.reel - c.reel),
    feed: Math.max(0, target.feed - c.feed),
    story: Math.max(0, target.story - c.story)
  };
  const done = target.reel + target.feed + target.story;
  const have = Math.min(target.reel, c.reel) + Math.min(target.feed, c.feed) + Math.min(target.story, c.story);
  return { day, regime: r.id, target, counts: c, missing, progress: done ? Math.round((have / done) * 100) : 100 };
}

// ── Cupo contratado: reparto mensual inteligente ─────────────────────────────────
// Si el cliente tiene plan (posts de feed y reels por mes, historias por día), eso manda:
// nunca se programa más de lo contratado y las piezas se reparten en el mes, en los mejores
// días y horarios, sin amontonarse. Sin plan, se usa el régimen diario (como antes).
const DAY_MS = 86_400_000;
const WEEKDAY_SCORE = { // 0 = domingo … 6 = sábado (alcance típico en Instagram, Argentina)
  feed: [0.55, 0.8, 0.95, 1, 0.95, 0.85, 0.6],
  reel: [0.75, 0.8, 0.9, 0.95, 0.95, 0.9, 0.7]
};
export const PRIME_HOURS = {
  feed: ['12:30', '19:00', '10:00', '16:30'],
  reel: ['19:30', '12:30', '21:00', '17:00'],
  story: ['09:30', '12:00', '15:30', '18:30', '21:30', '10:45', '14:15', '20:30']
};
const MIN_GAP_MS = 90 * 60_000; // feed y reel del mismo día, separados al menos 1 h 30
export const SAFE_DAILY_CAPS = {
  maxFeedReel: 2, // Máximo 1 feed + 1 reel (2 combinados) por día en programación automática
  maxStories: 4,  // Máximo 4 historias por día en programación automática
  maxTotal: 6     // Máximo 6 publicaciones totales por día en programación automática
};

const quotaNum = v => {
  if (v === undefined || v === null || v === '') return null;
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Cupo contratado: { feed: posts/mes, reel: reels/mes, storyPerDay } (null = sin dato → régimen). */
export function monthlyQuota(client = {}) {
  const p = client.plan || {};
  return { feed: quotaNum(p.postsPerMonth), reel: quotaNum(p.reelsPerMonth), storyPerDay: quotaNum(p.storiesPerDay) };
}

const dayIdx = day => Math.round(Date.parse(`${day}T12:00:00Z`) / DAY_MS);
const addDays = (day, n) => dayKey(Date.parse(`${day}T12:00:00-03:00`) + n * DAY_MS);
const weekday = day => new Date(`${day}T12:00:00Z`).getUTCDay();
const daysInMonth = day => new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 0)).getUTCDate();
const uniq = list => list.filter((h, i, a) => h && a.indexOf(h) === i);
const isCounted = p => p && (ACTIVE.has(p.status) || p.status === 'pending_approval') && (p.publishedAt || p.scheduledAt);

/** Horarios candidatos de un tipo, del mejor al peor: aprendidos → régimen → horas pico. */
function preferredHours(client, kind, hoursOverride) {
  const learned = Array.isArray(hoursOverride) ? hoursOverride : [];
  return uniq([...learned, ...(regimeFor(client).hours[kind] || []), ...(PRIME_HOURS[kind] || [])]);
}

function quotaNextSlots(client, kind, count, quota, { now, maxDays, minLeadMs, hoursOverride, respectSafeCap = false }) {
  const r = regimeFor(client);
  const maxFeedReelCap = respectSafeCap ? Math.min(r.maxFeedReel, SAFE_DAILY_CAPS.maxFeedReel) : r.maxFeedReel;
  const other = kind === 'reel' ? 'feed' : 'reel';
  const byDay = new Map(); const otherByDay = new Map(); const storyByDay = new Map(); const timesByDay = new Map();
  for (const p of client.posts || []) {
    if (!isCounted(p)) continue;
    const k = slotKind(p);
    const when = p.publishedAt || p.scheduledAt;
    const d = dayKey(when);
    if (k === 'story') {
      storyByDay.set(d, (storyByDay.get(d) || 0) + 1);
      continue;
    }
    const map = k === kind ? byDay : otherByDay;
    map.set(d, (map.get(d) || 0) + 1);
    timesByDay.set(d, [...(timesByDay.get(d) || []), Date.parse(when)]);
  }
  const hours = preferredHours(client, kind, hoursOverride);
  const earliest = now + minLeadMs;
  const freeHour = (day, perDay) => {
    const dayNum = Number(day.slice(8));
    // Feed: alterna los dos mejores horarios (llega a más gente). Reel: siempre el mejor primero.
    const order = perDay <= 1
      ? uniq([hours[kind === 'feed' ? dayNum % Math.min(2, hours.length) : 0], ...hours])
      : uniq([...hours.slice(0, perDay).sort(), ...hours]);
    const busy = timesByDay.get(day) || [];
    for (const h of order) {
      const iso = isoAt(day, h);
      const t = Date.parse(iso);
      if (t < earliest || busy.some(b => Math.abs(b - t) < MIN_GAP_MS)) continue;
      return iso;
    }
    return null;
  };

  const today = dayKey(now);
  const lastDay = addDays(today, Math.max(1, maxDays) - 1);
  const slots = [];
  let first = today;
  while (first <= lastDay && slots.length < count) {
    const month = first.slice(0, 7);
    const D = daysInMonth(first);
    const end = `${month}-${String(D).padStart(2, '0')}`;
    const perDay = respectSafeCap ? 1 : Math.max(1, Math.min(r.maxFeedReel, Math.ceil(quota / D)));
    let usedBefore = 0; let inWindow = 0;
    for (const [d, n] of byDay) {
      if (d.slice(0, 7) !== month) continue;
      if (d < first) usedBefore += n; else inWindow += n;
    }
    const windowLen = dayIdx(end) - dayIdx(first) + 1;
    // Si el mes ya empezó, se reparte solo la parte proporcional: mismo ritmo, sin amontonar.
    const budget = Math.min(quota - usedBefore, Math.ceil((quota * windowLen) / D));
    let free = budget - inWindow;
    const step = D / quota;
    const occupied = [...byDay.keys()].map(dayIdx);
    const chosen = [];
    const extra = new Map();
    while (free > 0) {
      let best = null; let bestScore = -Infinity;
      for (let d = first; d <= end; d = addDays(d, 1)) {
        const mine = (byDay.get(d) || 0) + (extra.get(d) || 0);
        const others = otherByDay.get(d) || 0;
        const stories = storyByDay.get(d) || 0;
        if (mine >= perDay || mine + others >= maxFeedReelCap) continue;
        if (respectSafeCap && mine + others + stories >= SAFE_DAILY_CAPS.maxTotal) continue;
        if (d === today && !freeHour(d, perDay)) continue;
        const di = dayIdx(d);
        const gap = occupied.length ? Math.min(...occupied.map(o => Math.abs(o - di))) : Infinity;
        const score = Math.min(gap / step, 1.5)
          + 0.6 * WEEKDAY_SCORE[kind][weekday(d)]
          - ((otherByDay.get(d) || 0) > 0 ? 0.35 : 0)
          - (mine > 0 ? 1 : 0);
        if (score > bestScore) { bestScore = score; best = d; }
      }
      if (!best) break;
      chosen.push(best);
      occupied.push(dayIdx(best));
      extra.set(best, (extra.get(best) || 0) + 1);
      free--;
    }
    for (const d of chosen.sort()) {
      if (d > lastDay || slots.length >= count) continue;
      const iso = freeHour(d, perDay);
      if (!iso) continue;
      slots.push(iso);
      timesByDay.set(d, [...(timesByDay.get(d) || []), Date.parse(iso)]);
    }
    first = addDays(end, 1);
  }
  return slots.sort();
}

/**
 * Próximos horarios libres de un tipo, empezando hoy (si queda tiempo) o mañana.
 * Con cupo contratado: reparto mensual (ver arriba). Sin cupo: horas del régimen y lo ya ocupado cada día.
 */
export function nextSlots(client, kind, count, { now = Date.now(), maxDays = null, minLeadMs = 20 * 60_000, hoursOverride = null, startTomorrow = false, respectSafeCap = startTomorrow } = {}) {
  if (count <= 0) return [];
  const startOfTomorrow = startTomorrow ? Date.parse(`${addDays(dayKey(now), 1)}T00:00:00-03:00`) : now;
  const effectiveNow = startTomorrow ? Math.max(now, startOfTomorrow) : now;
  const effectiveMinLeadMs = startTomorrow ? 0 : minLeadMs;
  const quota = monthlyQuota(client);
  if ((kind === 'feed' || kind === 'reel') && quota[kind]) {
    // Por defecto busca hasta un año: si el cupo de los próximos meses ya está lleno, sigue al siguiente
    // con lugar (así nadie cae al respaldo de "en 15 minutos" y se pasa del plan).
    return quotaNextSlots(client, kind, count, quota[kind], { now: effectiveNow, maxDays: Math.max(maxDays || 366, 1), minLeadMs: effectiveMinLeadMs, hoursOverride, respectSafeCap });
  }
  maxDays = maxDays || 30;
  const r = regimeFor(client);
  // hoursOverride: horarios aprendidos (se usan tantos como pida el régimen para ese tipo)
  let base = r.hours[kind] || [];
  // Historias: tantas por día como dice el plan (horas del régimen y después horas pico)
  if (kind === 'story' && quota.storyPerDay) base = preferredHours(client, 'story').slice(0, quota.storyPerDay).sort();
  const hours = Array.isArray(hoursOverride) && hoursOverride.length && base.length
    ? [...hoursOverride, ...base].filter((h, i, a) => a.indexOf(h) === i).slice(0, base.length).sort()
    : base;
  if (!hours.length) return [];
  const taken = new Map();
  const busyByDay = new Map();
  const allBusyByDay = new Map();
  for (const p of client.posts || []) {
    if (!ACTIVE.has(p.status) && p.status !== 'pending_approval') continue;
    const when = p.publishedAt || p.scheduledAt;
    if (!when) continue;
    const d = dayKey(when);
    const ts = Date.parse(when);
    if (!Number.isFinite(ts)) continue;
    allBusyByDay.set(d, [...(allBusyByDay.get(d) || []), { ts, kind: slotKind(p) }]);
    if (slotKind(p) !== kind) continue;
    taken.set(d, (taken.get(d) || 0) + 1);
    busyByDay.set(d, [...(busyByDay.get(d) || []), ts]);
  }
  // Para historias: ≥ 60 min entre historias (o ≥ 45 min si el plan pide más de 8/día)
  // y ≥ 25 min respecto a cualquier publicación de feed/reel del mismo día.
  const storySameGapMs = hours.length > 8 ? 45 * 60_000 : 60 * 60_000;
  const gapMs = kind === 'story' ? storySameGapMs : MIN_GAP_MS;
  const crossGapMs = kind === 'story' ? 25 * 60_000 : 0;
  const dailyCap = respectSafeCap
    ? (kind === 'story' ? Math.min(hours.length, SAFE_DAILY_CAPS.maxStories) : Math.min(hours.length, SAFE_DAILY_CAPS.maxFeedReel))
    : hours.length;
  const slots = [];
  for (let d = 0; d < maxDays && slots.length < count; d++) {
    const day = dayKey(effectiveNow + d * 86_400_000);
    let used = taken.get(day) || 0;
    const busy = busyByDay.get(day) || [];
    const allBusy = allBusyByDay.get(day) || [];
    let feedReelCount = allBusy.filter(x => x.kind !== 'story').length;
    for (const hour of hours) {
      if (used >= dailyCap || slots.length >= count) break;
      if (respectSafeCap && allBusy.length >= SAFE_DAILY_CAPS.maxTotal) break;
      if (respectSafeCap && kind !== 'story' && feedReelCount >= SAFE_DAILY_CAPS.maxFeedReel) break;
      const iso = isoAt(day, hour);
      const t = new Date(iso).getTime();
      if (t < effectiveNow + effectiveMinLeadMs) continue;
      if (busy.some(b => Math.abs(b - t) < gapMs)) continue;
      if (crossGapMs && allBusy.some(b => b.kind !== 'story' && Math.abs(b.ts - t) < crossGapMs)) continue;
      slots.push(iso);
      busy.push(t);
      allBusy.push({ ts: t, kind });
      if (kind !== 'story') feedReelCount++;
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

// ── Publicaciones que no salieron ──────────────────────────────────────────────
// PC apagada o puente caído a la hora programada, bot cortado a mitad de camino, o reintentos
// agotados por un error pasajero: en vez de publicarse fuera de horario o quedar trabadas,
// pasan solas al próximo horario libre del cliente.
export const MISSED_POST_DEFAULTS = {
  graceMs: 60 * 60_000,          // hasta 1 h tarde se publica igual; más tarde, se reprograma
  stuckMs: 3 * 60 * 60_000,      // lanzada hace más de 3 h y sin terminar: se cortó
  retryLateMs: 60 * 60_000,      // reintento que se pasó más de 1 h (PC apagada): se reprograma
  maxAutoReschedules: 3,         // después de 3 reprogramaciones automáticas queda para revisar a mano
  minLeadMs: 10 * 60_000
};

// Errores que no se arreglan reintentando (cuenta, permisos, token, archivo): no se reprograman solos.
const PERMANENT_PUBLISH_ERROR_RE = /no está conectada|profesional|permission|permiso|not supported|link público|pesa|no encuentro|access token|session has been invalidated|session is invalid|OAuthException|\b190\b|token.*(expir|inválid|invalid)|reconect/i;

export function isPermanentPublishError(message) {
  return PERMANENT_PUBLISH_ERROR_RE.test(String(message || ''));
}

/** Motivo por el que una publicación programada quedó sin salir, o null si no hay que tocarla. */
export function missedPostReason(post = {}, { now = Date.now(), ...opts } = {}) {
  const o = { ...MISSED_POST_DEFAULTS, ...opts };
  if (!['scheduled', 'pending_publish'].includes(post.status) || !post.autoPublish || !post.scheduledAt) return null;
  if (post.publishedAt || post.publishState === 'published') return null;
  if ((Number(post.autoRescheduleCount) || 0) >= o.maxAutoReschedules) return null;
  const due = Date.parse(post.scheduledAt);
  if (!Number.isFinite(due) || due > now) return null;

  if (!post.autoLaunchedAt) return now - due > o.graceMs ? 'missed' : null;

  if (post.publishState === 'error') {
    if (isPermanentPublishError(post.lastPublishError)) return null;
    const attempts = Number(post.publishAttemptCount) || 0;
    const retryAt = post.nextPublishRetryAt ? Date.parse(post.nextPublishRetryAt) : NaN;
    if (attempts >= 3 || !Number.isFinite(retryAt)) return 'failed';
    return now - retryAt > o.retryLateMs ? 'missed' : null;
  }

  // Lanzada (en cola o publicándose) y nunca terminó: el puente se apagó en el medio.
  const launched = Date.parse(post.autoLaunchedAt);
  return Number.isFinite(launched) && now - launched > o.stuckMs ? 'interrupted' : null;
}

/** Próximo horario libre para una publicación que no salió (sin contarse a sí misma). */
export function rescheduleSlotFor(client = {}, post = {}, { now = Date.now(), minLeadMs = MISSED_POST_DEFAULTS.minLeadMs } = {}) {
  const others = { ...client, posts: (client.posts || []).filter(p => p.id !== post.id) };
  return nextSlots(others, slotKind(post), 1, { now, minLeadMs })[0] || null;
}

/**
 * Sin aprobación manual: si el cliente NO pide revisar antes (`requireApproval !== true`), una publicación
 * con fecha que quedó "para aprobar" pasa sola a programada. No toca las que el cliente pidió cambiar ni
 * las que no tienen fecha (material de Avatar suelto). Si su horario ya pasó, toma el próximo libre
 * para que no salgan todas juntas. Devuelve { from, to } si la aprobó, o null.
 */
export function autoApprovePendingPost(client = {}, post = {}, { now = Date.now() } = {}) {
  if (client.requireApproval === true) return null;
  if (post.status !== 'pending_approval' || !post.scheduledAt) return null;
  // Piezas que pidieron revisión propia (p. ej. Motion automático con «publicar sin aprobar» apagado)
  if (post.holdForReview === true) return null;
  if (post.clientApproval === 'changes' || post.publishedAt) return null;
  const from = post.scheduledAt;
  let to = from;
  const due = Date.parse(from);
  if (!Number.isFinite(due) || due <= now) {
    to = rescheduleSlotFor(client, post, { now }) || new Date(now + 15 * 60_000).toISOString();
  }
  Object.assign(post, {
    status: 'scheduled',
    autoPublish: true,
    scheduledAt: to,
    approvedBy: post.approvedBy || 'auto',
    autoApprovedAt: new Date(now).toISOString(),
    updatedAt: new Date(now).toISOString()
  });
  return { from, to };
}

/**
 * Revisa una publicación y, si no salió, la pasa al próximo horario libre.
 * Devuelve { reason, from, to } si la reprogramó, o null.
 * Si el régimen no tiene horario para ese tipo, una que solo se atrasó se publica ya (como antes)
 * y una que falló o se cortó se reintenta en 15 minutos.
 */
export function rescheduleMissedPost(client, post, { now = Date.now(), ...opts } = {}) {
  const reason = missedPostReason(post, { now, ...opts });
  if (!reason) return null;
  let to = rescheduleSlotFor(client, post, { now, minLeadMs: opts.minLeadMs });
  if (!to) {
    if (reason === 'missed' && !post.autoLaunchedAt) return null;
    to = new Date(now + 15 * 60_000).toISOString();
  }
  const from = post.scheduledAt;
  Object.assign(post, {
    scheduledAt: to,
    status: 'scheduled',
    autoLaunchedAt: null,
    publishState: null,
    nextPublishRetryAt: null,
    publishAttemptCount: 0,
    autoRescheduleCount: (Number(post.autoRescheduleCount) || 0) + 1,
    rescheduledFrom: from,
    rescheduledAt: new Date(now).toISOString(),
    rescheduleReason: reason,
    lastRescheduleError: post.lastPublishError || '',
    lastPublishError: ''
  });
  return { reason, from, to };
}
