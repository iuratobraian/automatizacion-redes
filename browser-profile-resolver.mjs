import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { chromium, firefox } from 'playwright';
import { DATA_DIR, BROWSER_PROFILES_DIR } from './agency-manager.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const SYSTEM_BROWSER_CANDIDATES = [
  {
    id: 'chrome',
    label: 'Google Chrome',
    userDataDir: path.join(os.homedir(), '.config', 'google-chrome'),
    executables: ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable']
  },
  {
    id: 'chromium',
    label: 'Chromium',
    userDataDir: path.join(os.homedir(), '.config', 'chromium'),
    executables: ['/usr/bin/chromium', '/usr/bin/chromium-browser']
  },
  {
    id: 'brave',
    label: 'Brave Browser',
    userDataDir: path.join(os.homedir(), '.config', 'BraveSoftware', 'Brave-Browser'),
    executables: ['/usr/bin/brave-browser', '/usr/bin/brave']
  }
];

function findExistingExecutable(executables = []) {
  return executables.find(p => fs.existsSync(p)) || '';
}

/**
 * Descubre perfiles disponibles en la PC:
 * 1) Perfiles aislados de Karen Studio (.agent/browser-profiles/*)
 * 2) Perfiles existentes de Chrome / Chromium / Brave leyendo Local State
 */
