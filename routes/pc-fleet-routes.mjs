/**
 * pc-fleet-routes.mjs — Selector de PCs del panel y sincronización automática del puente con la nube.
 *
 * - GET/PUT /api/agency/admin/pc-fleet: qué PC hace cada tarea de producción (ver _shared/pc-fleet.mjs).
 * - Sincronización sola cada SYNC_EVERY_MS: trae la base de la nube, la mezcla con la de esta PC (misma mezcla que
 *   /api/agency/sync/import) y sube el resultado comprimido. Antes solo sincronizaba el panel abierto en el
 *   navegador: una segunda PC sin panel nunca hubiera mandado lo que produce.
 * - Cada sincronización deja la señal de vida de esta PC: si la segunda deja de darla, la principal retoma sus tareas.
 */
import fs from 'fs';
import path from 'path';
import { gzipSync } from 'zlib';
import { fileURLToPath } from 'url';
import { readAgencyDB, updateAgencyDB, DATA_DIR, CLIENT_UPLOADS_DIR, PROFILE_MEDIA_ROOT } from '../agency-manager.mjs';
import { importSyncedDb } from './bridge-sync-routes.mjs';
import { myPcId, myHostName, isPrincipalPc, forgetPcFleetCache, setDrainingForUpdate, isDrainingForUpdate } from '../pc-roles.mjs';
import { PC_TASKS, PRINCIPAL_PC, SECOND_PC, MAX_WORKING, MAX_DONE, SPLIT_TASKS, normalizePcFleet, normalizePcShare, secondPcActive, pcRunsTask } from '../karen-agency-vercel/api/_shared/pc-fleet.mjs';
import { computeSyncHash, stripDbForSync } from '../karen-agency-vercel/api/_shared/sync-hash.mjs';
import { BUSY_FILE_NAME } from '../bridge-busy.mjs';
import { myLanUrl } from '../peer-media.mjs';
import { mimeForFile } from '../public-drive-upload.mjs';
import { localFileFor, startMediaMirror, uploadPreviewToDrive } from '../cloud-media-mirror.mjs';
import { execFile, spawn } from 'child_process';

const CLOUD_URL = String(process.env.AGENCY_CLOUD_URL || 'https://autredes.vercel.app').replace(/\/+$/, '');
// Sincronización liviana: señal de vida (heartbeat ~300 bytes) cada 10 min; la base completa se revisa cada 4 h (y solo viaja si cambió).
const SYNC_EVERY_MS = Math.max(5 * 60_000, Number(process.env.KS_BRIDGE_SYNC_MS) || 4 * 60 * 60_000);
const HEARTBEAT_EVERY_MS = Math.max(3 * 60_000, Number(process.env.KS_BRIDGE_HEARTBEAT_MS) || 10 * 60_000);
const AUTH_FILE = path.join(DATA_DIR, 'remote-queue-auth.json');
const SYNC_STATE_FILE = path.join(DATA_DIR, 'bridge-sync-state.json');

function readSyncState() {
  try {
    const raw = JSON.parse(fs.readFileSync(SYNC_STATE_FILE, 'utf8'));
    return {
      lastCloudHash: String(raw?.lastCloudHash || ''),
      lastLocalHash: String(raw?.lastLocalHash || ''),
      lastSyncAt: String(raw?.lastSyncAt || '')
    };
  } catch {
    return { lastCloudHash: '', lastLocalHash: '', lastSyncAt: '' };
  }
}
function writeSyncState(next) {
  try {
    fs.writeFileSync(SYNC_STATE_FILE, JSON.stringify({
      lastCloudHash: String(next?.lastCloudHash || ''),
      lastLocalHash: String(next?.lastLocalHash || ''),
      lastSyncAt: new Date().toISOString()
    }));
  } catch {}
}

