/**
 * Capturas de cada prospecto nuevo: su perfil de Instagram y su web (si tiene web propia o tienda).
 * Se guardan en .agent/prospect-shots/<usuario>-ig.jpg y <usuario>-web.jpg y el panel las muestra en la carpeta.
 *
 * Lo usan agency-prospect-hunter.mjs (búsqueda automática) y tools/prospectos.mjs (IAs y carga a mano).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export const SHOTS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '.agent', 'prospect-shots');
const USER_RE = /^[a-z0-9._]{1,30}$/;
export const SHOT_FILE_RE = /^[a-z0-9._]{1,30}-(ig|web)\.jpg$/;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/** Ruta segura del archivo de captura (null si el usuario o el tipo no son válidos). */
export function shotFile(username, kind) {
  const u = String(username || '').toLowerCase();
  if (!USER_RE.test(u) || !['ig', 'web'].includes(kind)) return null;
  return `${u}-${kind}.jpg`;
}

const PRIVATE_HOST_RE = /^(localhost|0\.0\.0\.0|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[|\d+$|[^.]+$)|\.(local|internal|lan|home)$/i;

/**
 * URL de la web a capturar: solo si el link de la bio es una web propia o tienda (no WhatsApp,
 * Linktree ni redes), con http/https y a un dominio público.
 */
export function websiteToCapture(externalUrl = '', webPresence = '') {
  if (!['landing', 'store'].includes(webPresence)) return '';
  let raw = String(externalUrl || '').trim();
  if (!raw) return '';
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  try {
    const u = new URL(raw);
    if (!['http:', 'https:'].includes(u.protocol) || PRIVATE_HOST_RE.test(u.hostname)) return '';
    return u.href;
  } catch { return ''; }
}

/**
 * Saca las capturas con una pestaña ya abierta (Playwright). Nunca tira error: lo que no se pudo
 * capturar simplemente no aparece. Devuelve { ig?, web?, at }.
 */
export async function captureProspectShots(page, { username, externalUrl, webPresence } = {}) {
  const igFile = shotFile(username, 'ig');
  if (!page || !igFile) return {};
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  const shots = {};
  const u = String(username).toLowerCase();
  try {
    if (!new RegExp(`instagram\\.com/${u.replace(/\./g, '\\.')}/?(\\?|$)`, 'i').test(page.url())) {
      await page.goto(`https://www.instagram.com/${u}/`, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    }
    await sleep(3000);
    await page.screenshot({ path: path.join(SHOTS_DIR, igFile), type: 'jpeg', quality: 70 });
    shots.ig = igFile;
  } catch { /* sin captura de Instagram */ }
  const site = websiteToCapture(externalUrl, webPresence);
  if (site) {
    try {
      await page.goto(site, { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await sleep(3500);
      // Si la web redirigió a la red local (router, otra PC), no se captura
      if (!websiteToCapture(page.url(), 'landing')) throw new Error('redirección a una dirección local');
      const webFile = shotFile(username, 'web');
      await page.screenshot({ path: path.join(SHOTS_DIR, webFile), type: 'jpeg', quality: 70 });
      shots.web = webFile;
      shots.webUrl = site;
    } catch { /* la web no cargó */ }
  }
  if (shots.ig || shots.web) shots.at = new Date().toISOString();
  return shots;
}