export function listAvailableBrowserProfiles() {
  const profiles = [];

  if (fs.existsSync(BROWSER_PROFILES_DIR)) {
    for (const entry of fs.readdirSync(BROWSER_PROFILES_DIR, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const fullDir = path.join(BROWSER_PROFILES_DIR, entry.name);
      const hasData = fs.existsSync(path.join(fullDir, 'Default')) || fs.readdirSync(fullDir).length > 0;
      profiles.push({
        id: `isolated:${entry.name}`,
        kind: 'isolated',
        label: `🔒 Perfil Aislado (${entry.name})${hasData ? ' · con datos' : ' · vacío'}`,
        profileDir: fullDir,
        profileName: 'Default',
        executablePath: ''
      });
    }
  }

  for (const browser of SYSTEM_BROWSER_CANDIDATES) {
    if (!fs.existsSync(browser.userDataDir)) continue;
    const executablePath = findExistingExecutable(browser.executables);
    let infoCache = {};
    const localStatePath = path.join(browser.userDataDir, 'Local State');
    if (fs.existsSync(localStatePath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(localStatePath, 'utf8'));
        infoCache = parsed?.profile?.info_cache || {};
      } catch {}
    }

    for (const entry of fs.readdirSync(browser.userDataDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      if (entry.name !== 'Default' && !/^Profile \d+$/i.test(entry.name)) continue;
      const meta = infoCache[entry.name] || {};
      const displayName = meta.name || meta.gaia_name || entry.name;
      profiles.push({
        id: `${browser.id}:${entry.name}`,
        kind: 'system',
        browser: browser.label,
        label: `🌐 ${browser.label} — ${displayName} (${entry.name})`,
        profileDir: browser.userDataDir,
        profileName: entry.name,
        executablePath
      });
    }
  }

  return profiles;
}

/**
 * Resuelve la configuración exacta de navegador/perfil para un cliente.
 */
export function resolveClientBrowserConfig(client, overrides = {}) {
  const fallbackDir = path.join(BROWSER_PROFILES_DIR, client?.id || 'default');
  let profileDir = overrides.profileDir || client?.browserProfileDir || fallbackDir;

  if (!path.isAbsolute(profileDir)) {
    const inShared = path.join(BROWSER_PROFILES_DIR, path.basename(profileDir));
    const fromProject = path.resolve(path.dirname(DATA_DIR), profileDir);
    const fromLocal = path.resolve(__dirname, profileDir);
    if (fs.existsSync(inShared)) profileDir = inShared;
    else if (fs.existsSync(fromProject)) profileDir = fromProject;
    else if (fs.existsSync(fromLocal)) profileDir = fromLocal;
    else profileDir = inShared;
  }

  const sessionFilename = client?.sessionFile || (client?.igHandle ? `instagram_auth_${client.igHandle}.json` : 'instagram_auth.json');
  let sessionFile = overrides.sessionFile || path.join(DATA_DIR, sessionFilename);
  if (!fs.existsSync(sessionFile)) {
    const alt = path.join(__dirname, '.agent', sessionFilename);
    if (fs.existsSync(alt)) sessionFile = alt;
  }

  const profileName = overrides.profileName || client?.browserProfileName || '';
  const executablePath = overrides.executablePath || client?.browserExecutable || '';

  return {
    profileDir,
    profileName,
    executablePath,
    sessionFile,
    igHandle: client?.igHandle || '',
    isSystemProfile: Boolean(profileName && profileName !== 'Default' || executablePath)
  };
}

/** Configuración exclusiva del navegador bot; nunca usa el Chrome personal. */
export function resolveBotBrowserConfig(client) {
  return resolveClientBrowserConfig(client, {
    profileDir: path.join(BROWSER_PROFILES_DIR, client?.id || 'default'),
    profileName: '',
    executablePath: ''
  });
}

/** Carpeta de perfil persistente en Firefox para una cuenta de Instagram (Plan B). */
export function resolveFirefoxProfileDir(handle) {
  const safe = String(handle || '').trim().replace(/^@+/, '').toLowerCase()
    .replace(/\.\./g, '')
    .replace(/[^a-z0-9._-]/g, '') || 'default';
  return path.join(DATA_DIR, 'firefox-profiles', safe);
}

/**
 * Plan B: abre Firefox con un perfil persistente aislado por cuenta (sin depender de Playwriter).
 * Cada cuenta conserva sus propias cookies/dispositivo y no se pisa con el resto.
 */
export async function openInFirefoxProfile(handle, { credential = null, log = (m) => console.log(m), manualLoginMs = 4 * 60_000, headless = false } = {}) {
  const profileDir = resolveFirefoxProfileDir(handle);
  if (!fs.existsSync(profileDir)) fs.mkdirSync(profileDir, { recursive: true });
  log(`🦊 Firefox (perfil persistente): abro perfil aislado para @${handle || 'cuenta'} (${profileDir})…`);
  const context = await firefox.launchPersistentContext(profileDir, {
    headless,
    viewport: { width: 1280, height: 840 },
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
    firefoxUserPrefs: {
      'dom.webdriver.enabled': false,
      'useAutomationExtension': false
    },
    timeout: 45_000
  });
  try {
    const page = context.pages()[0] || await context.newPage();
    const { ensureInstagramAccount } = await import('./ig-account-switcher.mjs');
    let account = null;
    if (handle) account = await ensureInstagramAccount(page, handle, { credential, log, manualLoginMs });
    return { context, page, account, config: { myChrome: false, firefoxPlanB: true, profileDir, igHandle: handle } };
  } catch (err) {
    await context.close().catch(() => {});
    throw err;
  }
}

/**
 * Chrome personal (con un perfil real por cliente KS-<usuario> via Playwriter) es el navegador principal
 * y único por defecto (sin navegador bot).
 * Configurable con KS_IG_BROWSER: chrome (default) | firefox-first | chrome-first | firefox.
 */
async function openInMyChrome(handle, opts = {}) {
  const { credential = null, log = undefined, manualLoginMs = 0, minimized } = opts;
  const browserMode = String(process.env.KS_IG_BROWSER || 'chrome').trim().toLowerCase();
  const logger = typeof log === 'function' ? log : (m) => console.log(m);
  const isManualLogin = manualLoginMs > 0;
  const shouldMinimize = !isManualLogin && (minimized !== undefined ? Boolean(minimized) : process.env.KS_MINIMIZE_CHROME !== '0');

  const tryChrome = async () => {
    const {
      ensurePlaywriterReady,
      getPlaywriterCdpUrl,
      extensionIdFromCdpUrl,
      trackOpenedTabs,
      acquireChromeTurn,
      wasOpenedByBot,
      minimizeChromeWindow,
      closeBotChromeWindow,
      closeChromeAfterTask
    } = await import('./playwriter-helper.mjs');
    const { recordConnectFailure, recordConnectSuccess, recordTaskFinished, getAccountMemory } = await import('./chrome-bot-memory.mjs');
    const { ensureInstagramAccount } = await import('./ig-account-switcher.mjs');
    const releaseTurn = await acquireChromeTurn(`@${handle || 'cuenta'}`);
    const startedAt = Date.now();
    const isManual = Boolean(credential || manualLoginMs > 0 || opts.force);
    const allowLoggedOut = Boolean(credential || manualLoginMs > 0);
    let browser = null;
    let context = null;
    let tabs = null;
    let extId = '';
    try {
      await ensurePlaywriterReady({ account: handle, log: logger, force: isManual, minimized: shouldMinimize });
      const cdpUrl = await getPlaywriterCdpUrl({
        port: 19988,
        host: '127.0.0.1',
        account: handle,
        loggedOut: allowLoggedOut,
        force: isManual,
        minimized: shouldMinimize,
        log: logger
      });
      extId = extensionIdFromCdpUrl(cdpUrl);
      browser = await chromium.connectOverCDP(cdpUrl);
      context = browser.contexts()[0];
      tabs = trackOpenedTabs(context);
      const page = await context.newPage();
      if (shouldMinimize && extId && wasOpenedByBot(extId)) {
        await minimizeChromeWindow(context, page, { log: logger });
      }
      let account = null;
      if (handle) account = await ensureInstagramAccount(page, handle, { extensionId: extId, credential, log, manualLoginMs });
      // Conectó y entró a la cuenta: si la memoria tenía una pausa por fallas viejas, se limpia (si no, seguía frenando a los demás bots horas).
      if (handle) {
        const mem = getAccountMemory(handle);
        if (mem && (mem.consecutiveFailures > 0 || mem.cooldownUntil > Date.now())) recordConnectSuccess(handle, { extensionId: extId });
        try {
          const { resolveBotHelp } = await import('./chrome-profiles.mjs');
          resolveBotHelp({ account: handle });
        } catch {}
      }
      // Cerrar = cerrar nuestras pestañas y, si el bot abrió esta ventana de Chrome, cerrarla también al terminar.
      context.close = async () => {
        let closedWindow = false;
        // Se lee antes: closeBotChromeWindow borra la marca y después ya no se sabría que hay que cerrar Chrome.
        const openedByBot = opts.autoClose !== false && !(manualLoginMs > 0) && Boolean(extId) && wasOpenedByBot(extId);
        try {
          await tabs.closeAll();
          await page.close().catch(() => {});
          if (openedByBot) {
            closedWindow = await closeBotChromeWindow(browser, context, { extensionId: extId, account: handle, log: logger });
          } else {
            await browser.close().catch(() => {});
          }
          if (handle) {
            recordTaskFinished(handle, {
              action: opts.action || 'chrome_task',
              ok: true,
              durationMs: Date.now() - startedAt,
              closedWindow
            });
          }
        } finally {
          releaseTurn();
          if (openedByBot) await closeChromeAfterTask(logger);
        }
      };
      return { context, page, account, config: { myChrome: true, igHandle: handle } };
    } catch (err) {
      if (tabs) await tabs.closeAll().catch(() => {});
      const openedByBot = opts.autoClose !== false && !(manualLoginMs > 0) && Boolean(extId) && wasOpenedByBot(extId);
      if (openedByBot) {
        await closeBotChromeWindow(browser, context, { extensionId: extId, account: handle, log: logger }).catch(() => {});
      } else if (browser) {
        await browser.close().catch(() => {});
      }
      if (handle) {
        const msg = String(err?.message || '');
        // No se anota de nuevo lo que playwriter-helper ya anotó (err.recorded: contaba doble y la pausa saltaba a 45 y 120 min)
        // ni los "Salteado"/"en pausa", donde no se abrió nada (alargaban la pausa sin haber intentado).
        if (!err?.recorded && !/Memoria:.*en pausa|Salteado/i.test(msg)) {
          const reason = /challenge|two_factor|checkpoint|verificaci[oó]n|pidi[oó] un c[oó]digo/i.test(msg) ? 'challenge'
            : /clave|password|login|iniciar sesi[oó]n|sin sesi[oó]n/i.test(msg) ? 'login_required'
            : /Playwriter/i.test(msg) ? 'playwriter_not_connected'
            : 'error';
          recordConnectFailure(handle, { reason, detail: msg });
          if (reason === 'challenge' || reason === 'login_required' || reason === 'playwriter_not_connected') {
            try {
              const { notifyBotHelp } = await import('./chrome-profiles.mjs');
              const friendly = reason === 'challenge'
                ? `Instagram pidió una verificación en @${handle}. Abrí Chrome para aprobarla.`
                : reason === 'login_required'
                  ? `La cuenta @${handle} necesita iniciar sesión en Chrome.`
                  : `Falta conectar Playwriter (ícono verde) en el perfil de Chrome de @${handle}.`;
              notifyBotHelp({ account: handle, bot: opts.action || 'Bot de Instagram', reason, message: friendly });
            } catch {}
          }
        }
        recordTaskFinished(handle, {
          action: opts.action || 'chrome_task',
          ok: false,
          durationMs: Date.now() - startedAt,
          detail: err.message
        });
      }
      releaseTurn();
      if (openedByBot) await closeChromeAfterTask(logger);
      throw err;
    }
  };

  if (browserMode === 'firefox') return openInFirefoxProfile(handle, opts);
  if (browserMode === 'chrome') return tryChrome();
  if (browserMode === 'chrome-first') {
    try {
      return await tryChrome();
    } catch (err) {
      logger(`⚠️ Chrome no pudo dejar abierta @${handle || 'la cuenta'} (${err.message}). Paso al Plan B con Firefox (perfil persistente)…`);
      return openInFirefoxProfile(handle, opts);
    }
  }
  try {
    return await openInFirefoxProfile(handle, opts);
  } catch (err) {
    logger(`⚠️ Firefox no pudo dejar abierta @${handle || 'la cuenta'} (${err.message}). Paso al Plan B con tu Chrome (Playwriter)…`);
    return tryChrome();
  }
}

export const STEALTH_BROWSER_ARGS = [
  '--no-sandbox',
  '--disable-setuid-sandbox',
  '--disable-dev-shm-usage',
  '--disable-blink-features=AutomationControlled',
  '--disable-infobars'
];

/**
 * Inyecta parches anti-detección (stealth) en el contexto del navegador robot
 * para que Instagram/Meta lo vea como un Chrome de escritorio normal.
 */
export async function applyStealthToContext(context) {
  await context.addInitScript(() => {
    try {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined, configurable: true });
    } catch {}
    try {
      if (!window.chrome) window.chrome = {};
      if (!window.chrome.runtime) window.chrome.runtime = {};
      if (!window.chrome.loadTimes) window.chrome.loadTimes = () => ({});
      if (!window.chrome.csi) window.chrome.csi = () => ({});
      if (!window.chrome.app) window.chrome.app = { isInstalled: false };
    } catch {}
    try {
      if (window.outerWidth === 0) Object.defineProperty(window, 'outerWidth', { get: () => window.innerWidth || 1365, configurable: true });
      if (window.outerHeight === 0) Object.defineProperty(window, 'outerHeight', { get: () => (window.innerHeight || 900) + 85, configurable: true });
    } catch {}
    try {
      if (navigator.userAgentData && Array.isArray(navigator.userAgentData.brands)) {
        const cleanBrands = navigator.userAgentData.brands.map(b => (
          /Headless/i.test(b.brand) ? { brand: 'Google Chrome', version: b.version || '131' } : b
        ));
        Object.defineProperty(navigator, 'userAgentData', {
          get: () => ({
            brands: cleanBrands,
            mobile: navigator.userAgentData.mobile || false,
            platform: navigator.userAgentData.platform || 'Linux',
            getHighEntropyValues: (hints) => navigator.userAgentData.getHighEntropyValues(hints).catch(() => ({}))
          }),
          configurable: true
        });
      }
    } catch {}
    try {
      Object.defineProperty(navigator, 'languages', { get: () => ['es-AR', 'es', 'en-US', 'en'], configurable: true });
      Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8, configurable: true });
      Object.defineProperty(navigator, 'deviceMemory', { get: () => 8, configurable: true });
      Object.defineProperty(navigator, 'plugins', {
        get: () => {
          const arr = [
            { name: 'PDF Viewer', filename: 'internal-pdf-viewer', description: 'Portable Document Format' },
            { name: 'Chrome PDF Viewer', filename: 'internal-pdf-viewer', description: 'Portable Document Format' },
            { name: 'Chromium PDF Viewer', filename: 'internal-pdf-viewer', description: 'Portable Document Format' }
          ];
          arr.item = i => arr[i] || null;
          arr.namedItem = n => arr.find(p => p.name === n) || null;
          return arr;
        },
        configurable: true
      });
      Object.defineProperty(navigator, 'mimeTypes', {
        get: () => {
          const m = [{ type: 'application/pdf', suffixes: 'pdf', description: 'Portable Document Format' }];
          m.item = i => m[i] || null;
          m.namedItem = n => m.find(x => x.type === n) || null;
          return m;
        },
        configurable: true
      });
    } catch {}
    try {
      if (screen.colorDepth < 24) Object.defineProperty(screen, 'colorDepth', { get: () => 24, configurable: true });
      if (screen.pixelDepth < 24) Object.defineProperty(screen, 'pixelDepth', { get: () => 24, configurable: true });
    } catch {}
    try {
      const origQuery = window.navigator.permissions?.query;
      if (origQuery) {
        window.navigator.permissions.query = (params) => (
          params?.name === 'notifications'
            ? Promise.resolve({ state: Notification.permission })
            : origQuery.call(window.navigator.permissions, params)
        );
      }
    } catch {}
    try {
      const patchWebGL = (Proto) => {
        if (!Proto?.prototype?.getParameter) return;
        const orig = Proto.prototype.getParameter;
        Proto.prototype.getParameter = function (param) {
          if (param === 37445) return 'Intel Inc.';
          if (param === 37446) return 'Intel Iris OpenGL Engine';
          return orig.call(this, param);
        };
      };
      if (typeof WebGLRenderingContext !== 'undefined') patchWebGL(WebGLRenderingContext);
      if (typeof WebGL2RenderingContext !== 'undefined') patchWebGL(WebGL2RenderingContext);
    } catch {}
  });
}

