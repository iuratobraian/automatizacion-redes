import { getCdpUrl } from 'playwriter';
import axios from 'axios';
import fs from 'fs';
import path from 'path';
import { DATA_DIR } from './agency-manager.mjs';
import {
  canOpenProfile,
  getStableKeyForAccount,
  recommendedWaitMs,
  recordConnectFailure,
  recordConnectSuccess,
  rememberProfileBinding
} from './chrome-bot-memory.mjs';

const openedByBotExtensions = new Map();

export function markOpenedByBot(extensionId, meta = {}) {
  if (!extensionId) return;
  openedByBotExtensions.set(extensionId, { ...meta, openedAt: Date.now() });
}

export function wasOpenedByBot(extensionId) {
  return Boolean(extensionId && openedByBotExtensions.has(extensionId));
}

/**
 * Intenta minimizar la ventana de Chrome del bot vía CDP (Browser.setWindowBounds).
 * Funciona como respaldo cuando el compositor ignora --start-minimized. Nunca tira error si no está soportado.
 */
export async function minimizeChromeWindow(context, page, { log = () => {} } = {}) {
  if (!context || !page) return false;
  let cdp = null;
  try {
    cdp = await context.newCDPSession(page);
    const { windowId } = await cdp.send('Browser.getWindowForTarget');
    if (!windowId) return false;
    await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } });
    log('🗕 Ventana de Chrome del bot minimizada.');
    return true;
  } catch (err) {
    const msg = String(err?.message || err);
    if (/Target\.attachToTarget is not supported|Only Playwriter\.\* methods/i.test(msg)) {
      log('ℹ️ Ventana de Chrome lista (minimizado automático no disponible en esta versión de Playwriter).');
      return false;
    }
    log(`⚠️ No pude minimizar Chrome por CDP (${msg}).`);
    return false;
  } finally {
    if (cdp) await cdp.detach().catch(() => {});
  }
}

/**
 * Cierra únicamente la ventana del perfil de Chrome que el propio bot abrió al terminar su tarea.
 * Nunca toca ventanas que el usuario ya tenía abiertas por su cuenta.
 */
export async function closeBotChromeWindow(browser, context, { extensionId = '', account = '', log = console.log } = {}) {
  if (!extensionId || !openedByBotExtensions.has(extensionId)) return false;
  const meta = openedByBotExtensions.get(extensionId);
  openedByBotExtensions.delete(extensionId);
  try {
    if (hasOtherActiveChromeTurn()) {
      openedByBotExtensions.set(extensionId, meta);
      if (browser) await browser.close().catch(() => {});
      log(`ℹ️ Otro bot sigue usando Chrome: dejo abierta la ventana de @${String(account || meta?.account || extensionId).replace(/^@/, '')} (solo cerré mis pestañas).`);
      return false;
    }
    const pages = context?.pages ? context.pages() : [];
    await Promise.all(pages.map(p => p.close().catch(() => {})));
    if (browser) await browser.close().catch(() => {});
    const who = account || meta?.account || extensionId;
    log(`🧹 Cerré el perfil de Chrome de @${String(who).replace(/^@/, '')} (ya terminó su tarea).`);
    return true;
  } catch {
    if (browser) await browser.close().catch(() => {});
    return false;
  }
}

/**
 * Al terminar una tarea (bien o mal): si ningún otro bot usa Chrome, cierra el Chrome que abrió un bot
 * (nunca el que el usuario abrió a mano) para no dejar Instagram abierto.
 */
export async function closeChromeAfterTask(log = console.log) {
  // Una charla larga lanza una toma detrás de otra: cerrar Chrome y reabrirlo a los segundos hacía que la toma
  // siguiente no conectara («Chrome no conectado», sin ventana). La charla pide dejarlo abierto.
  if (process.env.KS_KEEP_CHROME_OPEN === '1') return;
  try {
    await new Promise(r => setTimeout(r, 1500)); // que Playwriter registre las pestañas recién cerradas
    const { closeIdleBotChrome, listBotChromeProcesses } = await import('./chrome-profiles.mjs');
    if (await closeIdleBotChrome({ log })) return;
    // Si el bot abrió Chrome hace menos de 15 s, closeIdleBotChrome espera por seguridad: un segundo intento.
    if (!listBotChromeProcesses().length) return;
    await new Promise(r => setTimeout(r, 15_000));
    await closeIdleBotChrome({ log });
  } catch {}
}

