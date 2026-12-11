import { getCdpUrl } from 'playwriter';
import axios from 'axios';
import fs from 'fs';
import path from 'path';

/**
 * Resuelve dinámicamente la URL CDP correcta consultando las extensiones activas en el daemon.
 * Esto evita el error de "Multiple extensions connected. Specify extensionId" cuando hay múltiples perfiles de Chrome abiertos.
 */
async function daemonStatus(host, port) {
  try {
    const res = await axios.get(`http://${host}:${port}/extensions/status`, { timeout: 2500 });
    return { up: true, extensions: res.data?.extensions || [] };
  } catch { return { up: false, extensions: [] }; }
}

/**
 * Deja Playwriter listo: si el programa de fondo no está prendido lo arranca solo
 * y espera a que la extensión de Chrome se conecte. Devuelve un mensaje claro si falta algo.
 */
export async function ensurePlaywriterReady({ host = '127.0.0.1', port = 19988, waitMs = 25000, log = console.log } = {}) {
  let st = await daemonStatus(host, port);
  if (!st.up) {
    log('🔌 Playwriter apagado: lo prendo solo…');
    const { spawn } = await import('node:child_process');
    const child = spawn('npx', ['-y', 'playwriter@latest', 'session', 'new'], { detached: true, stdio: 'ignore', shell: process.platform === 'win32' });
    child.on('error', () => {});
    child.unref();
  }
  const until = Date.now() + waitMs;
  while (Date.now() < until) {
    st = await daemonStatus(host, port);
    if (st.up && st.extensions.length) return st;
    await new Promise(r => setTimeout(r, 1500));
  }
  if (!st.up) throw new Error('No pude prender Playwriter. En una terminal corré: npx -y playwriter@latest session new');
  throw new Error('Playwriter está prendido pero tu Chrome no está conectado: abrí Chrome, entrá a instagram.com y tocá el ícono de Playwriter en esa pestaña (tiene que quedar verde). Después probá de nuevo.');
}

/** Qué @cuenta de Instagram está abierta en la pestaña (null si no se puede saber). */
export async function detectChromeInstagramAccount(page) {
  return page.evaluate(async () => {
    try {
      const r = await fetch('/api/v1/accounts/current_user/?edit=true', { headers: { 'x-ig-app-id': '936619743392459' }, credentials: 'include' });
      const j = await r.json();
      if (j?.user?.username) return j.user.username;
    } catch {}
    const links = [...document.querySelectorAll('a[href]')];
    const profile = links.find(a => /perfil|profile/i.test(a.textContent || '') && /^\/[A-Za-z0-9._]{1,30}\/?$/.test(a.getAttribute('href') || ''));
    return profile ? profile.getAttribute('href').replace(/\//g, '') : null;
  }).catch(() => null);
}

const ACCOUNT_MAP_FILE = () => path.join(process.cwd(), '.agent', 'playwriter-accounts.json');
function readAccountMap() { try { return JSON.parse(fs.readFileSync(ACCOUNT_MAP_FILE(), 'utf8')); } catch { return {}; } }
function saveAccountMap(map) { try { fs.mkdirSync(path.dirname(ACCOUNT_MAP_FILE()), { recursive: true }); fs.writeFileSync(ACCOUNT_MAP_FILE(), JSON.stringify(map, null, 2)); } catch {} }

/** Abre cada perfil de Chrome conectado y mira qué cuenta de Instagram tiene. */
export async function scanPlaywriterAccounts({ host = '127.0.0.1', port = 19988 } = {}) {
  const { chromium } = await import('playwright');
  const st = await daemonStatus(host, port);
  const out = [];
  for (const ext of st.extensions) {
    let browser = null, page = null, created = false;
    try {
      browser = await chromium.connectOverCDP(getCdpUrl({ port, host, extensionId: ext.extensionId }));
      const ctx = browser.contexts()[0];
      page = ctx.pages().find(p => /instagram\.com/.test(p.url()));
      if (!page) {
        page = await ctx.newPage(); created = true;
        await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 45_000 }).catch(() => {});
        await page.waitForTimeout(3500);
      }
      out.push({ extensionId: ext.extensionId, account: await detectChromeInstagramAccount(page) });
    } catch (err) {
      out.push({ extensionId: ext.extensionId, account: null, error: err.message });
    } finally {
      if (created && page) await page.close().catch(() => {});
      if (browser) await browser.close().catch(() => {});
    }
  }
  const map = readAccountMap();
  for (const r of out) if (r.account) map[r.account.toLowerCase()] = r.extensionId;
  saveAccountMap(map);
  return out;
}

/** extensionId del perfil de Chrome que tiene abierta esa cuenta (o, con loggedOut, uno sin sesión). */
export async function findExtensionForAccount(account, { host = '127.0.0.1', port = 19988, loggedOut = false } = {}) {
  const want = String(account || '').replace(/^@/, '').toLowerCase();
  const st = await daemonStatus(host, port);
  const ids = st.extensions.map(e => e.extensionId);
  const cached = readAccountMap()[want];
  if (want && cached && ids.includes(cached)) return cached;
  const scan = await scanPlaywriterAccounts({ host, port });
  const hit = scan.find(r => r.account && r.account.toLowerCase() === want);
  if (hit) return hit.extensionId;
  if (loggedOut) { const free = scan.find(r => !r.account && !r.error); if (free) return free.extensionId; }
  return null;
}

export async function getPlaywriterCdpUrl(options = {}) {
  const port = options.port || 19988;
  const host = options.host || '127.0.0.1';
  if (options.account) {
    const st = await daemonStatus(host, port);
    if (st.extensions.length > 1) {
      const id = await findExtensionForAccount(options.account, { host, port, loggedOut: options.loggedOut });
      if (id) return getCdpUrl({ port, host, extensionId: id });
      throw new Error(`Ningún perfil de Chrome conectado tiene abierta @${String(options.account).replace(/^@/, '')}. Abrí su perfil, tocá el ícono de Playwriter (verde) y reintentá.`);
    }
  }
  try {
    const res = await axios.get(`http://${host}:${port}/extensions/status`, { timeout: 3000 });
    const extensions = res.data.extensions;
    if (extensions && extensions.length > 0) {
      // Priorizar la extensión que tiene páginas/pestañas activas abiertas, o elegir la primera disponible.
      const active = extensions.find(e => e.activeTargets > 0) || extensions[0];
      console.log(`🔌 [Playwriter Helper] Conexión CDP resuelta con extensionId: "${active.extensionId}" (${active.browser || 'Browser desconocido'})`);
      return getCdpUrl({ port, host, extensionId: active.extensionId });
    }
  } catch (err) {
    console.warn(`⚠️ [Playwriter Helper] Falló la consulta de extensiones (${err.message}). Usando fallback sin extensionId.`);
  }
  return getCdpUrl({ port, host });
}
