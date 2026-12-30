// public-drive-upload.mjs — Link público para publicar, desde el Google Drive de la agencia.
// Instagram necesita bajar cada foto/video desde un link público. Antes eso era Cloudinary; si Cloudinary bloquea
// la cuenta, se sube a la carpeta pública de Drive ("Para publicar…"): la nube (que guarda la llave de Drive)
// prepara la subida y este puente le manda los bytes directo a Google. Lo viejo de esa carpeta se borra solo.
import fs from 'fs';
import path from 'path';
import { DATA_DIR } from './agency-manager.mjs';

const MIME_BY_EXT = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif',
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.m4v': 'video/mp4', '.webm': 'video/webm'
};

/** Espera máxima de la subida: 10 min, o más si el archivo es grande (alcanza con 1,6 Mbps de subida). */
export function uploadTimeoutMs(bytes) {
  return Math.max(10 * 60_000, Math.ceil((Number(bytes) || 0) / 200_000) * 1000);
}

export function mimeForFile(file) {
  return MIME_BY_EXT[path.extname(String(file || '')).toLowerCase()] || '';
}

/** Link directo de Drive que se baja sin pantalla de confirmación. El `name` del final deja ver la extensión
 *  (así el publicador sabe si es foto o video); Google lo ignora. */
export function publicDriveMediaUrl(fileId, filename) {
  const name = path.basename(String(filename || 'archivo')).replace(/[^\w.-]+/g, '_') || 'archivo';
  return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t&name=${encodeURIComponent(name)}`;
}

function readCloudToken() {
  try {
    return String(JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'remote-queue-auth.json'), 'utf8')).cloudToken || '').trim();
  } catch { return ''; }
}

/** Sube un archivo local a la carpeta pública de Drive y devuelve { url, fileId }. */
export async function uploadToPublicDrive(file, {
  fetchImpl = globalThis.fetch,
  cloudUrl = String(process.env.AGENCY_CLOUD_URL || 'https://autredes.vercel.app').replace(/\/+$/, ''),
  cloudToken = readCloudToken()
} = {}) {
  if (!cloudToken) throw new Error('Falta la sesión con la nube para subir a Google Drive.');
  const mimeType = mimeForFile(file);
  if (!mimeType) throw new Error(`Tipo de archivo no soportado para Drive: ${path.basename(file)}`);
  const buf = fs.readFileSync(file);
  const name = path.basename(file);
  const r = await fetchImpl(`${cloudUrl}/api/agency/admin/drive/public-upload-session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cloudToken}` },
    body: JSON.stringify({ name, mimeType, size: buf.length }),
    signal: AbortSignal.timeout(60_000)
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d?.sessionUrl) throw new Error(d?.error || `La nube no preparó la subida a Drive (HTTP ${r.status}).`);
  const put = await fetchImpl(d.sessionUrl, {
    method: 'PUT',
    headers: { 'Content-Type': mimeType },
    body: buf,
    signal: AbortSignal.timeout(uploadTimeoutMs(buf.length))
  });
  const meta = await put.json().catch(() => ({}));
  if (!put.ok || !meta?.id) throw new Error(meta?.error?.message || `Google Drive no recibió "${name}" (HTTP ${put.status}).`);
  return { url: publicDriveMediaUrl(meta.id, name), fileId: meta.id };
}

/** Baja un archivo de internet (ej. video de Google Fotos) a una carpeta temporal, lo sube a Drive y lo borra. */
export async function uploadRemoteToPublicDrive(url, { ext = '.mp4', fetchImpl = globalThis.fetch, ...opts } = {}) {
  const tmpDir = path.join(DATA_DIR, 'tmp-publicar');
  fs.mkdirSync(tmpDir, { recursive: true });
  const tmp = path.join(tmpDir, `remoto-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`);
  try {
    const r = await fetchImpl(url, { redirect: 'follow', signal: AbortSignal.timeout(5 * 60_000) });
    if (!r.ok) throw new Error(`No se pudo bajar el archivo (HTTP ${r.status}).`);
    fs.writeFileSync(tmp, Buffer.from(await r.arrayBuffer()));
    return await uploadToPublicDrive(tmp, { fetchImpl, ...opts });
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

// Cuentas de Cloudinary que hoy no entregan (401/403): se revisa cada 10 min.
const deniedClouds = new Map(); // cuenta → { denied, at }
export async function cloudinaryUrlIsDenied(url, fetchImpl = globalThis.fetch) {
  const cloud = String(url || '').match(/^https:\/\/res\.cloudinary\.com\/([^/]+)\//i)?.[1];
  if (!cloud) return false;
  const hit = deniedClouds.get(cloud);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.denied;
  let status = 0;
  try { status = (await fetchImpl(url, { method: 'HEAD', signal: AbortSignal.timeout(15_000) })).status; } catch {}
  const denied = status === 401 || status === 403;
  if (denied || (status >= 200 && status < 300)) deniedClouds.set(cloud, { denied, at: Date.now() });
  return denied;
}

export function resetDeniedCloudsForTests() { deniedClouds.clear(); }
