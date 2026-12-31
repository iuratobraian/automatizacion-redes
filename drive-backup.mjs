// drive-backup.mjs — Respaldo de TODO el material de los clientes en el Google Drive de la agencia.
// Cada archivo que está en el disco de esta PC (propio o copia de lo que está en Cloudinary) se sube a la carpeta del
// cliente en Drive (Karen Studio Agencia/Clientes/<cliente>/…) y queda anotado en el material como `driveBackup`.
// La nube guarda la llave de Drive y prepara cada subida; esta PC manda los bytes directo a Google (igual que
// public-drive-upload.mjs). `driveBackup` es aparte de `driveFileId`: la limpieza automática de Drive (Publicados a
// los 30 días) no toca los respaldos.
// Uso: node drive-backup.mjs [--max=N] [--client=<id>]   (sin --max respalda todo lo pendiente)
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { readAgencyDB, updateAgencyDB, CLIENT_UPLOADS_DIR, DATA_DIR } from './agency-manager.mjs';
import { buildLocalCopyIndex, cloudIdOf } from './cloud-local-copy.mjs';
import { mimeForFile, uploadTimeoutMs } from './public-drive-upload.mjs';
// La misma clave que usa la nube para encontrar el respaldo de cada archivo de un post
import { postMediaKey } from './karen-agency-vercel/api/_shared/drive-media.mjs';
export { postMediaKey };

const LOG_FILE = path.join(DATA_DIR, 'logs', 'drive-backup.log');

function log(line) {
  const text = `[${new Date().toISOString()}] ${line}`;
  console.log(text);
  try { fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true }); fs.appendFileSync(LOG_FILE, `${text}\n`); } catch {}
}

function readCloudToken() {
  try { return String(JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'remote-queue-auth.json'), 'utf8')).cloudToken || '').trim(); } catch { return ''; }
}

/** Carpeta del cliente en Drive según el material (misma regla que la nube: avatar/logo → Identidad, banco → Biblioteca). */
export function backupFolderFor(u) {
  if (!u || typeof u !== 'object') return 'material';
  if (u.reusable === true || u.driveProtected === true) return 'reutilizable';
  const cat = String(u.category || '').toLowerCase();
  const fmt = String(u.targetFormat || '').toLowerCase();
  const grp = String(u.groupId || '').toLowerCase();
  if (['avatar', 'mi_clon', 'logo', 'identity', 'identidad'].includes(cat) || fmt === 'logo_business' || u.isAvatarHook || u.isCloneVideo
    || grp === 'folder_avatar' || grp === 'folder_mi_clon') return 'identidad';
  if (fmt === 'photo_bank' || cat === 'reutilizable' || cat === 'reusable') return 'reutilizable';
  return 'material';
}

/** Material pendiente de respaldo con su archivo en esta PC: [{ clientId, uploadId, file, folder, name }]. */
export function pendingBackups(db, { uploadsDir = CLIENT_UPLOADS_DIR, index = buildLocalCopyIndex(db), onlyClient = '' } = {}) {
  const out = [];
  const root = path.resolve(uploadsDir);
  for (const c of db?.clients || []) {
    if (onlyClient && c.id !== onlyClient) continue;
    for (const u of c.uploads || []) {
      if (!u || u.status === 'trashed' || u.driveBackup?.fileId) continue;
      let file = '';
      const fn = path.basename(String(u.filename || ''));
      if (fn) {
        const p = path.resolve(root, String(c.id), fn);
        if (p.startsWith(root + path.sep) && fs.existsSync(p)) file = p;
      }
      if (!file && /res\.cloudinary\.com/i.test(String(u.url || ''))) file = index.get(cloudIdOf(u.url)) || '';
      if (!file || !mimeForFile(file)) continue;
      out.push({ clientId: c.id, uploadId: u.id, file, folder: backupFolderFor(u), name: path.basename(file) });
    }
    // Archivos terminados de cada post (reels, historias, carruseles de la Fábrica): sin esto, si se pierde la nube de
    // fotos se pierde lo ya armado y programado. Lo que es un material ya se respalda arriba.
    const uploadCloudIds = new Set((c.uploads || []).map(u => cloudIdOf(u?.url)).filter(Boolean));
    for (const p of c.posts || []) {
      if (!p || ['discarded', 'trashed', 'deleted', 'rejected'].includes(String(p.status || ''))) continue;
      const urls = (Array.isArray(p.mediaUrls) && p.mediaUrls.length ? p.mediaUrls : [p.mediaUrl]).filter(Boolean);
      urls.forEach((m, i) => {
        const key = postMediaKey(m, i);
        if (p.driveBackups?.[key]?.fileId) return;
        const cid = cloudIdOf(m);
        if (cid && uploadCloudIds.has(cid)) return;
        let file = '';
        if (urls.length === 1 && p.localFilePath) {
          const lp = path.resolve(String(p.localFilePath));
          if (fs.existsSync(lp)) file = lp;
        }
        if (!file && cid) file = index.get(cid) || '';
        if (!file || !mimeForFile(file)) return;
        out.push({ clientId: c.id, postId: p.id, mediaKey: key, file, folder: 'publicados', name: path.basename(file) });
      });
    }
  }
  return out;
}

