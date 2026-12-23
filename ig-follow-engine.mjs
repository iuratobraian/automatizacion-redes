/**
 * ig-follow-engine.mjs — Reglas del Bot de seguir (EN PRUEBA, no se vende ni se ofrece).
 * ─────────────────────────────────────────────────────────────
 * Lógica pura (sin navegador) para que se pueda probar:
 *  - Límites prudentes por hora y por día (con topes duros que la config no puede superar)
 *    y "calentamiento": los primeros días hace menos.
 *  - Pausas variables entre acciones y descansos largos entre tandas, solo en horario activo.
 *  - Si Instagram muestra un aviso de bloqueo/límite, el bot se FRENA y espera 48 h (7 días si se repite).
 *  - Quién no te sigue: cruza seguidores y seguidos (solo si las dos listas se leyeron completas).
 *  - Lista para dejar de seguir: los que siguió el bot y no devolvieron el follow en N días, y los que no
 *    te siguen. Nada se deja de seguir antes de 24 h en la lista (para que puedas protegerlo).
 *  - Quien te devuelve el follow queda marcado "mantener" y nunca se deja de seguir.
 * Estado por cuenta: .agent/ig-follow/<cuenta>.json
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Topes duros: la config del panel nunca puede pasarlos. */
export const HARD_LIMITS = Object.freeze({
  followPerDay: 40,
  unfollowPerDay: 50,
  followPerHour: 8,
  unfollowPerHour: 12,
  actionsPerHour: 15,
  burstMax: 5,            // como mucho 5 acciones del mismo tipo...
  burstWindowMin: 15      // ...cada 15 minutos (la config puede ser más lenta, nunca más rápida)
});

export const DEFAULT_CONFIG = Object.freeze({
  followPerDay: 25,
  unfollowPerDay: 25,
  activeFrom: 9,          // hora local en que empieza a trabajar
  activeTo: 23,           // hora local en que deja de trabajar
  burstMax: 5,            // dejar de seguir / seguir: hasta 5 por ventana...
  burstWindowMin: 15,     // ...de 15 minutos
  graceDays: 7,           // días que espera el follow-back antes de mandar a "dejar de seguir"
  autoQueueNonFollowers: true,
  minFollowers: 30,
  maxFollowers: 5000,
  minPosts: 3,
  seeds: []               // cuentas de tu tema: se siguen a quienes comentan en sus publicaciones
});

export const BLOCK_COOLDOWN_MS = 48 * HOUR;
export const REPEAT_BLOCK_COOLDOWN_MS = 7 * DAY;
export const UNFOLLOW_REVIEW_MS = DAY;
const MAX_LOG = 3000;

export function normalizeUsername(u) {
  return String(u || '').trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').split(/[/?#]/)[0].toLowerCase();
}
const validUsername = (u) => /^[a-z0-9._]{1,30}$/.test(u) && /[a-z0-9_]/.test(u);

export function followDir() {
  return process.env.KS_FOLLOW_DIR || path.join(__dirname, '.agent', 'ig-follow');
}
function stateFile(handle) {
  const h = normalizeUsername(handle);
  if (!validUsername(h)) throw new Error('Cuenta de Instagram inválida');
  return path.join(followDir(), `${h}.json`);
}

export function defaultState(handle, now = Date.now()) {
  return {
    handle: normalizeUsername(handle),
    createdAt: now,
    config: { ...DEFAULT_CONFIG, seeds: [] },
    candidates: [],      // { username, source, addedAt }
    seen: {},            // username -> ts (ya evaluado: no se vuelve a mirar)
    followed: {},        // username -> { at, source, followedBack, backAt, unfollowedAt }
    unfollowQueue: [],   // { username, reason, queuedAt }
    protected: [],       // nunca dejar de seguir
    nonFollowers: [],    // { username, verified }
    snapshot: { followers: [], following: [], at: 0, complete: false },
    actions: [],         // { type: 'follow'|'unfollow', username, at, ok }
    blocks: [],          // { at, detail }
    cooldownUntil: 0,
    seedCursor: 0
  };
}