function readCloudToken() {
  try { return String(JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8')).cloudToken || '').trim(); } catch { return ''; }
}

function fleetView(db) {
  const fleet = normalizePcFleet(db?.pcFleet);
  const share = normalizePcShare(db?.pcShare);
  const me = myPcId();
  // La PC de este panel se muestra en vivo; la otra, según su última señal
  if (fleet.status[me]) fleet.status[me] = { ...fleet.status[me], working: readWorkingNow(db), live: true };
  return {
    success: true,
    me,
    host: myHostName(),
    fleet,
    tasks: PC_TASKS.map(t => ({ ...t, split: SPLIT_TASKS.has(t.key) })),
    share,
    secondActive: secondPcActive(fleet),
    // Quién corre cada tarea AHORA (con el relevo automático si la segunda está apagada)
    runningOn: Object.fromEntries(PC_TASKS.map(t => [t.key,
      share.tasks[t.key] && secondPcActive(fleet) ? 'ambas' : (pcRunsTask(fleet, t.key, SECOND_PC) ? SECOND_PC : PRINCIPAL_PC)])),
    created: createdByPc(db)
  };
}

const KIND_LABEL = { story: 'historia', reel: 'reel', video: 'reel', carousel: 'carrusel', image: 'imagen', post: 'post' };
const kindOf = p => {
  const raw = String(p?.type || p?.format || 'post').toLowerCase();
  const key = Object.keys(KIND_LABEL).find(k => raw.includes(k));
  return key ? KIND_LABEL[key] : raw.slice(0, 20);
};
/** Registro de lo que creó cada PC en las últimas `hours` horas (marca createdOnPc de cada publicación). */
export function createdByPc(db, { hours = 24, last = 15, now = Date.now() } = {}) {
  const since = now - hours * 3600_000;
  const out = { hours, [PRINCIPAL_PC]: { total: 0, byKind: {}, items: [] }, [SECOND_PC]: { total: 0, byKind: {}, items: [] } };
  for (const c of db?.clients || []) {
    for (const p of c?.posts || []) {
      const box = out[p?.createdOnPc];
      // La cola de la Fábrica no pone createdAt: usar la hora del sello (o, en las viejas, la de aprobación/cambio)
      const when = p?.createdAt || p?.createdOnPcAt || p?.approvedAt || p?.updatedAt || '';
      const at = Date.parse(when) || 0;
      if (!box || at < since) continue;
      const kind = kindOf(p);
      box.total++;
      box.byKind[kind] = (box.byKind[kind] || 0) + 1;
      box.items.push({ at: when, kind, client: String(c.businessName || c.name || c.id).slice(0, 40), title: String(p.title || p.caption || '').replace(/\s+/g, ' ').slice(0, 70) });
    }
  }
  for (const pc of [PRINCIPAL_PC, SECOND_PC]) out[pc].items = out[pc].items.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, last);
  return out;
}

// Lo que este puente está creando ahora (lo escribe bridge-busy.mjs cada 10 s). Viejo de más de 2 min = puente caído.
const BUSY_FILE = path.join(DATA_DIR, BUSY_FILE_NAME);
const BUSY_STALE_MS = 2 * 60_000;
const jobKey = j => `${j.tipo}|${j.detalle}`;
export function readWorkingNow(db, { file = BUSY_FILE, now = Date.now() } = {}) {
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return []; }
  if (!(now - (Date.parse(data?.updatedAt || '') || 0) < BUSY_STALE_MS)) return [];
  const names = new Map((db?.clients || []).map(c => [String(c.id), String(c.name || c.businessName || c.id)]));
  const pretty = txt => String(txt || '').replace(/cli_[a-z0-9_]+/gi, id => names.get(id) || id).replace(/:([a-z_]+)$/i, (_, k) => ` · ${k.replace(/_/g, ' ')}`);
  const seen = new Set();
  const out = [];
  for (const j of Array.isArray(data?.jobs) ? data.jobs : []) {
    const job = { tipo: String(j?.tipo || 'tarea'), detalle: pretty(j?.detalle), desde: String(j?.desde || '') };
    if (!job.detalle || seen.has(jobKey(job))) continue;
    seen.add(jobKey(job));
    out.push(job);
  }
  // La tanda de la Fábrica aparece dos veces (la cola y su proceso de Chrome): queda la que dice qué hace
  const described = out.filter(j => j.tipo !== 'proceso').map(j => j.detalle.split(' · ')[0]);
  return out.filter(j => j.tipo !== 'proceso' || !described.includes(j.detalle.split(' · ')[0])).slice(0, MAX_WORKING);
}