/**
 * Lanza un BrowserContext persistente usando exactamente el perfil configurado para el cliente.
 */
export async function launchClientBrowserContext(clientOrConfig, { headless = true, viewport = { width: 1280, height: 820 }, locale = 'es-AR', extraArgs = [], myChrome = true, allowRobot = false, minimized } = {}) {
  const cfg = clientOrConfig?.profileDir
    ? clientOrConfig
    : resolveClientBrowserConfig(clientOrConfig);

  // Instagram SIEMPRE va por TU Chrome (Playwriter + cambio de cuenta). El navegador robot quedó prohibido para
  // Instagram porque Instagram bloqueaba las cuentas al ver la misma sesión en "aparatos" distintos.
  // Solo otras webs (TikTok, Meta AI, Gemini, Threads) pueden pedirlo con allowRobot: true.
  if (!(allowRobot && myChrome === false)) {
    const handle = String(clientOrConfig?.igHandle || cfg.igHandle || (path.basename(cfg.sessionFile || '').match(/^instagram_auth_(.+)\.json$/) || [])[1] || '').replace(/^@/, '');
    return openInMyChrome(handle, { minimized });
  }

  if (!fs.existsSync(cfg.profileDir)) {
    fs.mkdirSync(cfg.profileDir, { recursive: true });
  }

  const doMinimize = minimized !== undefined ? Boolean(minimized) : process.env.KS_MINIMIZE_CHROME !== '0';
  const args = [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-blink-features=AutomationControlled',
    '--disable-infobars',
    `--window-size=${viewport?.width || 1365},${viewport?.height || 900}`,
    ...(doMinimize && !headless ? ['--start-minimized'] : []),
    ...extraArgs
  ];

  if (cfg.profileName) {
    args.push(`--profile-directory=${cfg.profileName}`);
  }

  const defaultUA = process.platform === 'win32'
    ? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
    : 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

  const launchOpts = {
    headless,
    viewport,
    locale,
    timezoneId: 'America/Argentina/Buenos_Aires',
    userAgent: defaultUA,
    ignoreDefaultArgs: ['--enable-automation'],
    args,
    timeout: 45_000
  };

  if (cfg.executablePath && fs.existsSync(cfg.executablePath)) {
    launchOpts.executablePath = cfg.executablePath;
  }

  let context;
  try {
    context = await chromium.launchPersistentContext(cfg.profileDir, launchOpts);
  } catch (err) {
    if (/SingletonLock|ProcessSingleton|in use|lock/i.test(err.message)) {
      throw new Error(`El perfil "${cfg.profileName || cfg.profileDir}" está en uso por otra ventana abierta. Cerrá esa ventana o usá un Perfil Aislado (🌐 Perfil IG).`);
    }
    throw err;
  }

  await applyStealthToContext(context);

  // Sembrar cookies de respaldo si es un perfil aislado recién creado sin sessionid
  if (cfg.sessionFile && fs.existsSync(cfg.sessionFile)) {
    try {
      const existing = await context.cookies('https://www.instagram.com/');
      if (!existing.some(c => c.name === 'sessionid')) {
        const parsed = JSON.parse(fs.readFileSync(cfg.sessionFile, 'utf8'));
        if (Array.isArray(parsed?.cookies) && parsed.cookies.length > 0) {
          await context.addCookies(parsed.cookies);
        }
      }
    } catch {}
  }

  const page = context.pages()[0] || await context.newPage();
  return { context, page, config: cfg };
}