export function loadState(handle, now = Date.now()) {
  const file = stateFile(handle);
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (err) {
    if (err.code === 'ENOENT') return defaultState(handle, now);
    throw err;
  }
  let raw;
  // Archivo roto: se frena (no se arranca de cero, que borraría protegidos y la historia)
  try { raw = JSON.parse(text); } catch { throw new Error(`El estado del Bot de seguir está dañado (${file}). Revisalo o borralo a mano.`); }
  const base = defaultState(handle, now);
  const arr = (v) => Array.isArray(v) ? v : [];
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
  return {
    ...base, ...raw,
    handle: base.handle,
    config: { ...base.config, ...obj(raw.config) },
    snapshot: { ...base.snapshot, ...obj(raw.snapshot), followers: arr(raw.snapshot?.followers), following: arr(raw.snapshot?.following) },
    candidates: arr(raw.candidates), unfollowQueue: arr(raw.unfollowQueue), protected: arr(raw.protected),
    nonFollowers: arr(raw.nonFollowers), actions: arr(raw.actions), blocks: arr(raw.blocks),
    seen: obj(raw.seen), followed: obj(raw.followed)
  };
}

/** Lee del disco, aplica el cambio y guarda en el acto (el bot y el panel nunca pisan cambios del otro). */
export function withState(handle, fn, now = Date.now()) {
  const state = loadState(handle, now);
  const out = fn(state);
  saveState(state);
  return out;
}

export function saveState(state) {
  const file = stateFile(state.handle);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (state.actions.length > MAX_LOG) state.actions = state.actions.slice(-MAX_LOG);
  if (state.blocks.length > 50) state.blocks = state.blocks.slice(-50);
  const seenKeys = Object.keys(state.seen);
  if (seenKeys.length > 20000) {
    const keep = seenKeys.sort((a, b) => state.seen[b] - state.seen[a]).slice(0, 15000);
    state.seen = Object.fromEntries(keep.map(k => [k, state.seen[k]]));
  }
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state));
  fs.renameSync(tmp, file);
  return state;
}

const clampInt = (v, lo, hi, def) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
};

/** Aplica cambios del panel validando todo (los topes duros no se pueden pasar). */
export function updateConfig(state, patch = {}) {
  const c = { ...state.config };
  if ('followPerDay' in patch) c.followPerDay = clampInt(patch.followPerDay, 0, HARD_LIMITS.followPerDay, c.followPerDay);
  if ('unfollowPerDay' in patch) c.unfollowPerDay = clampInt(patch.unfollowPerDay, 0, HARD_LIMITS.unfollowPerDay, c.unfollowPerDay);
  if ('activeFrom' in patch) c.activeFrom = clampInt(patch.activeFrom, 0, 23, c.activeFrom);
  if ('activeTo' in patch) c.activeTo = clampInt(patch.activeTo, 1, 24, c.activeTo);
  if ('burstMax' in patch) c.burstMax = clampInt(patch.burstMax, 1, HARD_LIMITS.burstMax, c.burstMax);
  if ('burstWindowMin' in patch) c.burstWindowMin = clampInt(patch.burstWindowMin, HARD_LIMITS.burstWindowMin, 120, c.burstWindowMin);
  if ('graceDays' in patch) c.graceDays = clampInt(patch.graceDays, 3, 30, c.graceDays);
  if ('minFollowers' in patch) c.minFollowers = clampInt(patch.minFollowers, 0, 100000, c.minFollowers);
  if ('maxFollowers' in patch) c.maxFollowers = clampInt(patch.maxFollowers, 100, 1000000, c.maxFollowers);
  if ('minPosts' in patch) c.minPosts = clampInt(patch.minPosts, 0, 100, c.minPosts);
  if ('autoQueueNonFollowers' in patch) c.autoQueueNonFollowers = Boolean(patch.autoQueueNonFollowers);
  if ('seeds' in patch) {
    const list = Array.isArray(patch.seeds) ? patch.seeds : String(patch.seeds || '').split(/[\s,]+/);
    c.seeds = [...new Set(list.map(normalizeUsername).filter(u => validUsername(u) && u !== state.handle))].slice(0, 30);
  }
  if (c.activeTo <= c.activeFrom) c.activeTo = Math.min(24, c.activeFrom + 1);
  state.config = c;
  return c;
}

/** Calentamiento: el día 0 hace como mucho 10 de cada uno, y sube 5 por día hasta el tope configurado. */
export function effectiveLimits(state, now = Date.now()) {
  const days = Math.max(0, Math.floor((now - (state.createdAt || now)) / DAY));
  const warm = 10 + 5 * days;
  return {
    followPerDay: Math.min(state.config.followPerDay, HARD_LIMITS.followPerDay, warm),
    unfollowPerDay: Math.min(state.config.unfollowPerDay, HARD_LIMITS.unfollowPerDay, warm),
    followPerHour: HARD_LIMITS.followPerHour,
    unfollowPerHour: HARD_LIMITS.unfollowPerHour,
    actionsPerHour: HARD_LIMITS.actionsPerHour,
    burstMax: Math.min(Number(state.config.burstMax) || HARD_LIMITS.burstMax, HARD_LIMITS.burstMax),
    burstWindowMs: Math.max(Number(state.config.burstWindowMin) || HARD_LIMITS.burstWindowMin, HARD_LIMITS.burstWindowMin) * 60_000,
    warmupDay: days
  };
}