/**
 * Resuelve dinámicamente la URL CDP correcta consultando las extensiones activas en el daemon.
 * Esto evita el error de "Multiple extensions connected. Specify extensionId" cuando hay múltiples perfiles de Chrome abiertos.
 */
export async function daemonStatus(host = '127.0.0.1', port = 19988) {
  try {
    const res = await axios.get(`http://${host}:${port}/extensions/status`, { timeout: 2500 });
    return { up: true, extensions: res.data?.extensions || [] };
  } catch { return { up: false, extensions: [] }; }
}

/**
 * Deja Playwriter listo: si el programa de fondo no está prendido lo arranca solo
 * y espera a que la extensión de Chrome se conecte. Devuelve un mensaje claro si falta algo.
 */
/**
 * Prende Playwriter. Si el puente corre como servicio de systemd, lo lanza en su propio "scope": así un reinicio
 * del puente (KillMode=control-group) no lo mata y los Chrome abiertos no quedan desconectados (la extensión no
 * se reconecta sola y los bots fallaban sin abrir ventana, p. ej. las charlas del Avatar con "código 1").
 */
async function spawnPlaywriterDaemon() {
  const { spawn } = await import('node:child_process');
  const args = ['-y', 'playwriter@latest', 'session', 'new'];
  const plain = () => {
    const child = spawn('npx', args, { detached: true, stdio: 'ignore', shell: process.platform === 'win32' });
    child.on('error', () => {});
    child.unref();
  };
  if (process.platform !== 'linux' || !process.env.INVOCATION_ID) return plain();
  const unit = `ks-playwriter-${Date.now().toString(36)}`;
  const child = spawn('systemd-run', ['--user', '--scope', '--quiet', '--collect', `--unit=${unit}`, 'npx', ...args], { detached: true, stdio: 'ignore' });
  let fellBack = false;
  const fallback = () => { if (!fellBack) { fellBack = true; plain(); } };
  child.on('error', fallback);
  // systemd-run no pudo crear el scope (sin bus de usuario): salir con 1 en el primer instante → lanzar normal.
  child.on('exit', (code) => { if (code && code !== 0) fallback(); });
  child.unref();
}

