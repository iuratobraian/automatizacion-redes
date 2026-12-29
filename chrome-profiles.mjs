// Un perfil de Chrome por cliente: se crea solo y el bot inicia sesión con la clave cifrada del cliente.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, spawnSync } from 'child_process';
import { detectChromeInstagramAccount } from './playwriter-helper.mjs';
import { readAgencyDB, saveAgencyDB, addAdminNotification, DATA_DIR } from './agency-manager.mjs';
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
    if (isChromeProcessRunning()) return false;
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
          let prefChanged = false;
          if (pref.profile?.name !== dir) {
            pref.profile = { ...(pref.profile || {}), name: dir };
            prefChanged = true;
          }
          // Evita que Chrome restaure pestañas viejas (ej. "Preparando el bot…") en cada arranque con restore_on_startup=1.
          if (pref.session?.restore_on_startup === 1) {
            pref.session = { ...(pref.session || {}), restore_on_startup: 5 };
            prefChanged = true;
          }
          if (prefChanged) fs.writeFileSync(prefPath, JSON.stringify(pref));
        }
        if (cache[dir] && (cache[dir].name !== dir || cache[dir].is_using_default_name !== false)) { cache[dir].name = dir; cache[dir].is_using_default_name = false; changed = true; }
      }
      if (changed) fs.writeFileSync(statePath, JSON.stringify(state));
    }
    return true;
  } catch { return false; }
}

/* ── Chrome solo mientras hay una tarea ──
 * Los bots abren Chrome para una tarea y al terminar lo cierran (no queda Instagram abierto cargando la PC).
 * Antes solo cerraban sus pestañas: la ventana y el proceso de Chrome seguían vivos.
 * Se anota quién abrió Chrome: lo que abrís vos desde el panel (manual) no se cierra durante 30 minutos.
 * KS_KEEP_CHROME_OPEN=1 desactiva el cierre automático. */
const LAUNCHES_FILE = () => path.join(DATA_DIR, 'chrome-launches.json');
const MANUAL_GRACE_MS = 30 * 60_000;

function readLaunches() { try { return JSON.parse(fs.readFileSync(LAUNCHES_FILE(), 'utf8')) || {}; } catch { return {}; } }
function recordChromeLaunch(by, profile = '') {
  try {
    const data = readLaunches();
    const now = Date.now();
    data[by === 'manual' ? 'lastManualOpenAt' : 'lastBotOpenAt'] = now;
    data.lastProfile = profile;
    if (by !== 'manual' && profile) {
      data.botProfiles = { ...(data.botProfiles && typeof data.botProfiles === 'object' ? data.botProfiles : {}), [profile]: now };
    }
    fs.mkdirSync(path.dirname(LAUNCHES_FILE()), { recursive: true });
    fs.writeFileSync(LAUNCHES_FILE(), JSON.stringify(data));
  } catch {}
}

function clearBotProfiles(profiles = null, beforeMs = Infinity) {
  try {
    const data = readLaunches();
    if (!data.botProfiles) return;
    if (!profiles) {
      for (const [p, ts] of Object.entries(data.botProfiles)) {
        if (!ts || ts <= beforeMs) delete data.botProfiles[p];
      }
    } else {
      for (const p of profiles) {
        if (!data.botProfiles[p] || data.botProfiles[p] <= beforeMs) delete data.botProfiles[p];
      }
    }
    fs.writeFileSync(LAUNCHES_FILE(), JSON.stringify(data));
  } catch {}
}

/** Marca en la pestaña de arranque: así se reconoce el Chrome que abrió un bot. */
export const BOT_START_MARK = 'ks-bot-start';

/**
 * Pestaña de arranque del bot (en vez de instagram.com): Playwriter abre su propia pestaña de trabajo igual,
 * así que esta no carga nada. Se cierra sola cuando lleva 15 s tapada por otra pestaña de su ventana (la del bot):
 * al terminar el bot no queda ninguna pestaña suelta y la ventana se cierra con la última pestaña del bot.
 */
