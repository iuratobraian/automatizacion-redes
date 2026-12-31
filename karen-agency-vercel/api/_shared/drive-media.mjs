// drive-media.mjs — Respaldo en Google Drive de cada material y de cada archivo de post (lo sube drive-backup.mjs desde
// las PCs y queda anotado en `upload.driveBackup` / `post.driveBackups[clave]`). Desde acá se encuentra el archivo de
// Drive que corresponde a un link original (Cloudinary o ruta de la PC) para mostrar su miniatura o abrirlo en Drive.

const CLOUD_ID_RE = /^https:\/\/res\.cloudinary\.com\/[^?#]*\/([^/?#]+?)(?:\.[a-z0-9]+)?(?:[?#].*)?$/i;

/** Id de Cloudinary (último tramo del link, sin extensión), o ''. */
export function cloudIdOf(url) {
  return String(url || '').match(CLOUD_ID_RE)?.[1] || '';
}

function baseName(p) {
  return String(p || '').split(/[?#]/)[0].split('/').pop() || '';
}

/** Clave de un archivo dentro de un post: el id de Cloudinary, o su posición y nombre si es un archivo de una PC. */
export function postMediaKey(url, i = 0) {
  return cloudIdOf(url) || `${i}:${baseName(url)}`.slice(0, 120);
}

/** Ruta de la PC (/agency-uploads/…, /media/…) sin origen ni parámetros, o ''. Acepta el link de media-mirror. */
export function localKeyOf(url) {
  let s = String(url || '').trim();
  const mirror = s.match(/\/api\/agency\/media-mirror\?(?:[^#]*&)?p=([^&#]+)/);
  if (mirror) { try { s = decodeURIComponent(mirror[1]); } catch { return ''; } }
  s = s.replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0];
  try { s = decodeURIComponent(s); } catch {}
  if (!/^\/(agency-uploads|media)\//.test(s) || s.includes('..')) return '';
  return s;
}

/** Clave de búsqueda de un link: `c:<id de Cloudinary>` o `l:<ruta de la PC>`. */
export function mediaLookupKey(url) {
  const id = cloudIdOf(url);
  if (id) return `c:${id}`;
  const local = localKeyOf(url);
  return local ? `l:${local}` : '';
}

/** Índice link → id de archivo de Drive con todo lo respaldado. */
export function buildDriveMediaIndex(db) {
  const map = new Map();
  const put = (url, fileId) => { const k = mediaLookupKey(url); if (k && fileId && !map.has(k)) map.set(k, String(fileId)); };
  for (const c of db?.clients || []) {
    for (const u of c?.uploads || []) {
      const fid = u?.driveBackup?.fileId || u?.driveFileId;
      if (!fid) continue;
      put(u.url, fid);
      put(u.thumbnailUrl, fid);
      if (u.filename) put(`/agency-uploads/${c.id}/${baseName(u.filename)}`, fid);
    }
    for (const p of c?.posts || []) {
      if (!p?.driveBackups) continue;
      const urls = (Array.isArray(p.mediaUrls) && p.mediaUrls.length ? p.mediaUrls : [p.mediaUrl]).filter(Boolean);
      urls.forEach((m, i) => {
        const fid = p.driveBackups[postMediaKey(m, i)]?.fileId;
        put(m, fid);
        if (i === 0) put(p.thumbnailUrl, fid);
      });
    }
  }
  return map;
}

const indexCache = new WeakMap();
/** Id del archivo de Drive que respalda ese link, o ''. */
export function driveFileIdFor(db, url) {
  const k = mediaLookupKey(url);
  if (!k || !db || typeof db !== 'object') return '';
  let idx = indexCache.get(db);
  if (!idx) { idx = buildDriveMediaIndex(db); indexCache.set(db, idx); }
  return idx.get(k) || '';
}

export function driveViewUrl(fileId) {
  return `https://drive.google.com/file/d/${encodeURIComponent(String(fileId))}/view`;
}

/** Miniatura del archivo de Drive (imagen o cuadro del video) de ~`size` px: { buf, type } o null. */
export async function fetchDriveThumbnail(accessToken, fileId, size = 480, fetchFn = fetch) {
  if (!accessToken || !/^[A-Za-z0-9_-]{10,200}$/.test(String(fileId || ''))) return null;
  const auth = { Authorization: `Bearer ${accessToken}` };
  const meta = await fetchFn(`https://www.googleapis.com/drive/v3/files/${fileId}?fields=thumbnailLink&supportsAllDrives=true`, { headers: auth });
  if (!meta.ok) return null;
  const link = String((await meta.json().catch(() => ({})))?.thumbnailLink || '');
  if (!/^https:\/\/[a-z0-9.-]+\.(googleusercontent|google)\.com\//i.test(link)) return null;
  const sized = /=s\d+(-[a-z]+)?$/i.test(link) ? link.replace(/=s\d+(-[a-z]+)?$/i, `=s${size}`) : `${link}=s${size}`;
  let img = await fetchFn(sized, { headers: auth });
  if (!img.ok) img = await fetchFn(sized);
  if (!img.ok) return null;
  const type = String(img.headers.get('content-type') || 'image/jpeg');
  if (!/^image\//i.test(type)) return null;
  return { buf: Buffer.from(await img.arrayBuffer()), type };
}