const handleOf = (client, fallback = '') => String(client?.igHandle || fallback || '').replace(/^@+/, '').trim();
// Sin perfil de navegador propio: la cuenta vive en tu Chrome. null = el puente no guarda ni pisa nada.
const PERSONAL = { profileDir: null, profileName: null };

/**
 * Verifica que la cuenta del cliente se pueda usar en TU Chrome (cambia de cuenta si hace falta).
 * Mismo formato de respuesta que antes, pero sin navegador bot.
 */
export async function verifyInstagramSessionInProfile(client) {
  const handle = handleOf(client);
  if (!handle) return { loggedIn: false, loggedInAs: null, ...PERSONAL, message: 'El cliente no tiene @usuario de Instagram.' };
  try {
    const { context } = await openInMyChrome(handle);
    await context.close().catch(() => {});
    return { loggedIn: true, loggedInAs: handle, ...PERSONAL, message: `Sesión activa como @${handle} en tu Chrome` };
  } catch (err) {
    return { loggedIn: false, loggedInAs: null, ...PERSONAL, message: err.message };
  }
}

/**
 * Conecta la cuenta del cliente en TU Chrome con su clave guardada: Más → Cambiar de cuenta → la elige,
 * o "Iniciar sesión en una cuenta" si todavía no está. (Antes abría un navegador bot aparte.)
 */