export function countActions(state, type, windowMs, now = Date.now()) {
  return state.actions.filter(a => a.ok && (!type || a.type === type) && now - a.at < windowMs).length;
}

export function isActiveHour(config, now = Date.now()) {
  const h = new Date(now).getHours();
  return h >= config.activeFrom && h < config.activeTo;
}

/** ¿Puede hacer una acción de este tipo ahora? Devuelve el motivo si no. */
export function canAct(state, type, now = Date.now()) {
  if (now < (state.cooldownUntil || 0)) return { ok: false, reason: 'cooldown', until: state.cooldownUntil };
  if (!isActiveHour(state.config, now)) return { ok: false, reason: 'fuera_de_horario' };
  const L = effectiveLimits(state, now);
  if (countActions(state, null, HOUR, now) >= L.actionsPerHour) return { ok: false, reason: 'tope_hora' };
  if (type && countActions(state, type, L.burstWindowMs, now) >= L.burstMax) {
    const inWin = state.actions.filter(a => a.ok && a.type === type && now - a.at < L.burstWindowMs).map(a => a.at);
    return { ok: false, reason: 'tope_ventana', until: Math.min(...inWin) + L.burstWindowMs };
  }
  if (type === 'follow') {
    if (countActions(state, 'follow', DAY, now) >= L.followPerDay) return { ok: false, reason: 'tope_dia' };
    if (countActions(state, 'follow', HOUR, now) >= L.followPerHour) return { ok: false, reason: 'tope_hora' };
  } else if (type === 'unfollow') {
    if (countActions(state, 'unfollow', DAY, now) >= L.unfollowPerDay) return { ok: false, reason: 'tope_dia' };
    if (countActions(state, 'unfollow', HOUR, now) >= L.unfollowPerHour) return { ok: false, reason: 'tope_hora' };
  }
  return { ok: true };
}

/** Pausa entre acciones: 45 a 160 s, y a veces (1 de cada 7) un corte de 3 a 8 min. */
export function pickPauseMs(rng = Math.random) {
  if (rng() < 0.15) return Math.round(180_000 + rng() * 300_000);
  // dos sorteos promediados: más valores en el medio que en los bordes
  return Math.round(45_000 + ((rng() + rng()) / 2) * 115_000);
}
/** Cantidad de acciones de una tanda (5 a 10). */
export function pickSessionSize(rng = Math.random) {
  return 5 + Math.floor(rng() * 6);
}
/** Descanso entre tandas: 60 a 180 min. */
export function pickRestMs(rng = Math.random) {
  return Math.round(60 * 60_000 + rng() * 120 * 60_000);
}

const BLOCK_RE = /(int[ée]ntalo (de nuevo )?m[áa]s tarde|try again later|action blocked|acci[óo]n bloqueada|restringimos (ciertas|determinadas) (actividades|acciones)|we restrict certain activity|limitamos la frecuencia|we limit how often|tu cuenta (se )?(restringi|suspendi)|your account has been (restricted|suspended)|confirm (it'?s|that it'?s) you|confirma que eres t[úu]|confirmá que sos vos)/i;
export function isBlockText(text) {
  return BLOCK_RE.test(String(text || ''));
}
export function isChallengeUrl(url) {
  return /instagram\.com\/(challenge|accounts\/(login|suspended|disabled)|checkpoint)/i.test(String(url || ''));
}

/** Anota un bloqueo y frena el bot: 48 h, o 7 días si ya hubo otro en las últimas 2 semanas. */
export function applyBlock(state, detail = '', now = Date.now()) {
  const recent = state.blocks.some(b => now - b.at < 14 * DAY);
  state.blocks.push({ at: now, detail: String(detail).slice(0, 300) });
  state.cooldownUntil = now + (recent ? REPEAT_BLOCK_COOLDOWN_MS : BLOCK_COOLDOWN_MS);
  return state.cooldownUntil;
}

export function recordAction(state, { type, username, ok = true, source = '', now = Date.now() }) {
  const u = normalizeUsername(username);
  state.actions.push({ type, username: u, at: now, ok: Boolean(ok) });
  if (!ok) return;
  if (type === 'follow') {
    state.followed[u] = { at: now, source, followedBack: false, backAt: 0, unfollowedAt: 0 };
    state.candidates = state.candidates.filter(c => c.username !== u);
  } else if (type === 'unfollow') {
    if (state.followed[u]) state.followed[u].unfollowedAt = now;
    state.unfollowQueue = state.unfollowQueue.filter(q => q.username !== u);
    state.nonFollowers = state.nonFollowers.filter(n => n.username !== u);
    state.snapshot.following = state.snapshot.following.filter(x => x !== u);
  }
}

