/**
 * avatar-daily-runner.mjs — Avatar diario confiable (tandas de Gemini en el Chrome propio de cada cuenta).
 * ─────────────────────────────────────────────────────────────
 * Problemas que resuelve (vistos en el registro del puente, dic 2026):
 *  1) La tanda se contaba como hecha al ARRANCAR el bot: si Gemini fallaba o el puente se reiniciaba,
 *     el día quedaba "cumplido" sin ningún video. Ahora una tanda cuenta solo si entregó ≥ 1 video.
 *  2) El contador vivía en `autoContentConfig`, que otras partes reescriben (el panel, la nube): se perdía.
 *     Ahora hay un registro propio: .agent/avatar-daily-ledger.json.
 *  3) Con la producción en bucle siempre hay navegadores abiertos, y el avatar solo arrancaba con 0:
 *     nunca le tocaba turno. Ahora entra si hay lugar (mismo tope de ventanas que los carruseles) y los
 *     carruseles le guardan un lugar mientras alguna cuenta tenga avatares pendientes hoy.
 *  4) Un reinicio del puente mataba al bot y dejaba trabajos huérfanos (avatar-job-*.json): al arrancar se
 *     limpian y esa tanda se reintenta.
 *  5) Fallas con espera creciente (no martilla Gemini) y freno del día ante "límite diario" o falta de sesión.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_CANDIDATE = path.resolve(__dirname, '..');
const PROJECT_ROOT = fs.existsSync(path.join(ROOT_CANDIDATE, '.agent')) ? ROOT_CANDIDATE : __dirname;
export const DEFAULT_AVATAR_LEDGER = path.join(PROJECT_ROOT, '.agent', 'avatar-daily-ledger.json');

/** Mismos códigos que gemini-avatar-bot.mjs (GEMINI_EXIT). */
export const AVATAR_EXIT = { OK: 0, ERROR: 1, NEEDS_LOGIN: 2, LIMIT: 3 };
const MIN = 60_000;
export const AVATAR_RETRY_BASE_MIN = 20;       // 1ª falla: 20 min, 2ª: 40, 3ª: 60…
export const AVATAR_MAX_FAILURES_PER_DAY = 5;
// Límite de videos de Gemini: no es diario, se restablece en un rato («en cuanto se restablezca tu límite»; el
// 30-dic avisó a las 16:55 y a las 18:10 ya generaba). Se reintenta pasado este tiempo.
export const AVATAR_LIMIT_RETRY_MIN = Math.max(15, Number(process.env.KS_GEMINI_LIMIT_RETRY_MIN) || 120);
export const AVATAR_LOGIN_RETRY_MIN = 180;     // sin sesión en Gemini: reintenta cada 3 h (el dueño ya fue avisado)
export const AVATAR_STALE_RUN_MIN = 75;        // una tanda "en curso" más vieja que esto se da por perdida

/** Tandas en curso lanzadas por el avatar diario en ESTE proceso: clientId → día local en que arrancó. */
export const dailyRuns = new Map();

export function readAvatarLedger(filePath = DEFAULT_AVATAR_LEDGER) {
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (raw && typeof raw.clients === 'object' && raw.clients) return { version: 1, clients: raw.clients };
  } catch {}
  return { version: 1, clients: {} };
}

function writeAvatarLedger(data, filePath) {
  if (process.env.NODE_TEST_CONTEXT && filePath === DEFAULT_AVATAR_LEDGER) return;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1), 'utf8');
  fs.renameSync(tmp, filePath);
}

/** Estado del día de una cuenta (se reinicia solo cuando cambia la fecha local). */
export function avatarDayState(ledger, clientId, today) {
  const cur = ledger?.clients?.[clientId];
  if (!cur || cur.date !== today) {
    // La pausa por falta de foto sigue al cambiar el día: se levanta sola cuando cambia la foto
    return { date: today, done: 0, attempts: 0, failures: 0, lastError: '', lastEndAt: '', running: null, blocked: '', history: cur?.history || [], ...(cur?.noPhoto ? { noPhoto: cur.noPhoto } : {}) };
  }
  return { done: 0, attempts: 0, failures: 0, lastError: '', lastEndAt: '', running: null, blocked: '', history: [], ...cur };
}

