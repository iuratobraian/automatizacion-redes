// Un perfil de Chrome por cliente: se crea solo y el bot inicia sesión con la clave cifrada del cliente.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, spawnSync } from 'child_process';
import { detectChromeInstagramAccount } from './playwriter-helper.mjs';
import { readAgencyDB, saveAgencyDB, addAdminNotification } from './agency-manager.mjs';
import { canOpenProfile, recordProfileOpened } from './chrome-bot-memory.mjs';

export const PLAYWRITER_STORE_URL = 'https://chromewebstore.google.com/detail/playwriter/jfeammnjpkecdekppnclgkkffahnhfhe';

function findChrome() {
  const list = process.platform === 'darwin'
    ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
    : process.platform === 'win32'
      ? [path.join(process.env['PROGRAMFILES'] || 'C:\\Program Files', 'Google/Chrome/Application/chrome.exe'),
         path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Google/Chrome/Application/chrome.exe'),
         path.join(process.env.LOCALAPPDATA || '', 'Google/Chrome/Application/chrome.exe')]
      : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/opt/google/chrome/chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  const found = list.find(p => p && fs.existsSync(p));
  if (found) return found;
  // Chrome instalado como Flatpak (com.google.Chrome) — se abre con "flatpak run".
  if (process.platform === 'linux') {
    try {
      const r = spawnSync('flatpak', ['info', 'com.google.Chrome'], { stdio: 'ignore' });
      if (r.status === 0) return 'flatpak:com.google.Chrome';
    } catch {}
  }
  return '';
}

export function chromeProfileNameFor(client) {
  const slug = String(client.igHandle || client.name || client.id).replace(/^@/, '').replace(/[^A-Za-z0-9._-]/g, '').slice(0, 30) || client.id;
  return `KS-${slug}`;
}


/**
 * Chrome les pone "Persona 1/2/3" a los perfiles nuevos. Si Chrome está cerrado, les devuelve el nombre KS-usuario
 * (en Preferences y Local State). Con Chrome abierto no se puede tocar: lo pisaría al cerrar.
 */
export function fixKsProfileNames() {
  try {
    const roots = [path.join(os.homedir(), '.var/app/com.google.Chrome/config/google-chrome'), path.join(os.homedir(), '.config/google-chrome')];
    const running = spawnSync('pgrep', ['-f', '(/app/chrome/chrome|google-chrome|com\\.google\\.Chrome)'], { encoding: 'utf8' }).stdout.trim();
    if (running) return false;
    for (const root of roots) {
      const statePath = path.join(root, 'Local State');
      if (!fs.existsSync(statePath)) continue;
      const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
      const cache = state.profile?.info_cache || {};
      let changed = false;
      for (const dir of fs.readdirSync(root).filter(d => /^KS-/.test(d))) {
        const prefPath = path.join(root, dir, 'Preferences');
        if (fs.existsSync(prefPath)) {
          const pref = JSON.parse(fs.readFileSync(prefPath, 'utf8'));
          if (pref.profile?.name !== dir) { pref.profile = { ...(pref.profile || {}), name: dir }; fs.writeFileSync(prefPath, JSON.stringify(pref)); }
        }
        if (cache[dir] && (cache[dir].name !== dir || cache[dir].is_using_default_name !== false)) { cache[dir].name = dir; cache[dir].is_using_default_name = false; changed = true; }
      }
      if (changed) fs.writeFileSync(statePath, JSON.stringify(state));
    }
    return true;
  } catch { return false; }
}