export function botStartPageUrl() {
  const html = '<!doctype html><meta charset="utf-8"><title>Bot: preparando…</title>'
    + '<body style="font:16px sans-serif;color:#666;padding:2em">Preparando el bot… esta pestaña se cierra sola.'
    + `<script>/*${BOT_START_MARK}*/let t=0;const c=()=>{clearTimeout(t);if(document.visibilityState==='hidden')t=setTimeout(()=>window.close(),15000)};`
    + "document.addEventListener('visibilitychange',c);c();</script>";
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

/** Procesos principales de Chrome que abrieron los bots (perfil KS-…, pestaña de arranque del bot o instagram.com). */
export function listBotChromeProcesses() {
  if (process.platform !== 'linux' && process.platform !== 'darwin') return [];
  const out = spawnSync('ps', ['-eo', 'pid=,etimes=,args='], { encoding: 'utf8' }).stdout || '';
  const list = [];
  for (const line of out.split('\n')) {
    const m = line.trim().match(/^(\d+)\s+(\d+)\s+(.+)$/);
    if (!m) continue;
    const [, pid, etimes, args] = m;
    // Solo el proceso principal: sin --type= (pestañas/GPU), y no los envoltorios de flatpak/bwrap.
    if (/--type=|crashpad|(?:^|\/|\s)(?:bwrap|flatpak)(?:\s|$)/.test(args)) continue;
    if (!/(^|\/)(chrome|google-chrome(-stable)?|chromium(-browser)?|Google Chrome)(\s|$)/.test(args)) continue;
    const profile = (args.match(/--profile-directory=(\S+)/) || [])[1] || '';
    if (!/^KS-/.test(profile) && !args.includes('https://www.instagram.com/') && !args.includes(BOT_START_MARK)) continue;
    list.push({ pid: Number(pid), uptimeSec: Number(etimes), profile });
  }
  return list;
}

function chromeTurnBusy() {
  try {
    const cur = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'playwriter-turn.json'), 'utf8'));
    const slots = Array.isArray(cur?.slots) ? cur.slots : (cur?.pid ? [cur] : []);
    const now = Date.now();
    return slots.some(s => {
      if (!s?.pid || s.pid === process.pid || now - (s.at || 0) > 20 * 60_000) return false;
      try { process.kill(s.pid, 0); return true; } catch { return false; }
    });
  } catch { return false; }
}

/**
 * Cierra el Chrome de los bots si nadie lo está usando: sin bot con el turno de Chrome, sin pestañas
 * controladas por Playwriter y sin una apertura manual reciente. Devuelve cuántos procesos cerró.
 */
export async function closeIdleBotChrome({ log = () => {}, minUptimeSec = 0 } = {}) {
  if (process.env.KS_KEEP_CHROME_OPEN === '1') return 0;
  const procs = listBotChromeProcesses().filter(p => p.uptimeSec >= minUptimeSec);
  if (!procs.length) return 0;
  const launches = readLaunches();
  const now = Date.now();
  if (now - (launches.lastManualOpenAt || 0) < MANUAL_GRACE_MS) return 0;
  if (now - (launches.lastBotOpenAt || 0) < 15_000) return 0;
  if (chromeTurnBusy()) return 0;
  try {
    const { daemonStatus } = await import('./playwriter-helper.mjs');
    const st = await daemonStatus();
    if (!st?.up) return 0;
    if ((st.extensions || []).some(e => Number(e.activeTargets) > 0)) return 0;
  } catch { return 0; }
  // Re-verificar justo antes de matar para evitar condición de carrera con otro bot que recién arranca.
  const latestLaunches = readLaunches();
  const nowAfter = Date.now();
  if (nowAfter - (latestLaunches.lastManualOpenAt || 0) < MANUAL_GRACE_MS) return 0;
  if (nowAfter - (latestLaunches.lastBotOpenAt || 0) < 15_000) return 0;
  if (chromeTurnBusy()) return 0;
  let closed = 0;
  for (const p of procs) {
    try { process.kill(p.pid, 'SIGTERM'); closed++; } catch {}
  }
  const names = procs.map(p => p.profile).filter(Boolean).join(', ');
  if (closed) {
    clearBotProfiles(procs.map(p => p.profile).filter(Boolean), now);
    log(`🧹 Cerré Chrome${names ? ` (${names})` : ''}: no hay tareas de Instagram en curso.`);
  }
  return closed;
}