function updateClient(clientId, today, fn, filePath) {
  const data = readAvatarLedger(filePath);
  const st = avatarDayState(data, clientId, today);
  fn(st);
  st.history = (st.history || []).slice(-20);
  data.clients[clientId] = st;
  try { writeAvatarLedger(data, filePath); } catch {}
  return st;
}

/** ¿La cuenta tiene lo mínimo para generar avatares? (misma regla que el panel). */
export function avatarClientReady(c) {
  return Boolean(c && !c.archived && c.status !== 'cancelled' && c.status !== 'inactive'
    && c.autoContentConfig?.autoAvatarDaily === true
    && String(c.igHandle || '').replace(/^@/, '').trim()
    && (c.avatarConfig?.photoUrl || c.profilePicUrl));
}

/** Foto que usaría el avatar de la cuenta (la del Avatar o, si no hay, la de perfil). */
export function avatarPhotoRef(c) {
  return String(c?.avatarConfig?.photoUrl || c?.profilePicUrl || '').trim();
}

/**
 * Sin foto del cliente que se pueda abrir, el avatar no se hace (regla del dueño) y tampoco es una falla: se pausa.
 * La pausa vale mientras la foto sea la misma que no se pudo usar; al subir otra, vuelve solo.
 */
export const AVATAR_NO_PHOTO_RETRY_MIN = 12 * 60; // por si la foto no abrió por un corte: se prueba de nuevo cada 12 h
export function avatarPausedNoPhoto(st, c, now = Date.now()) {
  if (!st?.noPhoto || st.noPhoto.photoRef !== avatarPhotoRef(c)) return false;
  return now - (Date.parse(st.noPhoto.at || 0) || 0) < AVATAR_NO_PHOTO_RETRY_MIN * MIN;
}

/** Motivo por el que una cuenta NO puede arrancar tanda ahora ('' = puede). Con `client`, mira también la foto. */
export function avatarWaitReason(st, { now = Date.now(), tandasPerDay = 3, client = null } = {}) {
  if (client && avatarPausedNoPhoto(st, client, now)) return 'sin-foto';
  if (st.done >= tandasPerDay) return 'cumplida';
  if (st.running && now - Date.parse(st.running.startedAt || 0) < AVATAR_STALE_RUN_MIN * MIN) return 'en-curso';
  const lastEnd = Date.parse(st.lastEndAt || 0) || 0;
  if (st.blocked === 'limite' && now - (Date.parse(st.limitAt || 0) || lastEnd) < AVATAR_LIMIT_RETRY_MIN * MIN) return 'limite-gemini';
  if (st.blocked === 'login' && now - lastEnd < AVATAR_LOGIN_RETRY_MIN * MIN) return 'falta-sesion';
  if (st.failures >= AVATAR_MAX_FAILURES_PER_DAY) return 'muchas-fallas';
  if (st.failures > 0 && now - lastEnd < AVATAR_RETRY_BASE_MIN * st.failures * MIN) return 'esperando-reintento';
  return '';
}

/**
 * Elige la próxima cuenta para una tanda de avatar: la que menos tandas hizo hoy (y menos intentos).
 * busyIds = cuentas con su Chrome ocupado. Devuelve { client, state } o { client: null, waiting }.
 */
export function pickAvatarDailyCandidate(clients = [], { today, now = Date.now(), tandasPerDay = 3, busyIds = new Set(), ledger = null, filePath = DEFAULT_AVATAR_LEDGER } = {}) {
  const data = ledger || readAvatarLedger(filePath);
  const waiting = {};
  const ready = [];
  for (const c of clients) {
    if (!avatarClientReady(c)) continue;
    const st = avatarDayState(data, c.id, today);
    const why = busyIds.has(c.id) ? 'chrome-ocupado' : avatarWaitReason(st, { now, tandasPerDay, client: c });
    if (why) { waiting[c.businessName || c.igHandle || c.id] = why; continue; }
    ready.push({ c, st });
  }
  ready.sort((a, b) => (a.st.done - b.st.done) || (a.st.attempts - b.st.attempts));
  return ready[0] ? { client: ready[0].c, state: ready[0].st, waiting } : { client: null, waiting };
}

