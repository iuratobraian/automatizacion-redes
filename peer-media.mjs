/**
 * peer-media.mjs — Archivos que se crearon en la otra PC.
 *
 * Primero se busca la copia que la PC dueña subió a la nube (mediaMirror); si no hay, se le pide a la otra PC.
 * La base se sincroniza por la nube, pero los videos y fotos que produce cada PC quedan en SU disco
 * (/media/profiles/…, /agency-uploads/…, /media/historias-animadas/…). La otra PC veía la publicación sin su archivo.
 * Cada puente anota en la base su dirección de la red local (`pcLan`, clave propia: la nube conserva las claves
 * que no conoce) y, si le piden un archivo que no tiene, lo trae de la otra PC y lo entrega tal cual.
 */
import os from 'os';
import { Readable } from 'stream';
import { readAgencyDB, getClientProfileSlug } from './agency-manager.mjs';
import { myPcId } from './pc-roles.mjs';
import { PRINCIPAL_PC, SECOND_PC, PC_OFFLINE_MS } from './karen-agency-vercel/api/_shared/pc-fleet.mjs';
import { mirrorKey } from './cloud-media-mirror.mjs';

const PEER_HEADER = 'x-ks-peer';
// Solo direcciones privadas de la red de la casa: la dirección viaja por la nube y no debe poder apuntar afuera
const LAN_URL_RE = /^http:\/\/(10\.\d{1,3}|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}:\d{2,5}$/;

export const isValidLanUrl = url => LAN_URL_RE.test(String(url || ''));

export function myLanUrl(port = process.env.AGENCY_PORT || 5680) {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      const url = `http://${a.address}:${port}`;
      if (isValidLanUrl(url)) return url;
    }
  }
  return '';
}

/** Une dos copias de `pcLan`: por PC, la anotación más nueva. */
export function mergePcLan(a, b) {
  const out = {};
  for (const pc of [PRINCIPAL_PC, SECOND_PC]) {
    const x = a?.[pc];
    const y = b?.[pc];
    const ok = v => v && isValidLanUrl(v.url);
    const pick = !ok(x) ? (ok(y) ? y : null) : !ok(y) ? x : (String(y.at || '') > String(x.at || '') ? y : x);
    if (pick) out[pc] = { url: pick.url, at: String(pick.at || '') };
  }
  return Object.keys(out).length ? out : undefined;
}

/** La otra PC, si anotó su dirección y dio señales hace poco. */
export function peerLanUrl(db, me = myPcId(), now = Date.now()) {
  const other = me === PRINCIPAL_PC ? SECOND_PC : PRINCIPAL_PC;
  const entry = db?.pcLan?.[other];
  if (!entry || !isValidLanUrl(entry.url)) return '';
  const seen = Date.parse(db?.pcFleet?.status?.[other]?.lastSeenAt || entry.at || '') || 0;
  return now - seen < PC_OFFLINE_MS ? entry.url : '';
}

// La base pesa varios MB: se relee cada minuto como mucho
let cache = { at: 0, peer: '', mirror: {}, tokenById: new Map(), tokenBySlug: new Map() };
function peerInfo() {
  if (Date.now() - cache.at < 60_000) return cache;
  try {
    const db = readAgencyDB();
    cache = {
      at: Date.now(),
      peer: peerLanUrl(db),
      mirror: db.mediaMirror || {},
      tokenById: new Map((db.clients || []).map(c => [String(c.id), c.token])),
      tokenBySlug: new Map((db.clients || []).map(c => [getClientProfileSlug(c), c.token]))
    };
  } catch { cache = { ...cache, at: Date.now() }; }
  return cache;
}

/**
 * Middleware que va DESPUÉS del estático: solo llega acá lo que no está en el disco.
 * `kind`: 'uploads' (/agency-uploads/<clientId>/…), 'profiles' (/media/profiles/<slug>/…) o 'media' (resto de /media).
 * La otra PC pide el token del cliente dueño del archivo (el mismo en las dos bases).
 */
export function peerMediaFallback(kind) {
  return async (req, res, next) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || req.headers[PEER_HEADER]) return next();
    const info = peerInfo();
    // 1) Copia en la nube (cloud-media-mirror.mjs): funciona aunque la otra PC esté apagada
    const cloudCopy = info.mirror[mirrorKey(req.originalUrl)]?.url;
    if (cloudCopy && /^https:\/\/(res\.cloudinary\.com|lh3\.googleusercontent\.com|drive\.usercontent\.google\.com)\//i.test(cloudCopy)) return res.redirect(302, cloudCopy);
    // 2) La otra PC por la red de la casa (si su puerto está abierto)
    if (!info.peer) return next();
    let url;
    try { url = new URL(req.originalUrl, info.peer); } catch { return next(); }
    url.searchParams.delete('token');
    const first = decodeURIComponent(String(req.path || '').split('/')[1] || '');
    const token = kind === 'uploads' ? info.tokenById.get(first) : kind === 'profiles' ? info.tokenBySlug.get(first) : '';
    if (kind !== 'media' && !token) return next();
    if (token) url.searchParams.set('token', token);
    const headers = { [PEER_HEADER]: '1' };
    if (req.headers.range) headers.range = req.headers.range;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000); // solo para que conteste; el video puede tardar más en bajar
    let upstream;
    try {
      upstream = await fetch(url, { method: req.method, headers, signal: ctrl.signal });
    } catch { clearTimeout(timer); return next(); }
    clearTimeout(timer);
    if (![200, 206, 304].includes(upstream.status)) return next();
    res.status(upstream.status);
    for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag', 'cache-control']) {
      const v = upstream.headers.get(h);
      if (v) res.setHeader(h, v);
    }
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    if (!upstream.body || req.method === 'HEAD') return res.end();
    const body = Readable.fromWeb(upstream.body);
    body.on('error', () => res.destroy());
    req.on('close', () => body.destroy());
    body.pipe(res);
  };
}