/** Suma candidatos (comentaristas de las cuentas semilla) sin repetir a los que ya se miraron o se siguen. */
export function addCandidates(state, usernames = [], source = '', now = Date.now()) {
  const following = new Set(state.snapshot.following);
  const have = new Set(state.candidates.map(c => c.username));
  let added = 0;
  for (const raw of usernames) {
    const u = normalizeUsername(raw);
    if (!validUsername(u) || u === state.handle || have.has(u) || state.seen[u] || state.followed[u] || following.has(u)) continue;
    state.candidates.push({ username: u, source, addedAt: now });
    have.add(u);
    added++;
  }
  if (state.candidates.length > 500) state.candidates = state.candidates.slice(-500);
  return added;
}

export function nextSeed(state) {
  const seeds = state.config.seeds || [];
  if (!seeds.length) return '';
  const s = seeds[(state.seedCursor || 0) % seeds.length];
  state.seedCursor = ((state.seedCursor || 0) + 1) % seeds.length;
  return s;
}

/**
 * ¿Vale la pena seguir a este perfil? Recibe el usuario como lo devuelve web_profile_info.
 * Busca personas reales y activas que suelen devolver el follow.
 */
export function evaluateCandidate(user, config = DEFAULT_CONFIG) {
  if (!user) return { ok: false, reason: 'sin_datos' };
  const followers = Number(user.edge_followed_by?.count ?? user.follower_count ?? 0);
  const following = Number(user.edge_follow?.count ?? user.following_count ?? 0);
  const posts = Number(user.edge_owner_to_timeline_media?.count ?? user.media_count ?? 0);
  if (user.followed_by_viewer || user.requested_by_viewer) return { ok: false, reason: 'ya_lo_seguis' };
  if (user.follows_viewer) return { ok: false, reason: 'ya_te_sigue' };
  if (user.is_verified) return { ok: false, reason: 'verificada' };
  if (user.blocked_by_viewer || user.has_blocked_viewer) return { ok: false, reason: 'bloqueo' };
  if (/44884218_345707102882519_2446069589734326272_n|default_profile/i.test(String(user.profile_pic_url || ''))) return { ok: false, reason: 'sin_foto' };
  if (posts < config.minPosts) return { ok: false, reason: 'pocas_publicaciones' };
  if (followers < config.minFollowers) return { ok: false, reason: 'pocos_seguidores' };
  if (followers > config.maxFollowers) return { ok: false, reason: 'cuenta_grande' };
  if (following < 30) return { ok: false, reason: 'sigue_a_pocos' };
  if (following / Math.max(1, followers) < 0.3) return { ok: false, reason: 'no_suele_seguir' };
  if (following > 7000) return { ok: false, reason: 'sigue_a_demasiados' };
  return { ok: true, reason: 'ok' };
}

/**
 * Aplica una lectura de seguidores/seguidos.
 * followers/following: arrays de { username, verified }. complete=false → no se calcula "no te siguen"
 * (con una lista a medias marcaría como "no te sigue" a gente que sí te sigue).
 */
export function applyScan(state, { followers = [], following = [], complete = false, now = Date.now() } = {}) {
  const fset = new Set(followers.map(f => normalizeUsername(f?.username || f)).filter(validUsername));
  const followingList = following.map(f => ({ username: normalizeUsername(f?.username || f), verified: Boolean(f?.verified) })).filter(f => validUsername(f.username));
  // Follow-back de los que siguió el bot (sirve aunque la lista esté incompleta: si aparece, te sigue)
  let newBacks = 0;
  for (const [u, info] of Object.entries(state.followed)) {
    if (!info.followedBack && fset.has(u)) { info.followedBack = true; info.backAt = now; newBacks++; }
  }
  // Quien te sigue nunca queda en la lista para dejar de seguir
  state.unfollowQueue = state.unfollowQueue.filter(q => !fset.has(q.username));
  if (!complete) {
    state.snapshot = { ...state.snapshot, at: now, complete: false };
    return { complete: false, newBacks, nonFollowers: state.nonFollowers.length, queued: 0 };
  }
  state.snapshot = { followers: [...fset], following: followingList.map(f => f.username), at: now, complete: true };
  const protectedSet = new Set(state.protected);
  state.nonFollowers = followingList.filter(f => !fset.has(f.username));
  const queued = state.config.autoQueueNonFollowers ? queueNonFollowers(state, now, protectedSet) : 0;
  return { complete: true, newBacks, nonFollowers: state.nonFollowers.length, queued };
}