export async function ensurePlaywriterReady({ host = '127.0.0.1', port = 19988, waitMs = 25000, log = console.log, account = '', force = false, skipInstagram = false, serviceLabel = '', minimized } = {}) {
  const doMinimize = minimized !== undefined ? Boolean(minimized) : process.env.KS_MINIMIZE_CHROME !== '0';
  let st = await daemonStatus(host, port);
  if (!st.up) {
    log('🔌 Playwriter apagado: lo prendo solo…');
    await spawnPlaywriterDaemon();
  }
  let until = Date.now() + waitMs;
  let chromeLaunched = false;
  let launchedClientAccount = '';
  let launchedProfileName = '';
  let beforeLaunchIds = new Set();
  const launchStartedAt = Date.now();
  while (Date.now() < until) {
    st = await daemonStatus(host, port);
    if (st.up && st.extensions.length) {
      if (chromeLaunched && launchedClientAccount) {
        const added = st.extensions.filter(e => !beforeLaunchIds.has(e.extensionId));
        if (added.length === 1) {
          const ext = added[0];
          markOpenedByBot(ext.extensionId, { account: launchedClientAccount, profileName: launchedProfileName });
          recordConnectSuccess(launchedClientAccount, {
            profileName: launchedProfileName,
            stableKey: ext.stableKey || '',
            extensionId: ext.extensionId,
            connectMs: Date.now() - launchStartedAt
          });
        }
      }
      return st;
    }
    // Playwriter prendido pero ningún Chrome conectado: abrir el perfil del cliente (o el personal) una vez y esperar.
    if (st.up && !chromeLaunched && Date.now() > until - waitMs + 4000) {
      const want = String(account || '').replace(/^@/, '').toLowerCase();
      if (want && process.env.KS_PER_CLIENT_PROFILES !== '0') {
        const gate = canOpenProfile(want, { force });
        if (!gate.allowed) {
          const mins = Math.max(1, Math.ceil(gate.waitRemainingMs / 60_000));
          throw new Error(`⏸ Memoria: @${want} en pausa (${mins} min restantes · ${gate.reason}). No abro Chrome hasta entonces.`);
        }
      }
      chromeLaunched = true;
      beforeLaunchIds = new Set((st.extensions || []).map(e => e.extensionId));
      try {
        if (want && process.env.KS_PER_CLIENT_PROFILES !== '0') {
          const { readAgencyDB } = await import('./agency-manager.mjs');
          const { openClientChromeProfile } = await import('./chrome-profiles.mjs');
          const client = (readAgencyDB().clients || []).find(c => String(c.igHandle || '').replace(/^@/, '').toLowerCase() === want)
            || { id: want, igHandle: want, name: want };
          const res = openClientChromeProfile(client, { force: true, blank: true, skipInstagram, minimized: doMinimize });
          if (!res?.skipped) {
            launchedClientAccount = want;
            launchedProfileName = res.profile;
            log(`🪟 Tu Chrome no estaba conectado: abro el perfil "${res.profile}" para @${want}${doMinimize ? ' (minimizado)' : ''} y espero a Playwriter…`);
          } else {
            log(`🪟 El perfil "${res.profile}" ya está abierto: no abro otra pestaña. Esperando a Playwriter…`);
          }
        } else {
          const { openPersonalChrome } = await import('./chrome-profiles.mjs');
          const opened = openPersonalChrome({ minimized: doMinimize });
          if (opened) log(`🪟 Tu Chrome no estaba conectado: lo abro${doMinimize ? ' minimizado' : ''} y espero a Playwriter…`);
          else log(`🪟 Tu Chrome ya está abierto: no abro otra pestaña. Tocá el ícono de Playwriter (verde) en ${skipInstagram ? (serviceLabel || 'la pestaña del bot') : 'tu pestaña de Instagram'}.`);
        }
        until = Math.max(until, Date.now() + 45_000);
      } catch (err) { log(`⚠️ ${err.message}`); }
    }
    await new Promise(r => setTimeout(r, 1500));
  }
  // recorded = esta falla ya quedó en la memoria: quien atrapa el error no la tiene que anotar de nuevo (contaba doble).
  const recorded = Boolean(chromeLaunched && launchedClientAccount);
  if (recorded) {
    recordConnectFailure(launchedClientAccount, {
      profileName: launchedProfileName,
      reason: st.up ? 'playwriter_not_connected' : 'playwriter_down',
      detail: 'No se conectó Playwriter tras abrir el perfil'
    });
  }
  if (!st.up) throw Object.assign(new Error('No pude prender Playwriter. En una terminal corré: npx -y playwriter@latest session new'), { recorded });
  const where = skipInstagram ? (serviceLabel ? `la ventana de ${serviceLabel}` : 'la ventana de ese perfil') : 'instagram.com';
  throw Object.assign(new Error(`Playwriter está prendido pero tu Chrome no está conectado: abrí Chrome, entrá a ${where} y tocá el ícono de Playwriter en esa pestaña (tiene que quedar verde). Después probá de nuevo.`), { recorded });
}

const TURN_FILE = () => path.join(DATA_DIR, 'playwriter-turn.json');
const TURN_TTL_MS = 20 * 60_000;
const maxChromeWindows = () => Math.max(1, Math.min(5, Number(process.env.KS_MAX_CHROME_WINDOWS) || 5));
const pidAlive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

function readActiveChromeSlots({ excludePid = null } = {}) {
  try {
    const cur = JSON.parse(fs.readFileSync(TURN_FILE(), 'utf8'));
    const raw = Array.isArray(cur?.slots) ? cur.slots : (cur?.pid ? [cur] : []);
    const now = Date.now();
    return raw.filter(s => s && s.pid && s.pid !== excludePid && (now - (s.at || 0)) <= TURN_TTL_MS && pidAlive(s.pid));
  } catch { return []; }
}

/** True si otro proceso (distinto a este) tiene un turno activo de Chrome. */
export function hasOtherActiveChromeTurn() {
  return readActiveChromeSlots({ excludePid: process.pid }).length > 0;
}

