/**
 * pc-fleet.mjs — Qué PC hace cada tarea de producción.
 * ─────────────────────────────────────────────────────
 * Se elige desde el panel (Control del sistema → PCs). Viaja en la base como `pcFleet` (clave propia,
 * fuera de `settings`, que no se sincroniza) y cada puente la lee para saber qué le toca.
 *
 * - La PC principal publica, responde DMs, mide estadísticas y hace todo lo que no es producción. Siempre.
 * - La segunda PC solo hace las tareas de producción que el panel le asigna, y solo si está habilitada.
 * - Si la segunda está deshabilitada o no da señales hace más de PC_OFFLINE_MS, la principal retoma sus tareas.
 */
export const PRINCIPAL_PC = 'principal';
export const SECOND_PC = 'segunda';
export const PC_OFFLINE_MS = 30 * 60_000;

export const PC_TASKS = [
  { key: 'factory_reels', label: 'Reels de la fábrica y cola de render', icon: '🎬' },
  { key: 'avatar', label: 'Avatar y Mi clon', icon: '🧑' },
  { key: 'cartoons', label: 'Estudio de dibujos animados', icon: '🎨' },
  { key: 'carousels', label: 'Carruseles (ChatGPT, Meta AI, locales e imágenes)', icon: '🖼️' },
  { key: 'stories', label: 'Historias automáticas', icon: '📱' }
];
const TASK_KEYS = new Set(PC_TASKS.map(t => t.key));
const PCS = new Set([PRINCIPAL_PC, SECOND_PC]);

export function normalizePcId(id) {
  const s = String(id || '').trim().toLowerCase();
  return PCS.has(s) ? s : PRINCIPAL_PC;
}

// Lo que cada PC está creando ahora y lo último que terminó (viaja con la señal de vida)
export const MAX_WORKING = 8;
export const MAX_DONE = 5;
function cleanJobs(list, max, timeKey) {
  if (!Array.isArray(list)) return [];
  return list.filter(j => j && typeof j === 'object' && j.detalle).slice(0, max).map(j => ({
    tipo: String(j.tipo || 'tarea').slice(0, 40),
    detalle: String(j.detalle).slice(0, 160),
    [timeKey]: String(j[timeKey] || '').slice(0, 40)
  }));
}

/** Siempre devuelve una configuración completa (todo en la principal por defecto). */
export function normalizePcFleet(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const tasks = {};
  for (const key of TASK_KEYS) tasks[key] = r.tasks?.[key] === SECOND_PC ? SECOND_PC : PRINCIPAL_PC;
  const status = {};
  for (const pc of PCS) {
    const s = r.status?.[pc];
    if (s && typeof s === 'object') {
      status[pc] = {
        lastSeenAt: String(s.lastSeenAt || ''), host: String(s.host || '').slice(0, 60),
        lastSyncOk: s.lastSyncOk !== false, lastSyncError: String(s.lastSyncError || '').slice(0, 200),
        working: cleanJobs(s.working, MAX_WORKING, 'desde'),
        done: cleanJobs(s.done, MAX_DONE, 'hasta')
      };
    }
  }
  return { secondEnabled: r.secondEnabled === true, tasks, updatedAt: String(r.updatedAt || ''), status };
}

/** Une dos copias: la elección más nueva gana entera; la señal de vida de cada PC, la más nueva. */
export function mergePcFleet(a, b) {
  if (!a && !b) return undefined;
  const A = normalizePcFleet(a);
  const B = normalizePcFleet(b);
  const roles = (Date.parse(B.updatedAt) || 0) > (Date.parse(A.updatedAt) || 0) ? B : A;
  const status = {};
  for (const pc of PCS) {
    const x = A.status[pc];
    const y = B.status[pc];
    const pick = !x ? y : !y ? x : ((Date.parse(y.lastSeenAt) || 0) > (Date.parse(x.lastSeenAt) || 0) ? y : x);
    if (pick) status[pc] = pick;
  }
  return { ...roles, status };
}

/** ¿La segunda PC está habilitada y dio señales hace poco? */
export function secondPcActive(fleet, now = Date.now()) {
  const f = normalizePcFleet(fleet);
  const seen = Date.parse(f.status[SECOND_PC]?.lastSeenAt || '') || 0;
  return f.secondEnabled && now - seen < PC_OFFLINE_MS;
}

/**
 * ¿Esta PC corre esta tarea? `task` es una clave de PC_TASKS o 'principal' (todo lo que no es producción:
 * publicar, DMs, estadísticas, prospectos, calendario…).
 */
export function pcRunsTask(fleet, task, pcId, now = Date.now()) {
  const me = normalizePcId(pcId);
  const f = normalizePcFleet(fleet);
  if (task === 'principal' || !TASK_KEYS.has(task)) return me === PRINCIPAL_PC;
  const owner = f.tasks[task];
  if (me === SECOND_PC) return f.secondEnabled && owner === SECOND_PC;
  return owner === PRINCIPAL_PC || !secondPcActive(f, now);
}

// ── Las dos PCs a la vez ──────────────────────────────────────────────────────────────────────────────
// En estas tareas se puede elegir "las dos PCs": cada una produce para la mitad de los clientes (nunca el mismo
// cliente en las dos, así no se duplica nada). Viaja como `pcShare`, clave propia de la base: la nube conserva
// las claves que no conoce y no la recorta como a `pcFleet`.
export const SPLIT_TASKS = new Set(['factory_reels', 'stories']);

export function normalizePcShare(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const tasks = {};
  for (const key of SPLIT_TASKS) tasks[key] = r.tasks?.[key] === true;
  return { tasks, updatedAt: String(r.updatedAt || '') };
}

/** La elección más nueva gana entera. */
export function mergePcShare(a, b) {
  if (!a && !b) return undefined;
  const A = normalizePcShare(a);
  const B = normalizePcShare(b);
  return (Date.parse(B.updatedAt) || 0) > (Date.parse(A.updatedAt) || 0) ? B : A;
}

/** ¿Qué PC atiende a este cliente? Los clientes activos ordenados por id se alternan: principal, segunda, … */
export function clientPc(clients, clientId) {
  const ids = (Array.isArray(clients) ? clients : [])
    .filter(c => c?.id && !c.archived && !['cancelled', 'inactive', 'archived'].includes(String(c.status || '').toLowerCase()))
    .map(c => String(c.id)).sort();
  const i = ids.indexOf(String(clientId));
  return i >= 0 && i % 2 === 1 ? SECOND_PC : PRINCIPAL_PC;
}

/**
 * Como pcRunsTask, pero con "las dos PCs": si la tarea está compartida y la segunda está activa, las dos la corren
 * (sin `clientId`) y cada cliente le toca a una sola (con `clientId`). Si la segunda se apaga, la principal hace todo.
 */
export function pcRunsTaskFor(fleet, share, task, pcId, { clientId = null, clients = null, now = Date.now() } = {}) {
  const me = normalizePcId(pcId);
  const shared = SPLIT_TASKS.has(task) && normalizePcShare(share).tasks[task];
  if (!shared || !secondPcActive(fleet, now)) {
    if (shared && me === PRINCIPAL_PC) return true;
    return pcRunsTask(fleet, task, me, now);
  }
  if (clientId == null) return true;
  return clientPc(clients, clientId) === me;
}