function queueNonFollowers(state, now, protectedSet = new Set(state.protected)) {
  const inQueue = new Set(state.unfollowQueue.map(q => q.username));
  let n = 0;
  for (const nf of state.nonFollowers) {
    const u = nf.username;
    if (inQueue.has(u) || protectedSet.has(u) || nf.verified) continue;
    const bot = state.followed[u];
    // A los que siguió el bot se les da el plazo de gracia para devolver el follow
    if (bot && !bot.unfollowedAt && now - bot.at < state.config.graceDays * DAY) continue;
    state.unfollowQueue.push({ username: u, reason: bot ? 'no_devolvio' : 'no_te_sigue', queuedAt: now });
    inQueue.add(u);
    n++;
  }
  return n;
}

/** Los que siguió el bot, pasó el plazo y no devolvieron el follow (aunque no haya lectura completa). */
export function queueExpiredBotFollows(state, now = Date.now()) {
  const inQueue = new Set(state.unfollowQueue.map(q => q.username));
  const protectedSet = new Set(state.protected);
  let n = 0;
  for (const [u, info] of Object.entries(state.followed)) {
    if (info.followedBack || info.unfollowedAt || inQueue.has(u) || protectedSet.has(u)) continue;
    if (now - info.at < state.config.graceDays * DAY) continue;
    state.unfollowQueue.push({ username: u, reason: 'no_devolvio', queuedAt: now });
    n++;
  }
  return n;
}

/** Lista para dejar de seguir lista para ejecutar: lleva 24 h en la lista, no está protegido y no te sigue. */
export function readyUnfollows(state, now = Date.now()) {
  const protectedSet = new Set(state.protected);
  const fset = new Set(state.snapshot.followers);
  return state.unfollowQueue.filter(q =>
    now - q.queuedAt >= UNFOLLOW_REVIEW_MS && !protectedSet.has(q.username) &&
    !fset.has(q.username) && !state.followed[q.username]?.followedBack
  );
}

export function protectUser(state, username, on = true) {
  const u = normalizeUsername(username);
  if (!validUsername(u)) return false;
  const set = new Set(state.protected);
  if (on) { set.add(u); state.unfollowQueue = state.unfollowQueue.filter(q => q.username !== u); } else set.delete(u);
  state.protected = [...set];
  return true;
}

export function queueUnfollow(state, username, on = true, now = Date.now()) {
  const u = normalizeUsername(username);
  if (!validUsername(u)) return false;
  state.unfollowQueue = state.unfollowQueue.filter(q => q.username !== u);
  if (on) {
    if (state.protected.includes(u)) return false;
    state.unfollowQueue.push({ username: u, reason: 'manual', queuedAt: now });
  }
  return true;
}

/** Resumen para el panel. */
export function summarize(state, now = Date.now()) {
  const L = effectiveLimits(state, now);
  const bot = Object.entries(state.followed);
  const decided = bot.filter(([, i]) => i.followedBack || now - i.at >= state.config.graceDays * DAY);
  const backs = bot.filter(([, i]) => i.followedBack).length;
  return {
    handle: state.handle,
    config: state.config,
    limits: L,
    hardLimits: HARD_LIMITS,
    today: { follows: countActions(state, 'follow', DAY, now), unfollows: countActions(state, 'unfollow', DAY, now) },
    cooldownUntil: state.cooldownUntil > now ? state.cooldownUntil : 0,
    lastBlock: state.blocks[state.blocks.length - 1] || null,
    activeNow: isActiveHour(state.config, now),
    candidates: state.candidates.length,
    followedByBot: bot.length,
    followedBack: backs,
    followBackRate: decided.length ? Math.round((backs / decided.length) * 100) : null,
    snapshot: { at: state.snapshot.at, complete: state.snapshot.complete, followers: state.snapshot.followers.length, following: state.snapshot.following.length },
    nonFollowers: state.nonFollowers.slice(0, 2000),
    unfollowQueue: state.unfollowQueue.map(q => ({ ...q, readyAt: q.queuedAt + UNFOLLOW_REVIEW_MS })),
    protected: state.protected,
    recentFollowed: bot.sort((a, b) => b[1].at - a[1].at).slice(0, 100).map(([username, i]) => ({ username, ...i })),
    recentActions: state.actions.slice(-40).reverse()
  };
}