/**
 * Turno para usar Chrome: permite hasta KS_MAX_CHROME_WINDOWS (por defecto 5) bots al mismo tiempo
 * (perfiles distintos abren 2 ventanas; mismo perfil comparte ventana en pestañas distintas).
 * Si todos los cupos están ocupados, espera hasta 15 minutos.
 */
export async function acquireChromeTurn(label = 'bot', { waitMs = 15 * 60_000, log = console.log, maxSlots = maxChromeWindows() } = {}) {
  const file = TURN_FILE();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const until = Date.now() + waitMs;
  let told = false;
  while (true) {
    const others = readActiveChromeSlots({ excludePid: process.pid });
    if (others.length < maxSlots) {
      const next = [...others, { pid: process.pid, label, at: Date.now() }];
      try {
        fs.writeFileSync(file, JSON.stringify({ slots: next }));
        await new Promise(r => setTimeout(r, 40 + Math.floor(Math.random() * 60)));
        const confirm = readActiveChromeSlots();
        if (confirm.some(s => s.pid === process.pid) && confirm.length <= maxSlots) break;
      } catch {}
    }
    if (Date.now() > until) {
      const who = others.map(s => s.label).filter(Boolean).join(', ') || 'otro bot';
      throw new Error(`Tu Chrome estuvo ocupado mucho tiempo (${who}). Reintentá en un rato.`);
    }
    if (!told) {
      const who = others.map(s => s.label).filter(Boolean).join(', ') || 'otro bot';
      log(`⏳ Tu Chrome está lleno (${others.length}/${maxSlots}: ${who}). Espero mi turno…`);
      told = true;
    }
    await new Promise(r => setTimeout(r, 3000));
  }
  const release = () => {
    try {
      const left = readActiveChromeSlots({ excludePid: process.pid });
      if (left.length) fs.writeFileSync(file, JSON.stringify({ slots: left }));
      else if (fs.existsSync(file)) fs.unlinkSync(file);
    } catch {}
  };
  process.once('exit', release);
  return release;
}

/** Pestaña de relleno: la de espera del bot, una en blanco o "Nueva pestaña". Nunca una página real. */
export function isJunkTab(p) {
  try {
    const u = String(p.url() || '');
    return u === '' || u === 'about:blank' || /^chrome:\/\/(newtab|new-tab-page)/.test(u)
      || (u.startsWith('data:text/html') && u.includes('ks-bot-start'));
  } catch { return false; }
}

const JUNK_URL_RE = /^(about:blank|chrome:\/\/(newtab|new-tab-page)|chrome-search:\/\/local-ntp)/;
const isJunkUrl = (u = '') => u === '' || JUNK_URL_RE.test(u) || (u.startsWith('data:text/html') && u.includes('ks-bot-start'));

/**
 * Cierra las pestañas vacías del Chrome ("Nueva pestaña", en blanco, la de espera del bot) aunque Playwriter
 * no las controle: Chrome abre una "Nueva pestaña" al lanzar el perfil del bot y quedaba sola, en una ventana vacía.
 * No hace nada si abriste Chrome a mano hace poco (no te cierra una pestaña en la que estés escribiendo).
 * Nunca falla: si el puente de Playwriter no permite listar pestañas, no hace nada.
 */
export async function closeJunkTargets(browser, { keep = null, log = () => {} } = {}) {
  try {
    const launches = (() => { try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'chrome-launches.json'), 'utf8')) || {}; } catch { return {}; } })();
    if (Date.now() - (launches.lastManualOpenAt || 0) < 30 * 60_000) return 0;
    if (!browser?.newBrowserCDPSession) return 0;
    const s = await browser.newBrowserCDPSession();
    const { targetInfos = [] } = await s.send('Target.getTargets');
    let keepId = '';
    try { if (keep) keepId = (await (await keep.context().newCDPSession(keep)).send('Target.getTargetInfo')).targetInfo?.targetId || ''; } catch {}
    const pages = targetInfos.filter(t => t.type === 'page');
    // Solo las que no maneja ningún bot (attached=false): la pestaña recién creada por otro bot sigue en blanco
    // un instante y no hay que cerrársela. La de espera del bot se cierra siempre.
    const junk = pages.filter(t => t.targetId !== keepId && isJunkUrl(String(t.url || ''))
      && (!t.attached || String(t.url || '').includes('ks-bot-start')));
    // Nunca dejar el Chrome sin ninguna pestaña si no hay otra real (Chrome se cerraría entero)
    if (junk.length && junk.length >= pages.length) junk.pop();
    let n = 0;
    for (const t of junk) { try { await s.send('Target.closeTarget', { targetId: t.targetId }); n++; } catch {} }
    await s.detach().catch(() => {});
    if (n) log(`🧹 Cerré ${n} pestaña(s) vacía(s) que había dejado Chrome.`);
    return n;
  } catch { return 0; }
}

