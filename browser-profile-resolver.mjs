import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright';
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

/**
 * Si la cuenta no tiene sesión en tu Chrome pero su clave está guardada (cifrada), inicia sesión sola
 * en un perfil de Chrome sin sesión (conectado a Playwriter). Devuelve true si quedó conectada.
 */
async function autoLoginInMyChrome(handle, log = m => console.log(m)) {
  if (!handle) return false;
  const { readAgencyDB } = await import('./agency-manager.mjs');
  const client = (readAgencyDB().clients || []).find(c => String(c.igHandle || '').replace(/^@/, '').toLowerCase() === handle.toLowerCase());
  if (!client?.igCredential?.data) return false;
  const { decryptCredential } = await import('./ig-credentials.mjs');
  const { loginClientInChrome } = await import('./chrome-profiles.mjs');
  log(`🔑 @${handle} no tiene sesión abierta en tu Chrome: inicio sesión con la clave guardada…`);
  await loginClientInChrome(client, decryptCredential(client.igCredential), log);
  return true;
}

const noCredentialHint = (handle) => ` Para que se conecte sola, cargá la clave en el admin: PROSPECTOS → 🔑 Conectar cuenta (o en el panel del cliente → 🔒 Mi Instagram) de @${handle}.`;

async function openInMyChrome(handle) {
  const { ensurePlaywriterReady, getPlaywriterCdpUrl, detectChromeInstagramAccount, trackOpenedTabs, acquireChromeTurn } = await import('./playwriter-helper.mjs');
  const releaseTurn = await acquireChromeTurn(`@${handle || 'cuenta'}`);
  try {
    await ensurePlaywriterReady();
    let triedLogin = false;
    for (;;) {
      let cdpUrl;
      try {
        cdpUrl = await getPlaywriterCdpUrl({ port: 19988, host: '127.0.0.1', account: handle });
      } catch (err) {
        // La cuenta no está abierta en ningún Chrome conectado → intentar iniciar sesión con la clave guardada
        if (!triedLogin && handle && /no está abierta/i.test(err.message)) {
          triedLogin = true;
          if (await autoLoginInMyChrome(handle)) continue;
          throw new Error(err.message + noCredentialHint(handle));
        }
        throw err;
      }
      const browser = await chromium.connectOverCDP(cdpUrl);
      const context = browser.contexts()[0];
      const tabs = trackOpenedTabs(context);
      const page = await context.newPage();
      if (handle) {
        await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => {});
        await page.waitForTimeout(4000);
        const detected = await detectChromeInstagramAccount(page);
        if (!detected || detected.toLowerCase() !== handle.toLowerCase()) {
          await tabs.closeAll();
          await browser.close().catch(() => {});
          // Sesión cerrada en ese perfil → iniciar sesión con la clave guardada y reintentar una vez
          if (!detected && !triedLogin) {
            triedLogin = true;
            if (await autoLoginInMyChrome(handle)) continue;
            throw new Error(`La sesión de @${handle} está cerrada en tu Chrome.${noCredentialHint(handle)}`);
          }
          throw new Error(detected
            ? `⏸ Salteado: tu Chrome tiene abierta @${detected}, no @${handle}. No se hizo nada en ninguna cuenta (no trabajo en la cuenta equivocada). Se hará cuando @${handle} esté abierta en su perfil de Chrome.`
            : `No pude confirmar la cuenta abierta en tu Chrome. Entrá a instagram.com con @${handle} y reintentá.`);
        }
      }
      // Cerrar = cerrar solo nuestra pestaña y soltar la conexión. Tu Chrome queda abierto.
      context.close = async () => { releaseTurn(); await tabs.closeAll(); await page.close().catch(() => {}); await browser.close().catch(() => {}); };
      return { context, page, config: { myChrome: true, igHandle: handle } };
    }
  } catch (err) {
    releaseTurn();
    throw err;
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
export async function launchClientBrowserContext(clientOrConfig, { headless = true, viewport = { width: 1280, height: 820 }, locale = 'es-AR', extraArgs = [], myChrome = true } = {}) {
  const cfg = clientOrConfig?.profileDir
    ? clientOrConfig
    : resolveClientBrowserConfig(clientOrConfig);

  // Por defecto las rondas de Instagram usan TU Chrome con Playwriter (sin robot aparte).
  // Para volver al navegador robot: KS_ROBOT_BROWSER=1 en .env.local
  if (myChrome && process.env.KS_ROBOT_BROWSER !== '1') {
    const handle = String(clientOrConfig?.igHandle || cfg.igHandle || (path.basename(cfg.sessionFile || '').match(/^instagram_auth_(.+)\.json$/) || [])[1] || '').replace(/^@/, '');
    return openInMyChrome(handle);
  }

  if (!fs.existsSync(cfg.profileDir)) {
    fs.mkdirSync(cfg.profileDir, { recursive: true });
  }

  const args = [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-blink-features=AutomationControlled',
    '--disable-infobars',
    `--window-size=${viewport?.width || 1365},${viewport?.height || 900}`,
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

/**
 * Verifica en vivo si el perfil del cliente tiene sesión iniciada en Instagram y qué @usuario está logueado.
 */
export async function verifyInstagramSessionInProfile(client) {
  const { context, page, config } = await launchClientBrowserContext(client, { headless: true, myChrome: false });
  try {
    await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 40_000 });
    await page.waitForTimeout(2500);

    if (/accounts\/(login|challenge|checkpoint)/i.test(page.url())) {
      return {
        loggedIn: false,
        loggedInAs: null,
        profileDir: config.profileDir,
        profileName: config.profileName || 'Default',
        message: 'Sin sesión iniciada. Abrí el perfil e iniciá sesión en Instagram.'
      };
    }

    const detected = await page.evaluate(() => {
      const hasNav = Boolean(document.querySelector('a[href*="/direct/"], svg[aria-label="Inicio"], svg[aria-label="Home"], svg[aria-label="Nueva publicación"], svg[aria-label="New post"]'));
      // Buscar el enlace del perfil propio en la barra lateral/inferior
      const reserved = new Set(['explore', 'reels', 'direct', 'accounts', 'stories', 'p', 'reel', 'tv', 'about', 'legal', 'privacy', 'terms']);
      let username = null;
      const profileLinks = [...document.querySelectorAll('nav a[href^="/"], a[role="link"][href^="/"]')];
      for (const a of profileLinks) {
        const href = a.getAttribute('href') || '';
        const m = href.match(/^\/([a-zA-Z0-9._]{1,30})\/?$/);
        if (m && !reserved.has(m[1].toLowerCase())) {
          const hasAvatarOrText = a.querySelector('img') || /perfil|profile/i.test(a.innerText || a.getAttribute('aria-label') || '');
          if (hasAvatarOrText) {
            username = m[1];
            break;
          }
        }
      }
      return { hasNav, username };
    });

    if (!detected.hasNav) {
      return {
        loggedIn: false,
        loggedInAs: null,
        profileDir: config.profileDir,
        profileName: config.profileName || 'Default',
        message: 'No se detectó sesión activa de Instagram en este perfil.'
      };
    }

    // Guardar storageState actualizado como respaldo
    if (config.sessionFile) {
      try { await context.storageState({ path: config.sessionFile }); } catch {}
    }

    return {
      loggedIn: true,
      loggedInAs: detected.username,
      profileDir: config.profileDir,
      profileName: config.profileName || 'Default',
      message: detected.username ? `Sesión activa como @${detected.username}` : 'Sesión activa en Instagram'
    };
  } finally {
    await context.close().catch(() => {});
  }
}

/**
 * Abre el navegador visible en el perfil asignado al cliente y observa hasta detectar
 * el inicio de sesión en Instagram, el @usuario conectado y si coincide con la cuenta esperada.
 */
export async function loginInstagramInBotBrowser(client, { username, password }, onLog = () => {}) {
  const config = resolveBotBrowserConfig(client);
  const { context, page } = await launchClientBrowserContext(config, {
    headless: false,
    viewport: { width: 1280, height: 820 },
    locale: 'es-AR',
    myChrome: false
  });
  const handle = String(client?.igHandle || username || '').replace(/^@+/, '').trim();
  const userSelector = 'input[name="username"], input[name="email"], input[autocomplete="username"], input[aria-label*="usuario" i], input[aria-label*="username" i], input[aria-label*="correo" i], input[aria-label*="email" i]';
  const passSelector = 'input[name="password"], input[name="pass"], input[type="password"], input[autocomplete="current-password"]';
  try {
    onLog(`🌐 Navegador bot abierto en ${config.profileDir}.`);
    await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => {});
    await page.waitForTimeout(2500);
    const hasSession = async () => (await context.cookies('https://www.instagram.com/').catch(() => [])).some(c => c.name === 'sessionid' && c.value);
    const hasLoggedInUi = async () => Boolean(await page.locator('a[href*="/direct/"], svg[aria-label="Inicio"], svg[aria-label="Home"], svg[aria-label="Nueva publicación"], svg[aria-label="New post"]').first().isVisible().catch(() => false));
    if (await hasSession() && !/accounts\/(login|challenge|checkpoint)/i.test(page.url()) && await hasLoggedInUi()) {
      onLog(`✅ @${handle} ya estaba conectada en el navegador bot.`);
      if (config.sessionFile) await context.storageState({ path: config.sessionFile }).catch(() => {});
      return { ok: true, already: true, profileDir: config.profileDir, sessionFile: config.sessionFile };
    }
    await page.goto('https://www.instagram.com/accounts/login/', { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => {});
    // Instagram suele mostrar primero una cuenta precargada con “Continuar”.
    // La cookie existe, pero todavía no hay sesión usable hasta confirmar este botón.
    const continueCandidates = [
      page.getByRole('button', { name: /^(continuar|continue)(\s+como.*)?$/i }).first(),
      page.locator('button, [role="button"]').filter({ hasText: /^(continuar|continue)(\s+como.*)?$/i }).first(),
      page.locator('button, [role="button"], a, div').filter({ hasText: /^(continuar|continue)(\s+como.*)?$/i }).first(),
      page.getByText(/^(continuar|continue)(\s+como.*)?$/i).first()
    ];
    for (const button of continueCandidates) {
      if (!(await button.isVisible().catch(() => false))) continue;
      onLog('▶️ Confirmando “Continuar” en Instagram…');
      await button.scrollIntoViewIfNeeded().catch(() => {});
      await button.click({ force: true }).catch(async () => {
        await button.evaluate(el => el.click()).catch(() => {});
      });
      await page.waitForTimeout(3500);
      break;
    }
    // Fallback para el layout donde Instagram pinta el control como un div sin
    // rol accesible: elegimos el nodo visible con el texto exacto más corto.
    if (!(await hasLoggedInUi()) && await page.locator(passSelector).first().isVisible().catch(() => false) === false) {
      const clickedTextControl = await page.evaluate(() => {
        const re = /^(continuar|continue)(\s+como.*)?$/i;
        const nodes = [...document.querySelectorAll('button, [role="button"], a, div')]
          .filter(el => re.test((el.textContent || '').trim()))
          .sort((a, b) => (a.textContent || '').trim().length - (b.textContent || '').trim().length);
        const target = nodes.find(el => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        });
        if (!target) return false;
        target.click();
        return true;
      }).catch(() => false);
      if (clickedTextControl) {
        onLog('▶️ Confirmando “Continuar” en Instagram…');
        await page.waitForTimeout(3500);
      }
    }
    if (await hasLoggedInUi()) {
      if (config.sessionFile) await context.storageState({ path: config.sessionFile }).catch(() => {});
      onLog(`✅ Sesión de @${handle} conectada en el navegador bot.`);
      return { ok: true, already: true, profileDir: config.profileDir, sessionFile: config.sessionFile };
    }
    const user = page.locator(userSelector).first();
    const pass = page.locator(passSelector).first();
    if (await user.isVisible().catch(() => false)) await user.fill(String(username || handle));
    await pass.waitFor({ state: 'visible', timeout: 30_000 });
    await pass.fill(String(password || ''));
    onLog('⌨️ El bot está escribiendo la credencial guardada…');
    await page.keyboard.press('Enter');
    const until = Date.now() + 5 * 60_000;
    while (Date.now() < until) {
      await page.waitForTimeout(3000);
      const url = page.url();
      if (/challenge|two_factor|checkpoint|auth_platform/i.test(url)) {
        onLog('📱 Instagram requiere una aprobación o código de seguridad. Esperando…');
        continue;
      }
      const wrong = await page.locator('text=/contraseña.*incorrecta|password.*incorrect|was incorrect/i').first().isVisible().catch(() => false);
      if (wrong) throw new Error('Instagram rechazó la contraseña guardada. Actualizala desde el panel del cliente.');
      if (await hasSession() && !/accounts\/login/i.test(url)) {
        if (config.sessionFile) await context.storageState({ path: config.sessionFile }).catch(() => {});
        onLog(`✅ Sesión de @${handle} conectada en el navegador bot.`);
        return { ok: true, profileDir: config.profileDir, sessionFile: config.sessionFile };
      }
    }
    throw new Error('El navegador bot agotó el tiempo esperando la sesión de Instagram.');
  } finally {
    await context.close().catch(() => {});
  }
}