export async function loginInstagramInBotBrowser(client, { username, password }, onLog = () => {}) {
  const handle = handleOf(client, username);
  if (!handle) throw new Error('El cliente no tiene @usuario de Instagram: no sé qué cuenta poner en tu Chrome.');
  onLog(`🧑‍💻 Conectando @${handle} en tu Chrome (sin navegador bot)…`);
  const { context, account } = await openInMyChrome(handle, { credential: { username: username || handle, password }, log: onLog });
  await context.close().catch(() => {});
  return { ok: true, already: !account?.switched, loggedInAs: handle, ...PERSONAL, sessionFile: null };
}

/**
 * Sin clave guardada: en TU Chrome abre "Iniciar sesión en una cuenta" y espera a que inicies sesión a mano
 * con la cuenta del cliente (hasta timeoutMs). Si la cuenta ya está en "Cambiar de cuenta", la elige sola.
 */
export async function connectInstagramWithObserverBot(client, { onLog = () => {}, timeoutMs = 180_000 } = {}) {
  const expectedHandle = handleOf(client).toLowerCase();
  if (!expectedHandle) {
    return { ok: false, loggedIn: false, loggedInAs: null, expectedHandle: null, matchesExpected: false, ...PERSONAL, error: 'El cliente no tiene @usuario de Instagram cargado.' };
  }
  onLog(`🎯 Cuenta del cliente: @${expectedHandle}. Uso tu Chrome (sin navegador bot).`);
  try {
    const { context } = await openInMyChrome(expectedHandle, { log: onLog, manualLoginMs: timeoutMs });
    await context.close().catch(() => {});
    onLog(`✅ @${expectedHandle} quedó conectada en tu Chrome.`);
    return { ok: true, loggedIn: true, loggedInAs: expectedHandle, expectedHandle, matchesExpected: true, ...PERSONAL, sessionFile: null };
  } catch (err) {
    onLog(`❌ ${err.message}`);
    return { ok: false, loggedIn: false, loggedInAs: null, expectedHandle, matchesExpected: false, ...PERSONAL, error: err.message };
  }
}