/**
 * Anota cada pestaña que el bot abre en tu Chrome y las cierra todas al terminar,
 * también si el bot se corta, falla o lo detienen desde el panel. Tus pestañas propias no se tocan.
 */
export function trackOpenedTabs(context, { junkDelayMs = 20_000 } = {}) {
  const opened = new Set();
  // Pestañas que ya estaban al conectarse: si son de relleno (espera del bot, en blanco, "Nueva pestaña") se cierran
  // apenas el bot abre la suya, así queda una sola pestaña: la que usa.
  const initial = new Set(context.pages?.() || []);
  let swept = false;
  const sweepInitialJunk = async () => {
    if (swept) return;
    swept = true;
    await Promise.all([...initial].filter(isJunkTab).map(p => p.close().catch(() => {})));
    // Y las vacías que Playwriter no controla ("Nueva pestaña" con la que arrancó el perfil)
    const work = [...opened].find(p => !isJunkTab(p)) || [...opened][0] || null;
    await closeJunkTargets(context.browser?.(), { keep: work }).catch(() => {});
  };
  const onPage = (p) => {
    opened.add(p);
    p.once('close', () => opened.delete(p));
    setTimeout(() => sweepInitialJunk().catch(() => {}), 1500).unref?.();
    // Pestaña extra que abrió el sitio y quedó vacía: se cierra sola (la de trabajo del bot navega enseguida)
    if (p.opener) {
      Promise.resolve(p.opener()).then(op => {
        if (!op) return;
        setTimeout(() => { if (opened.has(p) && isJunkTab(p)) p.close().catch(() => {}); }, junkDelayMs).unref?.();
      }).catch(() => {});
    }
  };
  context.on('page', onPage);
  const closeAll = async () => {
    context.off?.('page', onPage);
    await Promise.all([...opened].map(p => p.close().catch(() => {})));
    opened.clear();
    await closeJunkTargets(context.browser?.()).catch(() => {});
    // Si quedó visible alguna pestaña placeholder del bot (data:text/html con ks-bot-start), cerrarla también.
    try {
      const leftover = (context.pages?.() || []).filter(p => {
        try {
          const u = p.url() || '';
          return u.startsWith('data:text/html') && u.includes('ks-bot-start');
        } catch { return false; }
      });
      await Promise.all(leftover.map(p => p.close().catch(() => {})));
    } catch {}
  };
  const onSignal = async (sig) => {
    await Promise.race([closeAll(), new Promise(r => setTimeout(r, 3000))]);
    process.exit(sig === 'SIGINT' ? 130 : 143);
  };
  for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.once(sig, () => onSignal(sig));
  process.once('beforeExit', () => { closeAll(); });
  return { closeAll, opened };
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

const ACCOUNT_MAP_FILE = () => path.join(DATA_DIR, 'playwriter-accounts.json');
function readAccountMap() { try { return JSON.parse(fs.readFileSync(ACCOUNT_MAP_FILE(), 'utf8')); } catch { return {}; } }
function saveAccountMap(map) { try { fs.mkdirSync(path.dirname(ACCOUNT_MAP_FILE()), { recursive: true }); fs.writeFileSync(ACCOUNT_MAP_FILE(), JSON.stringify(map, null, 2)); } catch {} }

/** Anota que esa cuenta se puede usar desde ese Chrome (después de cambiar de cuenta o iniciar sesión). */
export function rememberAccountExtension(account, extensionId) {
  const want = String(account || '').replace(/^@/, '').toLowerCase();
  if (!want || !extensionId) return;
  const map = readAccountMap();
  if (map[want] === extensionId) return;
  map[want] = extensionId;
  saveAccountMap(map);
}

/**
 * Tu Chrome personal (donde el bot cambia de cuenta con "Más → Cambiar de cuenta").
 * Orden: KS_MAIN_CHROME_EXTENSION (extensionId o stableKey) → el que tiene pestañas activas → el primero.
 */
export function pickPersonalExtension(extensions = [], preferred = process.env.KS_MAIN_CHROME_EXTENSION || '') {
  if (!extensions.length) return null;
  if (preferred) {
    const hit = extensions.find(e => e.extensionId === preferred || e.stableKey === preferred);
    if (hit) return hit;
  }
  return extensions.find(e => e.activeTargets > 0) || extensions[0];
}

/** Abre cada perfil de Chrome conectado y mira qué cuenta de Instagram tiene (sin abrir pestañas salvo openTabs=true). */
export async function scanPlaywriterAccounts({ host = '127.0.0.1', port = 19988, openTabs = false } = {}) {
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
        if (!openTabs) {
          out.push({ extensionId: ext.extensionId, account: null, noIgTab: true });
          continue;
        }
        page = await ctx.newPage(); created = true;
        await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 45_000 }).catch(() => {});
        await page.waitForTimeout(3500);
      }
      out.push({
        extensionId: ext.extensionId,
        stableKey: ext.stableKey || '',
        account: await detectChromeInstagramAccount(page)
      });
    } catch (err) {
      out.push({ extensionId: ext.extensionId, stableKey: ext.stableKey || '', account: null, error: err.message });
    } finally {
      if (created && page) await page.close().catch(() => {});
      if (browser) await browser.close().catch(() => {});
    }
  }
  const map = readAccountMap();
  for (const r of out) {
    if (r.account) {
      map[r.account.toLowerCase()] = r.extensionId;
      rememberProfileBinding(r.account, { stableKey: r.stableKey || '', extensionId: r.extensionId });
    }
  }
  saveAccountMap(map);
  return out;
}