/** ¿Alguna cuenta todavía necesita avatares hoy? (para que los carruseles le guarden una ventana). */
export function avatarSlotWanted(clients = [], { today, now = Date.now(), tandasPerDay = 3, ledger = null, filePath = DEFAULT_AVATAR_LEDGER } = {}) {
  const data = ledger || readAvatarLedger(filePath);
  return clients.some(c => avatarClientReady(c) && !avatarWaitReason(avatarDayState(data, c.id, today), { now, tandasPerDay, client: c }));
}

/** No hay foto del cliente que se pueda abrir: se pausa el avatar de la cuenta (no cuenta como tanda ni como falla). */
export function recordAvatarNoPhoto(clientId, { photoRef = '', error = '', today, now = new Date(), filePath = DEFAULT_AVATAR_LEDGER } = {}) {
  return updateClient(clientId, today, st => {
    st.running = null;
    st.noPhoto = { photoRef: String(photoRef || ''), at: now.toISOString(), error: String(error || '').slice(0, 200) };
    st.history = [...(st.history || []), { at: now.toISOString(), outcome: 'sin-foto' }];
  }, filePath);
}

/**
 * ¿Se puede abrir el Chrome del avatar ahora? Comparte el tope de ventanas con los carruseles y nunca
 * arranca mientras la Fábrica graba ni cuando le toca el turno al render y no hay nada abierto.
 */
export function canStartAvatarNow({ activeBrowsers = 0, maxSlots = 5, contentJobRunning = false, renderTurn = false } = {}) {
  if (contentJobRunning) return false;
  if (activeBrowsers >= maxSlots) return false;
  if (renderTurn && activeBrowsers === 0) return false;
  return true;
}

export function recordAvatarStart(clientId, { today, now = new Date(), filePath = DEFAULT_AVATAR_LEDGER } = {}) {
  return updateClient(clientId, today, st => {
    st.attempts += 1;
    st.running = { startedAt: now.toISOString(), pid: process.pid };
  }, filePath);
}

/** Cierre de una tanda: cuenta como hecha solo si entregó videos. */
export function recordAvatarEnd(clientId, { got = 0, code = 0, today, now = new Date(), filePath = DEFAULT_AVATAR_LEDGER, error = '' } = {}) {
  return updateClient(clientId, today, st => {
    st.running = null;
    st.lastEndAt = now.toISOString();
    const outcome = got > 0 ? 'ok' : code === AVATAR_EXIT.NEEDS_LOGIN ? 'login' : code === AVATAR_EXIT.LIMIT ? 'limite' : 'sin-videos';
    if (got > 0) {
      st.done += 1;
      st.failures = 0;
      st.lastError = '';
      delete st.noPhoto;
      if (st.blocked === 'login') st.blocked = '';
    } else {
      st.failures += 1;
      st.lastError = String(error || outcome).slice(0, 200);
    }
    if (code === AVATAR_EXIT.LIMIT) { st.blocked = 'limite'; st.limitAt = st.lastEndAt; } // espera AVATAR_LIMIT_RETRY_MIN
    else if (code === AVATAR_EXIT.NEEDS_LOGIN) st.blocked = 'login';
    st.history = [...(st.history || []), { at: st.lastEndAt, outcome, got, code }];
  }, filePath);
}

/**
 * Límite de videos avisado por otro bot de la misma cuenta de Gemini (una toma de charla): el Avatar diario no lo
 * vuelve a intentar hoy. No cuenta como tanda ni como falla.
 */
export function markAvatarLimitToday(clientId, { today, now = new Date(), filePath = DEFAULT_AVATAR_LEDGER, source = 'charla' } = {}) {
  return updateClient(clientId, today, st => {
    st.blocked = 'limite';
    st.limitAt = now.toISOString();
    st.lastError = `Gemini avisó el límite de videos (${source})`;
    st.history = [...(st.history || []), { at: now.toISOString(), outcome: 'limite', source }];
  }, filePath);
}