/** Abre tu Chrome de siempre (último perfil usado) en instagram.com, para que Playwriter se conecte. */
export function openPersonalChrome() {
  const exe = findChrome();
  if (!exe) throw new Error('No encontré Google Chrome instalado en esta PC.');
  const chromeArgs = ['--no-first-run', '--no-default-browser-check', 'https://www.instagram.com/'];
  const child = exe.startsWith('flatpak:')
    ? spawn('flatpak', ['run', exe.slice(8), ...chromeArgs], { detached: true, stdio: 'ignore' })
    : spawn(exe, chromeArgs, { detached: true, stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
  return exe;
}

const lastOpened = new Map(); // clientId -> timestamp: no volver a abrir ventanas/pestañas si ya se abrió hace poco

/**
 * Abre Chrome con el perfil del cliente (si no existe, Chrome lo crea).
 * La primera vez abre la tienda de Playwriter + Instagram; después solo instagram.com, y como máximo 1 vez cada 15 min
 * (antes abría pestañas de login una y otra vez en cada reintento del bot).
 */
export function openClientChromeProfile(client, { force = false } = {}) {
  const exe = findChrome();
  if (!exe) throw new Error('No encontré Google Chrome instalado en esta PC.');
  const profile = client.chromeProfile?.name || chromeProfileNameFor(client);
  const handle = String(client.igHandle || profile).replace(/^@/, '').toLowerCase();
  const recent = Date.now() - (lastOpened.get(client.id) || 0) < 15 * 60_000;
  if (recent && !force) return { profile, chrome: exe, home: os.homedir(), skipped: true };
  if (!force) {
    const gate = canOpenProfile(handle, { force: false, minOpenIntervalMs: 2 * 60_000 });
    if (!gate.allowed) return { profile, chrome: exe, home: os.homedir(), skipped: true, reason: gate.reason };
  }
  lastOpened.set(client.id, Date.now());
  fixKsProfileNames();
  if (process.platform === 'linux') {
    try {
      const chromeRoot = exe.startsWith('flatpak:')
        ? path.join(os.homedir(), '.var/app/com.google.Chrome/config/google-chrome')
        : path.join(os.homedir(), '.config/google-chrome');
      const profileDir = path.join(chromeRoot, profile);
      if (!fs.existsSync(profileDir)) {
        fs.mkdirSync(profileDir, { recursive: true });
        fs.writeFileSync(path.join(profileDir, 'Preferences'), JSON.stringify({ profile: { name: profile } }));
      }
    } catch {}
  }
  let urls = ['https://www.instagram.com/'];
  try {
    const db = readAgencyDB();
    const c = db.clients.find(x => x.id === client.id);
    if (c && !c.chromeProfile?.firstOpenedAt) {
      urls = [PLAYWRITER_STORE_URL, 'https://www.instagram.com/'];
      c.chromeProfile = { ...(c.chromeProfile || {}), name: profile, firstOpenedAt: new Date().toISOString() };
      saveAgencyDB(db);
    }
  } catch {}
  const chromeArgs = [`--profile-directory=${profile}`, '--no-first-run', '--no-default-browser-check', ...urls];
  const child = exe.startsWith('flatpak:')
    ? spawn('flatpak', ['run', exe.slice(8), ...chromeArgs], { detached: true, stdio: 'ignore' })
    : spawn(exe, chromeArgs, { detached: true, stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
  recordProfileOpened(handle, { profileName: profile });
  return { profile, chrome: exe, home: os.homedir() };
}

/** Avisa en el panel admin que hay que tocar el ícono de Playwriter en el perfil del cliente (una sola notificación sin leer por cliente). */
export function notifyPlaywriterSetup(client) {
  try {
    const db = readAgencyDB();
    db.notifications = Array.isArray(db.notifications) ? db.notifications : [];
    if (db.notifications.some(n => n.type === 'playwriter_setup' && n.clientId === client.id && !n.read)) return;
    addAdminNotification(db, {
      clientId: client.id,
      clientName: client.businessName || client.name || client.igHandle,
      type: 'playwriter_setup',
      message: `🧩 Acción tuya: en el perfil de Chrome "${client.chromeProfile?.name || chromeProfileNameFor(client)}" tocá el ícono de Playwriter en la pestaña de Instagram (que quede verde). Sin eso el bot no puede trabajar con @${String(client.igHandle || '').replace(/^@/, '')}.`
    });
    saveAgencyDB(db);
  } catch {}
}

/** Marca como resueltos los avisos de Playwriter de ese cliente (ya se conectó). */
export function resolvePlaywriterSetup(client) {
  try {
    const db = readAgencyDB();
    let changed = false;
    for (const n of db.notifications || []) if (n.type === 'playwriter_setup' && n.clientId === client.id && !n.read) { n.read = true; changed = true; }
    if (changed) saveAgencyDB(db);
  } catch {}
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

/**
 * Inicia sesión en Instagram dentro del perfil del cliente (conectado por Playwriter).
 * Si Instagram pide aprobar desde el celular o un código, espera hasta 5 minutos.
 */
/** Inicia sesión en Instagram en una pestaña ya abierta. Devuelve { ok } o lanza error claro. */
export async function loginInstagramOnPage(page, handle, { username, password }, onLog = () => {}) {
  try {
    await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await sleep(3500);
    let current = await detectChromeInstagramAccount(page);
    if (current && current.toLowerCase() === handle.toLowerCase()) { onLog(`✅ @${handle} ya estaba conectada en su perfil.`); return { ok: true, already: true }; }
    if (current) throw new Error(`Ese perfil de Chrome ya tiene abierta otra cuenta (@${current}). Usá un perfil vacío.`);

    const USER_SEL = 'input[name="username"], input[name="email"], input[autocomplete="username"], input[aria-label*="usuario" i], input[aria-label*="username" i], input[aria-label*="correo" i], input[aria-label*="email" i], input[aria-label*="teléfono" i], input[aria-label*="phone" i]';
    const PASS_SEL = 'input[name="password"], input[name="pass"], input[type="password"], input[autocomplete="current-password"]';
    const dismissPopups = async () => {
      for (const t of ['Permitir todas las cookies', 'Permitir cookies esenciales y opcionales', 'Allow all cookies', 'Allow essential and optional cookies', 'Aceptar todo', 'Accept all', 'Rechazar cookies opcionales', 'Decline optional cookies']) {
        const b = page.getByRole('button', { name: t }).first();
        if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await sleep(800); break; }
      }
    };
    // El formulario puede tardar o no aparecer (pestaña en segundo plano, cookies, página en blanco): hasta 4 intentos.
    let user = null;
    // Instagram a veces ya muestra el formulario en la página de inicio: usarlo sin navegar.
    const formInDom = () => page.evaluate(() => {
      const u = document.querySelector('input[name="username"], input[name="email"], input[autocomplete^="username"]');
      return Boolean(u && document.querySelector('input[type="password"]'));
    }).catch(() => false);
    for (let attempt = 1; attempt <= 4 && !user; attempt++) {
      if (!(attempt === 1 && await formInDom())) {
        await page.goto('https://www.instagram.com/accounts/login/', { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => {});
      }
      await page.bringToFront().catch(() => {});
      await sleep(2500 + attempt * 1500);
      await dismissPopups();
      // Si Instagram muestra "Continuar como…" / "Usar otro perfil", pasar al formulario normal.
      for (const t of ['Usar otro perfil', 'Switch accounts', 'Use another profile', 'Iniciar sesión', 'Log in', 'Log into another account']) {
        if (await page.locator(USER_SEL).first().isVisible().catch(() => false)) break;
        const b = page.getByRole('button', { name: t }).first();
        const l = page.getByRole('link', { name: t }).first();
        if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await sleep(1500); }
        else if (await l.isVisible().catch(() => false)) { await l.click().catch(() => {}); await sleep(1500); }
      }
      const cand = page.locator(USER_SEL).first();
      try { await cand.waitFor({ state: 'visible', timeout: 20_000 }); user = cand; }
      catch {
        // Pestaña en segundo plano: el campo existe pero Chrome no lo "pinta". Traerla al frente y probar de nuevo.
        if (await formInDom()) {
          await page.bringToFront().catch(() => {});
          await page.evaluate(() => window.focus()).catch(() => {});
          try { await cand.waitFor({ state: 'visible', timeout: 8_000 }); user = cand; break; } catch {}
        }
        onLog(`⚠️ El formulario de Instagram no apareció (intento ${attempt}/4). Reintento…`);
        const dir = path.join(os.tmpdir(), 'ks-chrome-login');
        try { fs.mkdirSync(dir, { recursive: true }); } catch {}
        try { await page.screenshot({ path: path.join(dir, `${handle}-intento${attempt}.png`), timeout: 10_000 }); } catch {}
        // Si no se puede sacar captura, guardar al menos qué dice la página
        try {
          const info = await page.evaluate(() => `${location.href}\n${(document.body?.innerText || '(página vacía)').slice(0, 1500)}`);
          fs.writeFileSync(path.join(dir, `${handle}-intento${attempt}.txt`), info);
        } catch {}
      }
    }
    if (!user) throw new Error('Instagram no mostró el formulario de inicio de sesión en el perfil del cliente. Mirá la ventana de Chrome del cliente: si hay un aviso o verificación, resolvelo y reintentá (captura en ' + path.join(os.tmpdir(), 'ks-chrome-login') + ').');
    onLog('⌨️ Escribiendo usuario y contraseña…');
    await user.click();
    await user.fill('').catch(() => {});
    await user.pressSequentially(username || handle, { delay: 70 + Math.floor(Math.random() * 60) });
    await sleep(600 + Math.random() * 800);
    const pass = page.locator(PASS_SEL).first();
    await pass.waitFor({ state: 'visible', timeout: 15_000 });
    await pass.click();
    await pass.pressSequentially(password, { delay: 70 + Math.floor(Math.random() * 60) });
    await sleep(800 + Math.random() * 900);
    await page.keyboard.press('Enter');

    const until = Date.now() + 5 * 60_000;
    let warned = false;
    while (Date.now() < until) {
      await sleep(3000);
      const url = page.url();
      const wrong = await page.locator('text=/contraseña.*incorrecta|password.*incorrect|was incorrect/i').first().isVisible().catch(() => false);
      if (wrong) throw new Error('Instagram dice que la contraseña es incorrecta. Pedile al cliente que la vuelva a cargar en su panel.');
      if (/challenge|two_factor|checkpoint|auth_platform/i.test(url)) {
        if (!warned) { onLog('📱 Instagram pide confirmar: el cliente tiene que aprobar el inicio de sesión desde su celular o pasarte el código. Espero hasta 5 minutos…'); warned = true; }
        continue;
      }
      if (/onetap|accounts\/login\/?$/.test(url) === false || /onetap/.test(url)) {
        for (const t of ['Guardar información', 'Save info', 'Guardar']) {
          const b = page.getByRole('button', { name: t }).first();
          if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await sleep(2000); break; }
        }
        current = await detectChromeInstagramAccount(page);
        if (current && current.toLowerCase() === handle.toLowerCase()) {
          onLog(`✅ Sesión iniciada: @${handle} quedó conectada en su perfil de Chrome.`);
          return { ok: true };
        }
      }
    }
    throw new Error('Pasaron 5 minutos sin poder entrar. Si Instagram pidió un código o aprobación, que el cliente lo confirme y reintentá.');
  } finally {}
}

export async function loginClientInChrome(client, { username, password }, onLog = () => {}) {
  const { chromium } = await import('playwright');
  const { ensurePlaywriterReady, getPlaywriterCdpUrl, findExtensionForAccount } = await import('./playwriter-helper.mjs');
  const handle = String(client.igHandle || username).replace(/^@/, '');
  onLog('🔎 Buscando el perfil de Chrome del cliente…');
  let extId = null;
  const extUntil = Date.now() + 4 * 60_000;
  let told = false;
  while (!extId && Date.now() < extUntil) {
    try { await ensurePlaywriterReady({ log: onLog, waitMs: 8000, account: handle }); extId = await findExtensionForAccount(handle, { loggedOut: true }); } catch (e) { if (!told) { onLog('⏳ Esperando que agregues Playwriter en la ventana del cliente y toques su ícono (verde)…'); told = true; } }
    if (!extId) await sleep(4000);
  }
  if (!extId) notifyPlaywriterSetup(client);
  if (!extId) throw new Error('No encuentro el perfil nuevo conectado. En la ventana del cliente tocá el ícono de Playwriter (que quede verde) y reintentá.');
  const { getCdpUrl } = await import('playwriter');
  const browser = await chromium.connectOverCDP(getCdpUrl({ port: 19988, host: '127.0.0.1', extensionId: extId }));
  const ctx = browser.contexts()[0];
  const page = await ctx.newPage();
  try {
    const r = await loginInstagramOnPage(page, handle, { username, password }, onLog);
    resolvePlaywriterSetup(client);
    await findExtensionForAccount(handle).catch(() => {}); // guarda qué perfil es de quién
    return r;
  } finally {
    await page.close().catch(() => {});
    await browser.close().catch(() => {});
  }
}

/**
 * Deja abierto el perfil de Chrome del cliente (lo abre solo si hace falta) y espera a que su Playwriter se conecte.
 * Devuelve el extensionId de ese perfil o null si en el tiempo dado no se conectó.
 */
export async function ensureClientChromeOpen(client, { waitMs = 90_000, onLog = () => {}, loggedOut = false, onOpenedWindow = null } = {}) {
  const { findExtensionForAccount, daemonStatus } = await import('./playwriter-helper.mjs');
  const handle = String(client.igHandle || '').replace(/^@/, '');
  const profileName = client.chromeProfile?.name || chromeProfileNameFor(client);
  let id = await findExtensionForAccount(handle, { loggedOut: false, allowOpenTabs: false }).catch(() => null);
  if (id) { resolvePlaywriterSetup(client); return id; }
  const beforeSt = await daemonStatus().catch(() => ({ extensions: [] }));
  const beforeIds = new Set((beforeSt.extensions || []).map(e => e.extensionId));
  onLog(`🪟 Abriendo el perfil de Chrome "${profileName}" para @${handle}…`);
  const opened = openClientChromeProfile(client, { force: true });
  if (!opened?.skipped) onOpenedWindow?.(profileName);
  const until = Date.now() + waitMs;
  while (Date.now() < until) {
    await sleep(4000);
    id = await findExtensionForAccount(handle, { loggedOut: false, allowOpenTabs: false }).catch(() => null);
    if (id) { resolvePlaywriterSetup(client); return id; }
    if (loggedOut) {
      const st = await daemonStatus().catch(() => ({ extensions: [] }));
      const added = (st.extensions || []).find(e => !beforeIds.has(e.extensionId));
      if (added) {
        resolvePlaywriterSetup(client);
        return added.extensionId;
      }
      id = await findExtensionForAccount(handle, { loggedOut: true, allowOpenTabs: false, requireIgTabForLoggedOut: true }).catch(() => null);
      if (id) { resolvePlaywriterSetup(client); return id; }
    }
  }
  notifyPlaywriterSetup(client);
  return null;
}