/** extensionId del perfil de Chrome que tiene abierta esa cuenta (o, con loggedOut, uno sin sesión). */
export async function findExtensionForAccount(account, { host = '127.0.0.1', port = 19988, loggedOut = false, allowOpenTabs = false, requireIgTabForLoggedOut = false, skipInstagram = false } = {}) {
  const want = String(account || '').replace(/^@/, '').toLowerCase();
  const aliasSet = new Set(want ? [want] : []);
  if (want) {
    try {
      const { readAgencyDB } = await import('./agency-manager.mjs');
      const allClients = readAgencyDB().clients || [];
      const exactMatch = allClients.find(c => String(c?.igHandle || '').replace(/^@/, '').trim().toLowerCase() === want);
      const matched = exactMatch || allClients.find(c => {
        const logged = String(c?.loggedInAs || '').replace(/^@/, '').trim().toLowerCase();
        const prof = String(c?.chromeProfile?.name || '').replace(/^KS-/i, '').trim().toLowerCase();
        return logged === want || prof === want;
      });
      if (matched) {
        for (const v of [matched.igHandle, matched.loggedInAs, String(matched.chromeProfile?.name || '').replace(/^KS-/i, '')]) {
          const norm = String(v || '').replace(/^@/, '').trim().toLowerCase();
          if (norm) aliasSet.add(norm);
        }
      }
    } catch {}
  }
  const matchesWant = (val) => {
    const norm = String(val || '').replace(/^@/, '').trim().toLowerCase();
    return Boolean(norm && aliasSet.has(norm));
  };
  const st = await daemonStatus(host, port);
  const ids = st.extensions.map(e => e.extensionId);
  if (skipInstagram) {
    for (const alias of aliasSet) {
      const learnedKey = getStableKeyForAccount(alias);
      if (learnedKey) {
        const extByKey = st.extensions.find(e => e.stableKey && e.stableKey === learnedKey);
        if (extByKey) return extByKey.extensionId;
      }
    }
    for (const alias of aliasSet) {
      const cached = readAccountMap()[alias];
      if (cached && ids.includes(cached)) return cached;
    }
    return null;
  }
  let scan = await scanPlaywriterAccounts({ host, port, openTabs: false });
  let hit = want ? scan.find(r => r.account && matchesWant(r.account)) : null;
  if (hit) return hit.extensionId;

  for (const alias of aliasSet) {
    const learnedKey = getStableKeyForAccount(alias);
    if (learnedKey) {
      const extByKey = st.extensions.find(e => e.stableKey && e.stableKey === learnedKey);
      if (extByKey) {
        const scanned = scan.find(r => r.extensionId === extByKey.extensionId);
        if (!scanned?.account || matchesWant(scanned.account)) {
          return extByKey.extensionId;
        }
      }
    }
  }

  if (allowOpenTabs && want && scan.some(r => r.noIgTab)) {
    scan = await scanPlaywriterAccounts({ host, port, openTabs: true });
    hit = scan.find(r => r.account && matchesWant(r.account));
    if (hit) return hit.extensionId;
  }
  for (const alias of aliasSet) {
    const cached = readAccountMap()[alias];
    if (cached && ids.includes(cached) && scan.find(r => r.extensionId === cached)?.error) {
      return cached;
    }
  }
  if (loggedOut) {
    const freeWithTab = scan.find(r => !r.account && !r.noIgTab && !r.error);
    if (freeWithTab) return freeWithTab.extensionId;
    if (!requireIgTabForLoggedOut) {
      const free = scan.find(r => !r.account && !r.error);
      if (free) return free.extensionId;
    }
  }
  return null;
}