/** true si hoy Gemini ya avisó el límite de videos de esta cuenta. */
export function avatarLimitedToday(clientId, { today, now = Date.now(), filePath = DEFAULT_AVATAR_LEDGER } = {}) {
  return avatarWaitReason(avatarDayState(readAvatarLedger(filePath), clientId, today), { now, tandasPerDay: Infinity }) === 'limite-gemini';
}

/** Tanda cortada sin cierre (reinicio del puente): no cuenta como falla del cliente, se reintenta enseguida. */
export function recordAvatarInterrupted(clientId, { today, now = new Date(), filePath = DEFAULT_AVATAR_LEDGER } = {}) {
  return updateClient(clientId, today, st => {
    if (!st.running) return;
    st.running = null;
    st.history = [...(st.history || []), { at: now.toISOString(), outcome: 'interrumpida' }];
  }, filePath);
}

/**
 * Al arrancar el puente: ningún bot de avatar puede estar vivo (eran hijos del proceso anterior).
 * Marca como interrumpidas las tandas "en curso" y borra los avatar-job-*.json huérfanos con su foto.
 */
export function recoverInterruptedAvatarRuns({ dataDir, today, now = new Date(), filePath = DEFAULT_AVATAR_LEDGER, log = () => {} } = {}) {
  const out = { interrupted: [], orphanJobs: 0 };
  try {
    const data = readAvatarLedger(filePath);
    for (const [clientId, st] of Object.entries(data.clients)) {
      if (st?.running && st.running.pid !== process.pid) {
        recordAvatarInterrupted(clientId, { today: st.date || today, now, filePath });
        out.interrupted.push(clientId);
      }
    }
  } catch {}
  if (dataDir) {
    let files = [];
    try { files = fs.readdirSync(dataDir).filter(f => /^avatar-job-[\w-]+\.json$/.test(f)); } catch {}
    for (const f of files) {
      const full = path.join(dataDir, f);
      try {
        const job = JSON.parse(fs.readFileSync(full, 'utf8'));
        const photo = String(job?.photoPath || '');
        if (photo && path.resolve(photo).startsWith(path.resolve(dataDir) + path.sep) && /ref-[\w-]+\.jpg$/.test(photo)) {
          try { fs.unlinkSync(photo); } catch {}
        }
      } catch {}
      try { fs.unlinkSync(full); out.orphanJobs++; } catch {}
    }
  }
  if (out.interrupted.length || out.orphanJobs) {
    log(`🧑 [Auto-Avatar Diario] Reinicio: ${out.interrupted.length} tanda(s) cortadas se reintentan; ${out.orphanJobs} trabajo(s) huérfano(s) limpiados.`);
  }
  return out;
}

/** Resumen para el panel / vigía: qué pasa hoy con el avatar de cada cuenta, en criollo. */
export function avatarDailyReport(clients = [], { today, now = Date.now(), tandasPerDay = 3, filePath = DEFAULT_AVATAR_LEDGER } = {}) {
  const data = readAvatarLedger(filePath);
  const label = {
    'sin-foto': 'pausado: falta una foto del cliente que se pueda abrir (vuelve solo al subir otra)',
    cumplida: 'tandas del día completas',
    'en-curso': 'generando ahora',
    'limite-gemini': `Gemini avisó el límite de videos: reintenta en ${AVATAR_LIMIT_RETRY_MIN} min`,
    'falta-sesion': 'falta iniciar sesión en Gemini en su Chrome',
    'muchas-fallas': 'falló varias veces hoy: revisar su Chrome',
    'esperando-reintento': 'falló, reintenta solo en unos minutos',
    '': 'lista para la próxima tanda'
  };
  return clients.filter(avatarClientReady).map(c => {
    const st = avatarDayState(data, c.id, today);
    const why = avatarWaitReason(st, { now, tandasPerDay, client: c });
    return { clientId: c.id, name: c.businessName || c.igHandle, done: st.done, tandasPerDay, attempts: st.attempts, failures: st.failures, lastError: st.lastError, status: why || 'lista', text: label[why] ?? why };
  });
}