async function uploadOne(item, { cloudUrl, cloudToken, fetchImpl = globalThis.fetch }) {
  const mimeType = mimeForFile(item.file);
  const size = fs.statSync(item.file).size;
  const r = await fetchImpl(`${cloudUrl}/api/agency/admin/drive/upload-session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cloudToken}` },
    body: JSON.stringify({ clientId: item.clientId, folder: item.folder, name: item.name, mimeType, size }),
    signal: AbortSignal.timeout(60_000)
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d?.sessionUrl) throw new Error(d?.error || `La nube no preparó la subida (HTTP ${r.status}).`);
  const put = await fetchImpl(d.sessionUrl, {
    method: 'PUT',
    headers: { 'Content-Type': mimeType },
    body: fs.readFileSync(item.file),
    signal: AbortSignal.timeout(uploadTimeoutMs(size))
  });
  const meta = await put.json().catch(() => ({}));
  if (!put.ok || !meta?.id) throw new Error(meta?.error?.message || `Drive no recibió el archivo (HTTP ${put.status}).`);
  return { fileId: meta.id, folder: item.folder, size, at: new Date().toISOString() };
}

/** Una vuelta de respaldo. Devuelve { done, failed, pending }. */
export async function runDriveBackup({ max = Infinity, onlyClient = '', concurrency = 3,
  cloudUrl = String(process.env.AGENCY_CLOUD_URL || 'https://autredes.vercel.app').replace(/\/+$/, ''),
  cloudToken = readCloudToken(), fetchImpl = globalThis.fetch } = {}) {
  if (!cloudToken) throw new Error('Falta la sesión con la nube (remote-queue-auth.json) para subir a Google Drive.');
  // Un solo respaldo a la vez en esta PC (el del puente y uno lanzado a mano subirían lo mismo dos veces).
  const lockFile = path.join(DATA_DIR, 'drive-backup.lock');
  try {
    const cur = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
    let alive = false;
    try { process.kill(Number(cur.pid), 0); alive = true; } catch {}
    if (alive && Number(cur.pid) !== process.pid) return { done: 0, failed: 0, pending: -1, busy: true };
  } catch {}
  fs.writeFileSync(lockFile, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
  try {
    return await runDriveBackupLocked({ max, onlyClient, concurrency, cloudUrl, cloudToken, fetchImpl });
  } finally {
    try { if (JSON.parse(fs.readFileSync(lockFile, 'utf8')).pid === process.pid) fs.rmSync(lockFile, { force: true }); } catch {}
  }
}

async function runDriveBackupLocked({ max, onlyClient, concurrency, cloudUrl, cloudToken, fetchImpl }) {
  const list = pendingBackups(readAgencyDB(), { onlyClient }).slice(0, max);
  let done = 0;
  let failed = 0;
  let next = 0;
  let stopAll = '';
  const worker = async () => {
    while (!stopAll && next < list.length) {
      const item = list[next++];
      try {
        const backup = await uploadOne(item, { cloudUrl, cloudToken, fetchImpl });
        updateAgencyDB((db) => {
          const c = (db.clients || []).find(x => x.id === item.clientId);
          if (item.postId) {
            const p = (c?.posts || []).find(x => x.id === item.postId);
            if (p) p.driveBackups = { ...(p.driveBackups || {}), [item.mediaKey]: backup };
            return;
          }
          const u = (c?.uploads || []).find(x => x.id === item.uploadId);
          if (u) u.driveBackup = backup;
        });
        done++;
        if (done % 25 === 0) log(`☁️ Respaldo en Drive: ${done}/${list.length} subidos (${failed} con error).`);
      } catch (err) {
        failed++;
        log(`⚠️ ${item.clientId} ${item.name}: ${err.message}`);
        // Sin sesión o sin Drive conectado: no tiene sentido seguir intentando con el resto.
        if (/sesi[oó]n|conectaste|HTTP 401|HTTP 403|Admin authentication/i.test(err.message)) stopAll = err.message;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
  if (stopAll) log(`🛑 Respaldo frenado: ${stopAll}`);
  if (list.length) log(`✅ Vuelta de respaldo: ${done} subidos, ${failed} con error, ${Math.max(0, list.length - done - failed)} sin intentar.`);
  return { done, failed, pending: list.length - done };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (k) => process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1] || '';
  runDriveBackup({ max: Number(arg('max')) || Infinity, onlyClient: arg('client') })
    .then(() => process.exit(0))
    .catch(err => { log(`❌ ${err.message}`); process.exit(1); });
}