/** Abre sola la ventana de Chrome del perfil del cliente (según su @) y espera a que Playwriter se conecte ahí. */
async function openClientProfileForAccount(account, { onLog = console.log, loggedOut = false, force = false, skipInstagram = false, serviceLabel = '', minimized } = {}) {
  const doMinimize = minimized !== undefined ? Boolean(minimized) : process.env.KS_MINIMIZE_CHROME !== '0';
  const want = String(account || '').replace(/^@/, '').toLowerCase();
  if (!want) return null;
  const gate = canOpenProfile(want, { force });
  if (!gate.allowed) {
    const mins = Math.max(1, Math.ceil(gate.waitRemainingMs / 60_000));
    onLog(`🧠 Memoria: @${want} en pausa (${mins} min restantes · ${gate.reason}). No vuelvo a abrir Chrome.`);
    return null;
  }
  const t0 = Date.now();
  let openedWindow = false;
  let profileName = `KS-${want}`;
  try {
    const findClientByAccount = (clients = [], want = '') => {
      const norm = String(want || '').replace(/^@/, '').trim().toLowerCase();
      if (!norm) return null;
      const exact = clients.find(c => String(c?.igHandle || '').replace(/^@/, '').trim().toLowerCase() === norm);
      if (exact) return exact;
      return clients.find(c => {
        const logged = String(c?.loggedInAs || '').replace(/^@/, '').trim().toLowerCase();
        const prof = String(c?.chromeProfile?.name || '').replace(/^KS-/i, '').trim().toLowerCase();
        return logged === norm || prof === norm;
      }) || null;
    };
    const { readAgencyDB } = await import('./agency-manager.mjs');
    const client = findClientByAccount(readAgencyDB().clients || [], want)
      || { id: want, igHandle: want, name: want };
    const { ensureClientChromeOpen, chromeProfileNameFor } = await import('./chrome-profiles.mjs');
    profileName = client.chromeProfile?.name || chromeProfileNameFor(client);
    const waitMs = loggedOut ? 90_000 : recommendedWaitMs(want, { defaultMs: 60_000 });
    const id = await ensureClientChromeOpen(client, {
      waitMs,
      onLog,
      loggedOut,
      skipInstagram,
      serviceLabel,
      minimized: doMinimize,
      onOpenedWindow: (name) => { openedWindow = true; if (name) profileName = name; }
    });
    if (id) {
      const st = await daemonStatus().catch(() => ({ extensions: [] }));
      const ext = (st.extensions || []).find(e => e.extensionId === id);
      recordConnectSuccess(want, {
        profileName,
        stableKey: ext?.stableKey || '',
        extensionId: id,
        connectMs: Date.now() - t0
      });
      if (openedWindow) markOpenedByBot(id, { account: want, profileName });
      return id;
    }
    recordConnectFailure(want, {
      profileName,
      reason: 'playwriter_not_connected',
      detail: 'No se conectó Playwriter a tiempo'
    });
    return null;
  } catch (err) {
    onLog(`⚠️ Error abriendo perfil de Chrome para @${want}: ${err.message}`);
    recordConnectFailure(want, { profileName, reason: 'open_error', detail: err.message });
    return null;
  }
}