/** Vigilante del puente: cada minuto, si Chrome quedó abierto sin tarea en dos revisiones seguidas, lo cierra. */
export function startIdleChromeReaper({ intervalMs = 60_000, log = console.log } = {}) {
  let idleSince = 0;
  const tick = async () => {
    try {
      if (!listBotChromeProcesses().length) { idleSince = 0; return; }
      const busy = chromeTurnBusy() || Date.now() - (readLaunches().lastManualOpenAt || 0) < MANUAL_GRACE_MS;
      if (busy) { idleSince = 0; return; }
      if (!idleSince) { idleSince = Date.now(); return; } // primera vez que lo ve ocioso: espera una vuelta más
      const n = await closeIdleBotChrome({ log, minUptimeSec: 120 });
      if (n) idleSince = 0;
    } catch {}
  };
  const timer = setInterval(tick, intervalMs);
  timer.unref?.();
  return timer;
}

/** Verifica si ya hay un proceso principal de Chrome abierto (opcionalmente de un perfil KS-… específico). */
export function isChromeProcessRunning(profileName = '') {
  if (process.platform !== 'linux' && process.platform !== 'darwin') return false;
  try {
    const out = spawnSync('ps', ['-eo', 'args='], { encoding: 'utf8' }).stdout || '';
    for (const line of out.split('\n')) {
      const args = line.trim();
      if (!args) continue;
      if (/--type=|crashpad|(?:^|\/|\s)(?:bwrap|flatpak)(?:\s|$)/.test(args)) continue;
      if (!/(^|\/)(chrome|google-chrome(-stable)?|chromium(-browser)?|Google Chrome)(\s|$)/.test(args)) continue;
      if (!profileName) return true;
      const profile = (args.match(/--profile-directory=(\S+)/) || [])[1] || '';
      if (profile === profileName) return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Devuelve true cuando un bot debe abrir Chrome minimizado (por defecto sí, salvo KS_MINIMIZE_CHROME=0).
 */
export function shouldMinimizeBotChrome(explicit) {
  if (explicit !== undefined) return Boolean(explicit);
  return process.env.KS_MINIMIZE_CHROME !== '0';
}

/**
 * En KDE Wayland, Chromium ignora --start-minimized porque xdg-shell no permite
 * iniciar ventanas minimizadas desde la app. Instala un script temporal en KWin
 * que minimiza la primera ventana NUEVA de Google Chrome apenas aparece, sin
 * tocar Brave ni ventanas de Chrome que ya estaban abiertas.
 */
export function armKwinMinimizeNewChrome({ durationMs = 20_000, log = () => {} } = {}) {
  if (process.platform !== 'linux') return null;
  if (!/kde/i.test(process.env.XDG_CURRENT_DESKTOP || '') && !/wayland/i.test(process.env.XDG_SESSION_TYPE || '')) return null;
  const pluginName = `ks_min_chrome_${process.pid}_${Date.now()}`;
  const scriptPath = path.join(os.tmpdir(), `${pluginName}.js`);
  const js = [
    '(function(){',
    '  var list = (typeof workspace.windowList === "function") ? workspace.windowList() : [];',
    '  var existing = {};',
    '  for (var i = 0; i < list.length; i++) { existing[String(list[i].internalId)] = true; }',
    '  var handledId = "";',
    '  var addedAt = 0;',
    '  var done = false;',
    '  function isTarget(w) {',
    '    if (!w) return false;',
    '    var id = String(w.internalId);',
    '    if (existing[id]) return false;',
    '    var cls = String(w.resourceClass || "").toLowerCase();',
    '    var name = String(w.resourceName || "").toLowerCase();',
    '    return cls.indexOf("google-chrome") !== -1 || cls.indexOf("chromium") !== -1 || name.indexOf("google-chrome") !== -1 || name.indexOf("chromium") !== -1;',
    '  }',
    '  function onAdded(w) {',
    '    if (done || !isTarget(w)) return;',
    '    handledId = String(w.internalId);',
    '    addedAt = Date.now();',
    '    done = true;',
    '    try { w.minimized = true; } catch (e) {}',
    '    try { workspace.windowAdded.disconnect(onAdded); } catch (e) {}',
    '  }',
    '  function onActivated(w) {',
    '    if (!handledId || !w || String(w.internalId) !== handledId) return;',
    '    try { workspace.windowActivated.disconnect(onActivated); } catch (e) {}',
    '    // Solo re-minimizar el robo de foco del arranque (primeros 4 s): si lo abrís vos después, se respeta.',
    '    if (Date.now() - addedAt > 4000) return;',
    '    try { w.minimized = true; } catch (e) {}',
    '  }',
    '  try { workspace.windowAdded.connect(onAdded); } catch (e) {}',
    '  try { workspace.windowActivated.connect(onActivated); } catch (e) {}',
    '})();'
  ].join('\n');
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    clearTimeout(timer);
    try { spawnSync('gdbus', ['call', '--session', '--dest', 'org.kde.KWin', '--object-path', '/Scripting', '--method', 'org.kde.kwin.Scripting.unloadScript', pluginName], { stdio: 'ignore', timeout: 2000 }); } catch {}
    try { fs.unlinkSync(scriptPath); } catch {}
  };
  let timer = null;
  try {
    fs.writeFileSync(scriptPath, js, 'utf8');
    const load = spawnSync('gdbus', ['call', '--session', '--dest', 'org.kde.KWin', '--object-path', '/Scripting', '--method', 'org.kde.kwin.Scripting.loadScript', scriptPath, pluginName], { encoding: 'utf8', timeout: 2500 });
    if (load.status !== 0) {
      cleanup();
      return null;
    }
    spawnSync('gdbus', ['call', '--session', '--dest', 'org.kde.KWin', '--object-path', '/Scripting', '--method', 'org.kde.kwin.Scripting.start'], { stdio: 'ignore', timeout: 2500 });
    log('🗕 KWin listo para minimizar la ventana nueva de Chrome apenas aparezca.');
    timer = setTimeout(cleanup, durationMs);
    timer.unref?.();
    process.once('exit', cleanup);
    return cleanup;
  } catch {
    cleanup();
    return null;
  }
}

/** Abre tu Chrome de siempre (último perfil usado) con la pestaña de arranque del bot, para que Playwriter se conecte. */
export function openPersonalChrome({ skipIfRunning = true, minimized } = {}) {
  if (skipIfRunning && isChromeProcessRunning()) return null;
  const exe = findChrome();
  if (!exe) throw new Error('No encontré Google Chrome instalado en esta PC.');
  const doMinimize = shouldMinimizeBotChrome(minimized);
  recordChromeLaunch('bot');
  if (doMinimize) armKwinMinimizeNewChrome();
  const chromeArgs = ['--no-first-run', '--no-default-browser-check', '--hide-crash-restore-bubble', ...(doMinimize ? ['--start-minimized'] : []), botStartPageUrl()];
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
 * Con `blank` (lo usa el bot) arranca con la pestaña de arranque en vez de instagram.com: Playwriter abre su propia pestaña.
 */
export function openClientChromeProfile(client, { force = false, manual = false, blank = false, skipInstagram = false, minimized } = {}) {
  const exe = findChrome();
  if (!exe) throw new Error('No encontré Google Chrome instalado en esta PC.');
  const doMinimize = !manual && shouldMinimizeBotChrome(minimized);
  const profile = client.chromeProfile?.name || chromeProfileNameFor(client);
  const handle = String(client.igHandle || profile).replace(/^@/, '').toLowerCase();
  // Si el bot pide abrir en modo blank y ese perfil ya está abierto (o Chrome ya corre y se abrió hace poco:
  // en multi-perfil ps solo muestra el primer --profile-directory=), no volver a disparar otra pestaña.
  const recentlyOpenedBotProfile = isChromeProcessRunning()
    && Date.now() - (readLaunches().botProfiles?.[profile] || 0) < 2 * 60_000;
  if (blank && !manual && (isChromeProcessRunning(profile) || recentlyOpenedBotProfile)) {
    return { profile, chrome: exe, home: os.homedir(), skipped: true, reason: 'already_running' };
  }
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
        fs.writeFileSync(path.join(profileDir, 'Preferences'), JSON.stringify({ profile: { name: profile }, session: { restore_on_startup: 5 } }));
      }
    } catch {}
  }
  // Para perfiles KS-* en modo blank no abrir data:text/html ("Preparando el bot…"): Chrome bloquea window.close()
  // en pestañas abiertas por CLI y terminan acumulándose. listBotChromeProcesses() ya reconoce el perfil por --profile-directory=KS-*.
  let urls = (blank || skipInstagram) && !manual ? (/^KS-/.test(profile) ? [] : [botStartPageUrl()]) : ['https://www.instagram.com/'];
  try {
    const db = readAgencyDB();
    const c = db.clients.find(x => x.id === client.id);
    if (c && !c.chromeProfile?.firstOpenedAt) {
      urls = skipInstagram ? [PLAYWRITER_STORE_URL] : [PLAYWRITER_STORE_URL, 'https://www.instagram.com/'];
      c.chromeProfile = { ...(c.chromeProfile || {}), name: profile, firstOpenedAt: new Date().toISOString() };
      saveAgencyDB(db);
    }
  } catch {}
  recordChromeLaunch(manual ? 'manual' : 'bot', profile);
  if (doMinimize) armKwinMinimizeNewChrome();
  const chromeArgs = [`--profile-directory=${profile}`, '--no-first-run', '--no-default-browser-check', '--hide-crash-restore-bubble', ...(doMinimize ? ['--start-minimized'] : []), ...urls];
  const child = exe.startsWith('flatpak:')
    ? spawn('flatpak', ['run', exe.slice(8), ...chromeArgs], { detached: true, stdio: 'ignore' })
    : spawn(exe, chromeArgs, { detached: true, stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
  recordProfileOpened(handle, { profileName: profile });
  return { profile, chrome: exe, home: os.homedir() };
}

/** Busca un cliente en la DB local por id o @usuario de Instagram. */
function findClientForHelp(db, { client = null, account = '' } = {}) {
  const clients = Array.isArray(db?.clients) ? db.clients : [];
  if (client?.id) {
    const byId = clients.find(c => c.id === client.id);
    if (byId) return byId;
  }
  const handle = String(account || client?.igHandle || '').replace(/^@+/, '').trim().toLowerCase();
  if (handle) {
    const byHandle = clients.find(c => String(c.igHandle || '').replace(/^@+/, '').trim().toLowerCase() === handle);
    if (byHandle) return byHandle;
  }
  return client || null;
}

/**
 * Deja un aviso persistente de ayuda humana para el panel de la agencia (popup + campana).
 * Evita duplicar avisos sin leer del mismo cliente/motivo/bot.
 */
export function notifyBotHelp({ client = null, account = '', bot = 'Bot', reason = 'needs_help', message = '', profileName = '' } = {}) {
  try {
    const db = readAgencyDB();
    db.notifications = Array.isArray(db.notifications) ? db.notifications : [];
    const target = findClientForHelp(db, { client, account });
    const handle = String(account || target?.igHandle || '').replace(/^@+/, '').trim();
    const clientId = target?.id || null;
    const clientName = target?.businessName || target?.name || (handle ? `@${handle}` : bot);
    const resolvedProfile = profileName || target?.chromeProfile?.name || (target ? chromeProfileNameFor(target) : (handle ? `KS-${handle}` : ''));
    const cleanReason = String(reason || 'needs_help').slice(0, 60);
    const cleanBot = String(bot || 'Bot').slice(0, 60);
    const dup = db.notifications.some(n => (
      !n.read
      && (n.type === 'bot_help' || (cleanReason === 'playwriter_setup' && n.type === 'playwriter_setup'))
      && (n.clientId || null) === clientId
      && String(n.handle || '').toLowerCase() === handle.toLowerCase()
      && String(n.helpReason || n.type || '') === cleanReason
      && String(n.bot || '') === cleanBot
    ));
    if (dup) return false;
    addAdminNotification(db, {
      clientId,
      clientName,
      type: cleanReason === 'playwriter_setup' ? 'playwriter_setup' : 'bot_help',
      helpReason: cleanReason,
      bot: cleanBot,
      handle,
      profileName: resolvedProfile,
      needsHumanHelp: true,
      message: String(message || `${cleanBot} necesita tu ayuda en el perfil "${resolvedProfile || 'Chrome'}".`).slice(0, 500)
    });
    saveAgencyDB(db);
    return true;
  } catch {
    return false;
  }
}

/**
 * Marca como resueltos los avisos de ayuda pendientes del bot/cliente cuando ya se pudo conectar o seguir.
 */
export function resolveBotHelp({ client = null, account = '', bot = '', reason = '' } = {}) {
  try {
    const db = readAgencyDB();
    const target = findClientForHelp(db, { client, account });
    const handle = String(account || target?.igHandle || '').replace(/^@+/, '').trim().toLowerCase();
    const clientId = target?.id || null;
    let changed = false;
    const nowIso = new Date().toISOString();
    for (const n of db.notifications || []) {
      if (n.read) continue;
      if (n.type !== 'bot_help' && n.type !== 'playwriter_setup' && !n.needsHumanHelp) continue;
      const sameClient = Boolean(clientId && n.clientId === clientId);
      const sameHandle = Boolean(handle && String(n.handle || '').toLowerCase() === handle);
      if (!sameClient && !sameHandle) continue;
      if (bot && n.bot && String(n.bot) !== String(bot)) continue;
      if (reason && n.helpReason && String(n.helpReason) !== String(reason)) continue;
      n.read = true;
      n.resolvedAt = nowIso;
      changed = true;
    }
    if (changed) saveAgencyDB(db);
    return changed;
  } catch {
    return false;
  }
}

/** Avisa en el panel admin que hay que tocar el ícono de Playwriter en el perfil del cliente (una sola notificación sin leer por cliente). */
export function notifyPlaywriterSetup(client, { skipInstagram = false, serviceLabel = '' } = {}) {
  const profile = client.chromeProfile?.name || chromeProfileNameFor(client);
  const handle = String(client.igHandle || '').replace(/^@/, '');
  const where = skipInstagram ? (serviceLabel || 'la pestaña del bot') : 'la pestaña de Instagram';
  return notifyBotHelp({
    client,
    account: handle,
    bot: 'Chrome / Playwriter',
    reason: 'playwriter_setup',
    profileName: profile,
    message: `En el perfil de Chrome "${profile}" falta activar Playwriter (ícono en verde en ${where}). Sin eso el bot no puede trabajar con @${handle}.`
  });
}

/** Marca como resueltos los avisos de Playwriter de ese cliente (ya se conectó). */
export function resolvePlaywriterSetup(client) {
  return resolveBotHelp({ client, reason: 'playwriter_setup' });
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
    if (!user) {
      notifyBotHelp({
        account: handle,
        bot: 'Inicio de sesión IG',
        reason: 'login_required',
        message: `Instagram no mostró el formulario de ingreso para @${handle}. Abrí el perfil en Chrome, resolvé el aviso o verificación y reintentá.`
      });
      throw new Error('Instagram no mostró el formulario de inicio de sesión en el perfil del cliente. Mirá la ventana de Chrome del cliente: si hay un aviso o verificación, resolvelo y reintentá (captura en ' + path.join(os.tmpdir(), 'ks-chrome-login') + ').');
    }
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
      if (wrong) {
        notifyBotHelp({
          account: handle,
          bot: 'Inicio de sesión IG',
          reason: 'login_required',
          message: `Instagram rechazó la contraseña de @${handle}. Hay que actualizarla en el panel del cliente.`
        });
        throw new Error('Instagram dice que la contraseña es incorrecta. Pedile al cliente que la vuelva a cargar en su panel.');
      }
      if (/challenge|two_factor|checkpoint|auth_platform/i.test(url)) {
        if (!warned) {
          onLog('📱 Instagram pide confirmar: el cliente tiene que aprobar el inicio de sesión desde su celular o pasarte el código. Espero hasta 5 minutos…');
          notifyBotHelp({
            account: handle,
            bot: 'Inicio de sesión IG',
            reason: 'challenge',
            message: `Instagram pidió confirmar el ingreso de @${handle} (aprobación desde el celular o código). El bot espera hasta 5 minutos.`
          });
          warned = true;
        }
        continue;
      }
      if (/onetap|accounts\/login\/?$/.test(url) === false || /onetap/.test(url)) {
        for (const t of ['Guardar información', 'Save info', 'Guardar']) {
          const b = page.getByRole('button', { name: t }).first();
          if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await sleep(2000); break; }
        }
        current = await detectChromeInstagramAccount(page);
        if (current && current.toLowerCase() === handle.toLowerCase()) {
          resolveBotHelp({ account: handle });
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
export async function ensureClientChromeOpen(client, { waitMs = 90_000, onLog = () => {}, loggedOut = false, onOpenedWindow = null, skipInstagram = false, serviceLabel = '', minimized } = {}) {
  const { findExtensionForAccount, daemonStatus } = await import('./playwriter-helper.mjs');
  const { rememberProfileBinding, loadBotMemory } = await import('./chrome-bot-memory.mjs');
  const handle = String(client.igHandle || '').replace(/^@/, '');
  const handleLower = handle.toLowerCase();
  const profileName = client.chromeProfile?.name || chromeProfileNameFor(client);
  const doMinimize = shouldMinimizeBotChrome(minimized);
  let id = await findExtensionForAccount(handle, { loggedOut: false, allowOpenTabs: false, skipInstagram }).catch(() => null);
  if (id) { resolvePlaywriterSetup(client); return id; }
  const beforeSt = await daemonStatus().catch(() => ({ extensions: [] }));
  const beforeIds = new Set((beforeSt.extensions || []).map(e => e.extensionId));
  onLog(`🪟 Abriendo el perfil de Chrome "${profileName}" para @${handle}${serviceLabel ? ` (${serviceLabel})` : ''}${doMinimize ? ' (minimizado)' : ''}…`);
  const opened = openClientChromeProfile(client, { force: true, blank: !loggedOut, skipInstagram, minimized: doMinimize });
  if (!opened?.skipped) onOpenedWindow?.(profileName);
  const isBoundToOther = (ext) => {
    if (!ext?.stableKey) return false;
    try {
      const accounts = loadBotMemory()?.accounts || {};
      for (const [accKey, info] of Object.entries(accounts)) {
        if (accKey === handleLower || info?.profileName === profileName) continue;
        if (info?.stableKey && info.stableKey === ext.stableKey) return true;
      }
    } catch {}
    return false;
  };
  const until = Date.now() + waitMs;
  while (Date.now() < until) {
    await sleep(4000);
    id = await findExtensionForAccount(handle, { loggedOut: false, allowOpenTabs: false, skipInstagram }).catch(() => null);
    if (id) { resolvePlaywriterSetup(client); return id; }
    if (loggedOut || skipInstagram) {
      const st = await daemonStatus().catch(() => ({ extensions: [] }));
      const addedList = (st.extensions || []).filter(e => !beforeIds.has(e.extensionId) && (!skipInstagram || !isBoundToOther(e)));
      if (addedList.length === 1) {
        const added = addedList[0];
        if (skipInstagram) {
          rememberProfileBinding(handle, { stableKey: added.stableKey || '', extensionId: added.extensionId });
        }
        resolvePlaywriterSetup(client);
        return added.extensionId;
      }
      if (loggedOut) {
        id = await findExtensionForAccount(handle, { loggedOut: true, allowOpenTabs: false, requireIgTabForLoggedOut: true }).catch(() => null);
        if (id) { resolvePlaywriterSetup(client); return id; }
      }
    }
  }
  notifyPlaywriterSetup(client, { skipInstagram, serviceLabel });
  return null;
}