/** Lo que estaba en curso y ya no está pasa a "terminado" (lo más nuevo primero). */
export function nextDone(prevWorking = [], working = [], prevDone = [], nowIso = new Date().toISOString()) {
  const still = new Set(working.map(jobKey));
  const finished = prevWorking.filter(j => !still.has(jobKey(j))).map(j => ({ tipo: j.tipo, detalle: j.detalle, hasta: nowIso }));
  return [...finished, ...prevDone].slice(0, MAX_DONE);
}

function writeHeartbeat(patch = {}) {
  const me = myPcId();
  updateAgencyDB(db => {
    const fleet = normalizePcFleet(db.pcFleet);
    const prev = fleet.status[me] || {};
    const working = readWorkingNow(db);
    const done = nextDone(prev.working, working, prev.done);
    fleet.status[me] = { ...prev, lastSeenAt: new Date().toISOString(), host: myHostName(), working, done, ...patch };
    db.pcFleet = fleet;
    // Dirección en la red de la casa: la otra PC la usa para traer los archivos que se crearon acá (peer-media.mjs)
    const lan = myLanUrl();
    if (lan) db.pcLan = { ...(db.pcLan || {}), [me]: { url: lan, at: new Date().toISOString() } };
  });
  forgetPcFleetCache();
}

// ── Segunda PC: lo que produce queda en sus carpetas; la principal (que publica) no tiene esos archivos.
// Antes de sincronizar se suben al Drive de la agencia (carpeta del espejo, no se borra sola) y la publicación pasa a
// apuntar a ese link público. Antes iban a Cloudinary: la cuenta quedó bloqueada y los links salían muertos (401).
const PROJECT_DIR = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const OPEN_STATUSES = new Set(['scheduled', 'pending_approval', 'pending_publish']);
const MEDIA_PER_CYCLE = 12;
function postMediaRefs(p) {
  const refs = [p.mediaUrl, p.thumbnailUrl];
  for (const m of Array.isArray(p.mediaUrls) ? p.mediaUrls : []) refs.push(typeof m === 'string' ? m : m?.url);
  return refs.filter(u => typeof u === 'string' && u);
}
async function pushLocalMediaToCloud() {
  if (isPrincipalPc()) return 0;
  const db = readAgencyDB();
  const todo = new Map(); // url local → archivo
  for (const c of db.clients || []) {
    for (const p of c.posts || []) {
      if (!OPEN_STATUSES.has(p?.status)) continue;
      for (const u of postMediaRefs(p)) {
        if (todo.size >= MEDIA_PER_CYCLE) break;
        const f = !todo.has(u) && localFileFor(u);
        if (f) todo.set(u, f);
      }
    }
  }
  if (!todo.size) return 0;
  const done = new Map();
  for (const [url, file] of todo) {
    const name = path.basename(file);
    const isVideo = /\.(mp4|mov|m4v|webm)$/i.test(name);
    try {
      const up = await uploadPreviewToDrive(file, { video: isVideo, name, mimeType: mimeForFile(file) });
      if (up?.url) done.set(url, up.url);
    } catch (e) { console.warn('[SEGUNDA-PC] no se pudo subir', name, e.message); }
  }
  if (!done.size) return 0;
  const swap = v => (typeof v === 'string' && done.has(v) ? done.get(v) : v);
  updateAgencyDB(fresh => {
    for (const c of fresh.clients || []) {
      for (const p of c.posts || []) {
        if (!OPEN_STATUSES.has(p?.status)) continue;
        const before = JSON.stringify([p.mediaUrl, p.thumbnailUrl, p.mediaUrls]);
        p.mediaUrl = swap(p.mediaUrl);
        p.thumbnailUrl = swap(p.thumbnailUrl);
        if (Array.isArray(p.mediaUrls)) p.mediaUrls = p.mediaUrls.map(m => (typeof m === 'string' ? swap(m) : m && typeof m === 'object' ? { ...m, url: swap(m.url) } : m));
        if (JSON.stringify([p.mediaUrl, p.thumbnailUrl, p.mediaUrls]) !== before) p.updatedAt = new Date().toISOString();
      }
    }
  });
  console.log(`☁️  [SEGUNDA-PC] ${done.size} archivo(s) subidos a Google Drive para que la principal los publique.`);
  return done.size;
}