export async function connectInstagramWithObserverBot(client, { onLog = () => {}, timeoutMs = 180_000 } = {}) {
  const expectedHandle = String(client?.igHandle || '').replace(/^@+/, '').trim().toLowerCase();
  const { context, page, config } = await launchClientBrowserContext(client, { headless: false, myChrome: false });
  let closedByUser = false;
  context.on('close', () => { closedByUser = true; });

  onLog(`🌐 Navegador abierto en perfil: ${config.profileName || 'Default'} (${config.profileDir})`);
  if (expectedHandle) {
    onLog(`🎯 Cuenta esperada para este cliente: @${expectedHandle}`);
  }
  onLog('👀 Bot observador activo: iniciá sesión en Instagram si todavía no estás conectado...');

  try {
    await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 45_000 });
    const startedAt = Date.now();
    let lastStage = '';

    while (!closedByUser && Date.now() - startedAt < timeoutMs) {
      await page.waitForTimeout(2000).catch(() => {});
      if (closedByUser) break;

      const currentUrl = page.url();
      if (/accounts\/(login|onetap|challenge|checkpoint|two_factor)/i.test(currentUrl)) {
        if (lastStage !== 'login') {
          lastStage = 'login';
          onLog('🔐 Esperando que completes el login / verificación en Instagram...');
        }
        continue;
      }

      const cookies = await context.cookies('https://www.instagram.com/').catch(() => []);
      const hasSessionCookie = cookies.some(c => c.name === 'sessionid' && c.value);
      if (!hasSessionCookie) continue;

      const detected = await page.evaluate(() => {
        const hasNav = Boolean(document.querySelector('a[href*="/direct/"], svg[aria-label="Inicio"], svg[aria-label="Home"], svg[aria-label="Nueva publicación"], svg[aria-label="New post"]'));
        const reserved = new Set(['explore', 'reels', 'direct', 'accounts', 'stories', 'p', 'reel', 'tv', 'about', 'legal', 'privacy', 'terms']);
        let username = null;
        const profileLinks = [...document.querySelectorAll('nav a[href^="/"], a[role="link"][href^="/"]')];
        for (const a of profileLinks) {
          const href = a.getAttribute('href') || '';
          const m = href.match(/^\/([a-zA-Z0-9._]{1,30})\/?$/);
          if (m && !reserved.has(m[1].toLowerCase())) {
            const hasAvatarOrText = a.querySelector('img') || /perfil|profile/i.test(a.innerText || a.getAttribute('aria-label') || '');
            if (hasAvatarOrText) {
              username = m[1];
              break;
            }
          }
        }
        return { hasNav, username };
      }).catch(() => ({ hasNav: false, username: null }));

      if (detected.hasNav) {
        if (config.sessionFile) {
          try { await context.storageState({ path: config.sessionFile }); } catch {}
        }
        const detectedLower = String(detected.username || '').toLowerCase();
        const matchesExpected = !expectedHandle || !detectedLower ? true : detectedLower === expectedHandle;

        if (detected.username) {
          onLog(`✅ Sesión detectada como @${detected.username}`);
          if (expectedHandle && !matchesExpected) {
            onLog(`⚠️ ATENCIÓN: La cuenta conectada es @${detected.username}, pero el cliente tiene configurado @${expectedHandle}.`);
          } else if (expectedHandle) {
            onLog(`🎯 Verificación exitosa: @${detected.username} coincide con el cliente.`);
          }
        } else {
          onLog('✅ Sesión de Instagram detectada y cookies guardadas en el perfil.');
        }

        await page.waitForTimeout(1200).catch(() => {});
        return {
          ok: true,
          loggedIn: true,
          loggedInAs: detected.username || null,
          expectedHandle: expectedHandle || null,
          matchesExpected,
          profileDir: config.profileDir,
          profileName: config.profileName || 'Default',
          sessionFile: config.sessionFile || null
        };
      }
    }

    return {
      ok: false,
      loggedIn: false,
      loggedInAs: null,
      expectedHandle: expectedHandle || null,
      matchesExpected: false,
      profileDir: config.profileDir,
      profileName: config.profileName || 'Default',
      error: closedByUser
        ? 'Se cerró la ventana del navegador antes de detectar la sesión iniciada.'
        : 'Tiempo de espera agotado (3 min) sin detectar inicio de sesión en Instagram.'
    };
  } finally {
    await context.close().catch(() => {});
  }
}