/** extensionId que va dentro de una URL CDP de Playwriter ('' si no tiene). */
export function extensionIdFromCdpUrl(cdpUrl) {
  try { return new URL(cdpUrl).searchParams.get('extensionId') || ''; } catch { return ''; }
}

export async function getPlaywriterCdpUrl(options = {}) {
  const port = options.port || 19988;
  const host = options.host || '127.0.0.1';
  const log = typeof options.log === 'function' ? options.log : console.log;
  const doMinimize = options.minimized !== undefined ? Boolean(options.minimized) : process.env.KS_MINIMIZE_CHROME !== '0';
  if (options.account) {
    const want = String(options.account).replace(/^@/, '').toLowerCase();
    const skipInstagram = Boolean(options.skipInstagram);
    const serviceLabel = options.serviceLabel || '';
    const st = await daemonStatus(host, port);
    const skipMsg = skipInstagram
      ? `⏸ Salteado: el perfil de Chrome de @${want} (KS-${want}) no está conectado a Playwriter para ${serviceLabel || 'este bot'}. Abrí el perfil "KS-${want}", activá Playwriter en verde y se hará en la próxima vuelta (no se abrió Instagram).`
      : `⏸ Salteado: @${want} no está abierta en su perfil de Chrome (KS-${want}). Abrí el perfil "KS-${want}", activá Playwriter en verde en instagram.com y se hará en la próxima vuelta.`;
    if (st.extensions.length >= 1) {
      let id = await findExtensionForAccount(options.account, { host, port, loggedOut: false, allowOpenTabs: !skipInstagram, skipInstagram });
      if (id) return getCdpUrl({ port, host, extensionId: id });
      // Por defecto: un perfil real de Google Chrome por cliente (KS-<usuario>). Con KS_PER_CLIENT_PROFILES=0 se vuelve a un solo Chrome.
      if (process.env.KS_PER_CLIENT_PROFILES === '0' && !options.loggedOut) {
        const mine = pickPersonalExtension(st.extensions);
        console.log(`🔀 [Playwriter Helper] @${want} no está abierta: uso tu Chrome (${mine.extensionId})${skipInstagram ? '' : ' y cambio de cuenta ahí'}.`);
        return getCdpUrl({ port, host, extensionId: mine.extensionId });
      }
      id = await openClientProfileForAccount(options.account, { onLog: log, loggedOut: Boolean(options.loggedOut), force: Boolean(options.force), skipInstagram, serviceLabel, minimized: doMinimize });
      if (id) return getCdpUrl({ port, host, extensionId: id });
      if (options.loggedOut && !skipInstagram) {
        id = await findExtensionForAccount(options.account, { host, port, loggedOut: true });
        if (id) return getCdpUrl({ port, host, extensionId: id });
      }
      throw new Error(skipMsg);
    }
    const id = await openClientProfileForAccount(options.account, { onLog: log, loggedOut: Boolean(options.loggedOut), force: Boolean(options.force), skipInstagram, serviceLabel, minimized: doMinimize });
    if (id) return getCdpUrl({ port, host, extensionId: id });
    throw new Error(skipMsg);
  }
  try {
    const res = await axios.get(`http://${host}:${port}/extensions/status`, { timeout: 3000 });
    const extensions = res.data.extensions;
    if (extensions && extensions.length > 0) {
      // Priorizar la extensión que tiene páginas/pestañas activas abiertas, o elegir la primera disponible.
      const active = pickPersonalExtension(extensions);
      console.log(`🔌 [Playwriter Helper] Conexión CDP resuelta con extensionId: "${active.extensionId}" (${active.browser || 'Browser desconocido'})`);
      return getCdpUrl({ port, host, extensionId: active.extensionId });
    }
  } catch (err) {
    console.warn(`⚠️ [Playwriter Helper] Falló la consulta de extensiones (${err.message}). Usando fallback sin extensionId.`);
  }
  return getCdpUrl({ port, host });
}