let syncBusy = false;
let lastSyncLog = 0;
async function sendCloudHeartbeat(auth, statusPatch = {}) {
  const me = myPcId();
  const db = readAgencyDB();
  const fleet = normalizePcFleet(db.pcFleet);
  const s = fleet.status[me] || {};
  const payload = {
    pcId: me,
    host: myHostName(),
    lanUrl: myLanUrl() || '',
    working: readWorkingNow(db),
    done: s.done || [],
    lastSyncOk: typeof statusPatch.lastSyncOk === 'boolean' ? statusPatch.lastSyncOk : s.lastSyncOk !== false,
    lastSyncError: typeof statusPatch.lastSyncError === 'string' ? statusPatch.lastSyncError : (s.lastSyncError || '')
  };
  const r = await fetch(`${CLOUD_URL}/api/agency/bridge/heartbeat`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20_000)
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok || !body?.success) throw new Error(`heartbeat HTTP ${r.status}`);
  return body;
}

export async function syncBridgeWithCloud({ force = false } = {}) {
  if (syncBusy) return { skipped: true };
  syncBusy = true;
  try {
    const token = readCloudToken();
    if (!token) throw new Error('falta la sesión de la nube: abrí el panel e iniciá sesión una vez en esta PC');
    const auth = { Authorization: `Bearer ${token}` };
    writeHeartbeat();
    await pushLocalMediaToCloud().catch(e => console.warn('[SEGUNDA-PC]', e.message));

    const prevState = readSyncState();
    const localBeforeHash = computeSyncHash(readAgencyDB());

    // 1) Señal de vida liviana (~300 bytes) que también devuelve el hash actual de la nube.
    let cloudHash = '';
    try {
      const hb = await sendCloudHeartbeat(auth);
      cloudHash = String(hb?.hash || '');
    } catch (e) {
      // Si el endpoint nuevo todavía no estuviera disponible, seguimos con sync normal.
      if (!String(e?.message || '').includes('404')) throw e;
    }

    // Si nada cambió ni en la nube ni en esta PC, NO bajamos ni subimos los ~12 MB de la base.
    if (!force && cloudHash && cloudHash === prevState.lastCloudHash && localBeforeHash === prevState.lastLocalHash) {
      writeHeartbeat({ lastSyncOk: true, lastSyncError: '' });
      return { ok: true, skipped: true, bytes: 0 };
    }

    // 2) Solo bajamos la base completa de la nube si cambió allá (o si es forzado).
    let pulled = false;
    if (force || !cloudHash || cloudHash !== prevState.lastCloudHash) {
      const sinceParam = !force && prevState.lastCloudHash ? `?since=${encodeURIComponent(prevState.lastCloudHash)}` : '';
      const r = await fetch(`${CLOUD_URL}/api/agency/sync/export${sinceParam}`, { headers: auth, signal: AbortSignal.timeout(60_000) });
      const body = await r.json().catch(() => ({}));
      if (!r.ok || !body?.success) throw new Error(`la nube respondió ${r.status} al traer la base`);
      if (body.hash) cloudHash = String(body.hash);
      if (!body.unchanged && Array.isArray(body.db?.clients)) {
        importSyncedDb(body.db);
        pulled = true;
      }
    }

    // 3) Solo subimos la base completa a la nube si el contenido local difiere del hash actual de la nube (o si es forzado).
    const localAfterDb = readAgencyDB();
    const localAfterHash = computeSyncHash(localAfterDb);
    if (!force && cloudHash && localAfterHash === cloudHash) {
      writeSyncState({ lastCloudHash: cloudHash, lastLocalHash: localAfterHash });
      writeHeartbeat({ lastSyncOk: true, lastSyncError: '' });
      return { ok: true, pulled, uploaded: false, bytes: 0 };
    }

    const light = stripDbForSync(localAfterDb);
    const gz = gzipSync(Buffer.from(JSON.stringify({ db: light })));
    const up = await fetch(`${CLOUD_URL}/api/agency/sync/import`, {
      method: 'POST',
      headers: { ...auth, 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' },
      body: gz,
      signal: AbortSignal.timeout(60_000)
    });
    const upBody = await up.json().catch(() => ({}));
    if (!up.ok) throw new Error(`la nube respondió ${up.status} al guardar (${(gz.length / 1e6).toFixed(2)} MB comprimida)`);
    const nextCloudHash = String(upBody?.hash || localAfterHash);
    writeSyncState({ lastCloudHash: nextCloudHash, lastLocalHash: localAfterHash });
    writeHeartbeat({ lastSyncOk: true, lastSyncError: '' });
    return { ok: true, pulled, uploaded: true, bytes: gz.length };
  } catch (e) {
    const msg = String(e?.message || e).slice(0, 200);
    try { writeHeartbeat({ lastSyncOk: false, lastSyncError: msg }); } catch {}
    if (Date.now() - lastSyncLog > 30 * 60_000) { lastSyncLog = Date.now(); console.warn(`[SYNC-NUBE] ${myPcId()}: ${msg}`); }
    return { ok: false, error: msg };
  } finally {
    syncBusy = false;
  }
}

// ── Actualización sola: si GitHub tiene código nuevo y este puente no está creando nada, se cierra y systemd lo
// vuelve a abrir (start-agency-bridge.sh hace git pull al arrancar). Así las dos PCs corren siempre el mismo código.
// Sin systemd (la notebook lo abre a mano) deja lanzado start-agency-bridge.sh, que espera a que se libere el puerto,
// hace git pull y vuelve a abrir el puente. KS_AUTO_UPDATE=0 lo apaga.
const AUTO_UPDATE_MS = 10 * 60_000;
let drainingSince = 0;
function relaunchAfterExit() {
  if (process.env.INVOCATION_ID || process.platform === 'win32') return; // systemd ya lo vuelve a abrir
  const log = fs.openSync(path.join(DATA_DIR, 'puente-autoactualizacion.log'), 'a');
  spawn('bash', [path.join(PROJECT_DIR, 'start-agency-bridge.sh')], { cwd: PROJECT_DIR, detached: true, stdio: ['ignore', log, log] }).unref();
}
function checkForCodeUpdate() {
  if (process.env.KS_AUTO_UPDATE === '0') return;
  if (!process.env.INVOCATION_ID && process.platform === 'win32') return;
  execFile('git', ['fetch', '-q', 'origin', 'main'], { cwd: PROJECT_DIR, timeout: 60_000 }, err => {
    if (err) return;
    execFile('git', ['rev-list', '--count', 'HEAD..origin/main'], { cwd: PROJECT_DIR, timeout: 15_000 }, (e, out) => {
      if (e || !(Number(String(out).trim()) > 0)) return;
      // Tope: si algo no termina nunca (por ejemplo una ronda de DMs larga), a los 45 min se reinicia igual
      if (!drainingSince) drainingSince = Date.now();
      if (readWorkingNow(readAgencyDB()).length && Date.now() - drainingSince < 45 * 60_000) {
        // Está creando algo: no empieza nada nuevo y se reinicia apenas termine (antes, con producción sin parar,
        // nunca quedaba libre y la PC seguía con el código viejo)
        if (!isDrainingForUpdate()) console.log('🔄 Hay código nuevo: termino lo que está en curso y me actualizo.');
        setDrainingForUpdate(true);
        setTimeout(checkForCodeUpdate, 60_000).unref();
        return;
      }
      console.log(`🔄 GitHub tiene ${String(out).trim()} cambio(s) nuevo(s): el puente se reinicia para actualizarse.`);
      try { relaunchAfterExit(); } catch (err) { console.warn('[AUTO-UPDATE] no se pudo relanzar:', err.message); return; }
      setTimeout(() => process.exit(0), 500);
    });
  });
}

export function mountPcFleetRoutes(app) {
  app.get('/api/agency/admin/pc-fleet', (req, res) => {
    res.json(fleetView(readAgencyDB()));
  });

  app.put('/api/agency/admin/pc-fleet', async (req, res) => {
    if (!isPrincipalPc()) return res.status(409).json({ success: false, error: 'La elección de PCs se cambia desde el panel de la PC principal.' });
    const b = req.body || {};
    const tasksIn = b.tasks && typeof b.tasks === 'object' ? b.tasks : {};
    let out;
    updateAgencyDB(db => {
      const fleet = normalizePcFleet(db.pcFleet);
      if (typeof b.secondEnabled === 'boolean') fleet.secondEnabled = b.secondEnabled;
      for (const t of PC_TASKS) {
        if (tasksIn[t.key] === PRINCIPAL_PC || tasksIn[t.key] === SECOND_PC) fleet.tasks[t.key] = tasksIn[t.key];
      }
      fleet.updatedAt = new Date().toISOString();
      db.pcFleet = fleet;
      // "Las dos PCs": cada una produce para la mitad de los clientes (pc-fleet.mjs → pcRunsTaskFor)
      const shareIn = b.share && typeof b.share === 'object' ? b.share : {};
      if (Object.keys(shareIn).length) {
        const share = normalizePcShare(db.pcShare);
        for (const key of SPLIT_TASKS) if (typeof shareIn[key] === 'boolean') share.tasks[key] = shareIn[key];
        if (Object.values(share.tasks).some(Boolean)) fleet.secondEnabled = true;
        share.updatedAt = fleet.updatedAt;
        db.pcShare = share;
      }
      out = db;
    });
    forgetPcFleetCache();
    // Que la segunda PC se entere enseguida (no esperar al próximo ciclo)
    syncBridgeWithCloud().catch(() => {});
    res.json(fleetView(out));
  });

  app.post('/api/agency/admin/pc-fleet/sync-now', async (req, res) => {
    const r = await syncBridgeWithCloud({ force: true });
    res.json({ success: Boolean(r.ok), ...r, view: fleetView(readAgencyDB()) });
  });

  setTimeout(() => syncBridgeWithCloud().catch(() => {}), 90_000).unref();
  startMediaMirror({ cleanup: isPrincipalPc() }); // limpia Cloudinary una sola PC
  // Respaldo de todo el material en el Google Drive de la agencia: cada PC sube lo de su propio disco (así lo que
  // solo está en la notebook también queda a salvo). Cada 20 min, hasta 300 archivos por vuelta.
  let driveBackupBusy = false;
  const driveBackupTick = async () => {
    if (driveBackupBusy || process.env.KS_DRIVE_BACKUP === '0') return;
    driveBackupBusy = true;
    try {
      const { runDriveBackup } = await import('../drive-backup.mjs');
      await runDriveBackup({ max: 300, concurrency: 2 });
    } catch (err) {
      console.warn('[RESPALDO DRIVE]', err.message);
    } finally {
      driveBackupBusy = false;
    }
  };
  setTimeout(driveBackupTick, 3 * 60_000).unref();
  setInterval(driveBackupTick, 20 * 60_000).unref();
  setInterval(checkForCodeUpdate, AUTO_UPDATE_MS).unref();
  setInterval(() => {
    const token = readCloudToken();
    if (!token || syncBusy) return;
    writeHeartbeat();
    sendCloudHeartbeat({ Authorization: `Bearer ${token}` }).catch(() => {});
  }, HEARTBEAT_EVERY_MS).unref();
  setInterval(() => syncBridgeWithCloud().catch(() => {}), SYNC_EVERY_MS).unref();
  console.log(`🖥️  Esta PC es la ${myPcId()} (${myHostName()}). Sincroniza con la nube solo si hay cambios (revisión cada ${Math.round(SYNC_EVERY_MS / 60_000)} min / ${(SYNC_EVERY_MS / 3600_000).toFixed(1)} h, señal de vida cada ${Math.round(HEARTBEAT_EVERY_MS / 60_000)} min).`);
}
