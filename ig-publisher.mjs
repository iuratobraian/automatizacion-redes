import { chromium as coreChromium } from '@xmorse/playwright-core';
import { getCdpUrl } from 'playwriter';
import { getPlaywriterCdpUrl, ensurePlaywriterReady, trackOpenedTabs, acquireChromeTurn, extensionIdFromCdpUrl, wasOpenedByBot, minimizeChromeWindow, closeChromeAfterTask } from './playwriter-helper.mjs';
import { chromium as localChromium, devices } from 'playwright';
import path from 'path';
import fs from 'fs';
import { execFile } from 'child_process';
import { promisify } from 'util';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { resolveMediaAbsolutePath } from './utils/media-resolver.mjs';
import { ensureInstagramMp4, purgeOldFiles } from './video-compat.mjs';
import { applyStealthToContext, STEALTH_BROWSER_ARGS } from './browser-profile-resolver.mjs';

const execFileAsync = promisify(execFile);

dotenv.config({ path: '.env.local' });
dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT, '.agent', 'ig-config.json');

// Variables globales de ejecución
let args = {};
let type = 'feed';
let imagePath = '';
let caption = '¡Mentalidad de Trading! 🚀 #tradeshare #trading #forex';
let resolvedImagePath = '';

function parseArgs() {
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.replace('--', '');
      if (arg.includes('=')) {
        const [k, ...v] = arg.split('=');
        args[k.replace('--', '')] = v.join('=');
      } else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
        args[key] = argv[i + 1];
        i++; // saltar el valor
      } else {
        args[key] = true;
      }
    }
  }

  type = args.type || 'feed';
  imagePath = args.image || args.media || '';
  caption = args.caption || '¡Mentalidad de Trading! 🚀 #tradeshare #trading #forex';

  const preferredRatio = (type === 'story' || type === 'reel') ? 'vertical' : 'portrait';
  let resolvedList = [];

  const multiRaw = args['media-urls'] || args.images || (imagePath && imagePath.includes('|') ? imagePath : '');
  if (multiRaw) {
    resolvedList = multiRaw.split(/[|,]/).map(s => s.trim()).filter(Boolean).map(s => {
      if (/^https?:\/\//i.test(s)) return s;
      const resolved = resolveMediaAbsolutePath(s, preferredRatio);
      return resolved && fs.existsSync(resolved) ? resolved : '';
    }).filter(Boolean);
  } else if (imagePath) {
    if (/^https?:\/\//i.test(imagePath)) {
      resolvedList = [imagePath];
    } else {
      const resolved = resolveMediaAbsolutePath(imagePath, preferredRatio);
      if (resolved && fs.existsSync(resolved)) {
        resolvedList = [resolved];
      }
    }
  }

  if (resolvedList.length === 0) {
    const fallback = resolveMediaAbsolutePath('', preferredRatio);
    if (fallback && fs.existsSync(fallback)) {
      resolvedList = [fallback];
    } else {
      console.error('❌ Error: Falta --image/--media o los archivos especificados no existen.');
      process.exit(1);
    }
  }

  resolvedImagePath = resolvedList[0];
  globalThis.resolvedImagePathsList = resolvedList;
}

async function probeVideoStreams(filePath) {
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v', 'error',
      '-show_entries', 'stream=codec_type,codec_name,pix_fmt,width,height',
      '-of', 'json',
      filePath
    ], { timeout: 15000 });
    const parsed = JSON.parse(stdout || '{}');
    const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
    const video = streams.find(s => s.codec_type === 'video') || null;
    const audio = streams.find(s => s.codec_type === 'audio') || null;
    return { video, audio };
  } catch {
    return { video: null, audio: null };
  }
}

async function ensureMp4ForVideo(filePath, tmpDir) {
  const ext = path.extname(filePath).toLowerCase();
  // Primero por códec real (un «.mp4» puede traer VP9/Opus o fps muy bajos desde el navegador)
  try {
    const out = await ensureInstagramMp4(filePath, { tmpDir, log: console.log });
    return out.path;
  } catch (err) {
    console.warn(`  ⚠️ Revisión de códec falló (${err?.message || err}); sigo con el método por extensión.`);
  }
  if (!['.webm', '.mkv', '.avi', '.ogv', '.m4v'].includes(ext)) {
    return filePath;
  }
  const mp4Path = path.join(tmpDir, `reel_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.mp4`);
  const probe = await probeVideoStreams(filePath);
  const v = probe.video;
  const a = probe.audio;
  const isEvenDims = v && Number(v.width) > 0 && Number(v.height) > 0 && (Number(v.width) % 2 === 0) && (Number(v.height) % 2 === 0);
  const canRemuxH264 = v && v.codec_name === 'h264' && (!v.pix_fmt || v.pix_fmt === 'yuv420p') && isEvenDims;

  if (canRemuxH264) {
    console.log(`🎬 Remuxing ${path.basename(filePath)} (${ext} H.264) -> MP4 sin pérdida (100% calidad original)...`);
    const audioArgs = a
      ? (a.codec_name === 'aac' ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '256k', '-ar', '48000'])
      : ['-an'];
    try {
      await execFileAsync('ffmpeg', [
        '-y',
        '-i', filePath,
        '-c:v', 'copy',
        ...audioArgs,
        '-movflags', '+faststart',
        mp4Path
      ], { timeout: 120000 });
      if (fs.existsSync(mp4Path) && fs.statSync(mp4Path).size > 0) {
        const mb = (fs.statSync(mp4Path).size / (1024 * 1024)).toFixed(2);
        console.log(`  ✅ Video remuxeado sin pérdida (100%): ${path.basename(mp4Path)} (${mb} MB)`);
        return mp4Path;
      }
    } catch (remuxErr) {
      console.warn(`  ⚠️ Remux H.264 falló, usando recodificación de máxima calidad: ${remuxErr?.message || remuxErr}`);
    }
  }

  console.log(`🎬 Convirtiendo ${path.basename(filePath)} (${ext} ${v?.codec_name || 'video'}) -> MP4 alta calidad compatible con Instagram...`);
  const needsEvenScale = !isEvenDims;
  const vfArgs = needsEvenScale ? ['-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2:flags=lanczos'] : [];
  const audioArgs = a
    ? (a.codec_name === 'aac' ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '256k', '-ar', '48000'])
    : ['-an'];

  const encoderCandidates = [
    ['-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-profile:v', 'high', '-level', '4.2'],
    ['-c:v', 'libopenh264', '-profile:v', 'high', '-coder', 'cabac', '-rc_mode', 'quality', '-b:v', '22000k', '-maxrate', '30000k', '-qmin', '1', '-qmax', '12', '-allow_skip_frames', '0'],
    ['-c:v', 'libopenh264', '-b:v', '20000k', '-maxrate', '28000k', '-allow_skip_frames', '0'],
    ['-c:v', 'mpeg4', '-q:v', '1']
  ];
  let lastErr = null;
  for (const codecArgs of encoderCandidates) {
    try {
      await execFileAsync('ffmpeg', [
        '-y',
        '-i', filePath,
        ...vfArgs,
        ...codecArgs,
        '-pix_fmt', 'yuv420p',
        ...audioArgs,
        '-movflags', '+faststart',
        mp4Path
      ], { timeout: 180000 });
      if (fs.existsSync(mp4Path) && fs.statSync(mp4Path).size > 0) {
        const mb = (fs.statSync(mp4Path).size / (1024 * 1024)).toFixed(2);
        console.log(`  ✅ Video convertido a MP4 (${codecArgs[1]}): ${path.basename(mp4Path)} (${mb} MB)`);
        return mp4Path;
      }
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(`No se pudo convertir ${path.basename(filePath)} a MP4 para Instagram: ${lastErr?.message || 'ffmpeg falló'}`);
}

async function ensureLocalMediaFiles() {
  const tmpDir = path.join(ROOT, '.agent', 'tmp-media');
  if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
  purgeOldFiles(tmpDir);
  const updated = [];
  for (const item of globalThis.resolvedImagePathsList || []) {
    if (/^https?:\/\//i.test(item)) {
      console.log(`⬇️ Descargando media remota para publicar: ${item}`);
      const resp = await fetch(item, { signal: AbortSignal.timeout(5 * 60_000) });
      if (!resp.ok) throw new Error(`No se pudo descargar media (${resp.status}): ${item}`);
      const buf = Buffer.from(await resp.arrayBuffer());
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      const extMatch = item.split('?')[0].match(/\.(jpg|jpeg|png|webp|mp4|mov|webm|mkv|avi|m4v)$/i);
      const ext = extMatch ? extMatch[0].toLowerCase() : (ct.includes('webm') ? '.webm' : (ct.includes('video') ? '.mp4' : '.jpg'));
      const localPath = path.join(tmpDir, `pub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}${ext}`);
      fs.writeFileSync(localPath, buf);
      updated.push(await ensureMp4ForVideo(localPath, tmpDir));
    } else {
      updated.push(await ensureMp4ForVideo(item, tmpDir));
    }
  }
  if (updated.length > 0) {
    globalThis.resolvedImagePathsList = updated;
    resolvedImagePath = updated[0];
  }
}

const IPHONE_DEVICE = {
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1',
  viewport: { width: 430, height: 932 },
  screen: { width: 430, height: 932 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true
};

const DESKTOP_DEVICE = {
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  viewport: { width: 1280, height: 800 },
  screen: { width: 1280, height: 800 },
  deviceScaleFactor: 1,
  isMobile: false,
  hasTouch: false
};

let selectedAccount = 'braiurato';
let activeSessionPath = '';
let activeProfileDir = '';
let activeProfileName = '';
let activeExecutablePath = '';

async function runPublisher() {
  const action = String(args.action || '').toLowerCase();
  console.log(`🚀 Publicador Instagram (iPhone 14 Pro Max) - ${action ? `Acción: ${action.toUpperCase()}` : `Tipo: ${type.toUpperCase()}`}`);

  if (!action) {
    await ensureLocalMediaFiles();
  }

  let config = { headless: false };
  if (fs.existsSync(CONFIG_PATH)) {
    try { config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')); } catch (e) {}
  }

  selectedAccount = args.account || config.selectedAccount || process.env.IG_ACCOUNT || 'braiurato';
  // Instagram se publica SIEMPRE en tu Chrome (Playwriter + cambio de cuenta). El navegador robot ya no se usa:
  // Instagram bloqueaba las cuentas al ver la misma sesión en aparatos distintos.
  useMyChrome = true;
  crossPost = { facebook: args['share-facebook'] === '1', threads: args['share-threads'] === '1', set: args['share-facebook'] !== undefined || args['share-threads'] !== undefined };
  activeProfileDir = useMyChrome ? '' : (args['profile-dir'] || '');
  activeProfileName = args['profile-name'] || '';
  activeExecutablePath = args['executable-path'] || '';
  const cliSessionFile = args['session-file'] || '';
  const sessionPath = cliSessionFile && fs.existsSync(cliSessionFile)
    ? cliSessionFile
    : path.join(ROOT, '.agent', `instagram_auth_${selectedAccount}.json`);
  const fallbackSessionPath = path.join(ROOT, '.agent', 'instagram_auth.json');
  activeSessionPath = fs.existsSync(sessionPath) ? sessionPath : (fs.existsSync(fallbackSessionPath) ? fallbackSessionPath : '');

  if (useMyChrome) {
    console.log(`🧭 Modo "Mi Chrome": se usa tu Chrome real con la extensión Playwriter (no el navegador robot).`);
  } else if (!activeProfileDir && !activeSessionPath) {
    console.error(`❌ No hay sesión ni perfil guardado para @${selectedAccount}. Abrí 🌐 Perfil IG e iniciá sesión primero.`);
    process.exit(1);
  }

  console.log(`🔑 Cuenta: @${selectedAccount} | Perfil: ${activeProfileDir || 'N/A'}${activeProfileName ? ` (${activeProfileName})` : ''} | Sesión: ${activeSessionPath || 'Persistente'}`);

  const runHeadless = process.argv.includes('--headless');
  if (action === 'delete' || action === 'edit' || action === 'archive') {
    await manageInstagramPost(activeSessionPath, runHeadless, action, args['post-url'] || args.postUrl || '', args.caption || '');
  } else if (type === 'story') {
    await publishStory(activeSessionPath, runHeadless);
  } else if (type === 'reel' || type === 'reels') {
    await publishReel(activeSessionPath, runHeadless);
  } else {
    await publishFeed(activeSessionPath, runHeadless);
  }
}

let isPlaywriterUsed = false;
let tabTracker = null; // pestañas que el bot abrió en tu Chrome (se cierran todas al final)
let useMyChrome = false;
let crossPost = { facebook: false, threads: false, set: false };

// En "Mi Chrome" puede estar abierta OTRA cuenta: antes de publicar se confirma que sea la del cliente
/** Deja tu Chrome con la cuenta del cliente: si hay otra abierta, cambia (Más → Cambiar de cuenta) o inicia sesión con su clave. */
async function verifyChromeAccount(page, cdpUrl = '') {
  const { ensureInstagramAccount } = await import('./ig-account-switcher.mjs');
  try {
    await ensureInstagramAccount(page, selectedAccount, { extensionId: extensionIdFromCdpUrl(cdpUrl) });
  } catch (err) {
    // No dejar la pestaña abierta en tu Chrome si no se pudo poner la cuenta correcta.
    if (tabTracker) await tabTracker.closeAll().catch(() => {});
    await page.close().catch(() => {});
    throw err;
  }
}

/**
 * Pone UNA pestaña de tu Chrome en "modo celular" (lo mismo que Inspeccionar → modo dispositivo).
 * Usa varias capas porque Playwriter no siempre deja pasar todas las órdenes de Chrome:
 *  1) órdenes de emulación de Chrome (CDP), 2) tamaño de pantalla de iPhone,
 *  3) cabeceras de iPhone en cada pedido, 4) el navegador "dice" ser iPhone y táctil en la página.
 * Después confirma que Instagram realmente cargó la versión de celular.
 */
async function enableMobileModeInMyChrome(context, page) {
  const UA = IPHONE_DEVICE.userAgent;
  const { width, height } = IPHONE_DEVICE.viewport;
  const done = [];
  // Primero el tamaño (Playwright lo pone como "computadora"); después la emulación de celular lo pisa
  await page.setViewportSize({ width, height }).catch(() => {});
  try {
    const cdp = await context.newCDPSession(page);
    const tryCdp = async (m, p) => { try { await cdp.send(m, p); done.push(m.split('.')[1]); } catch {} };
    await tryCdp('Emulation.setUserAgentOverride', { userAgent: UA, platform: 'iPhone', userAgentMetadata: { platform: 'iOS', platformVersion: '17.0', architecture: '', model: 'iPhone', mobile: true, brands: [] } });
    await tryCdp('Network.setUserAgentOverride', { userAgent: UA, platform: 'iPhone' });
    await tryCdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: IPHONE_DEVICE.deviceScaleFactor || 3, mobile: true, screenWidth: width, screenHeight: height });
    await tryCdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await tryCdp('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' });
  } catch {}
  await page.setExtraHTTPHeaders({ 'User-Agent': UA, 'sec-ch-ua-mobile': '?1', 'sec-ch-ua-platform': '"iOS"' }).catch(() => {});
  await page.addInitScript((ua) => {
    const def = (obj, key, val) => { try { Object.defineProperty(obj, key, { get: () => val, configurable: true }); } catch {} };
    def(Navigator.prototype, 'userAgent', ua);
    def(Navigator.prototype, 'appVersion', ua.replace(/^Mozilla\//, ''));
    def(Navigator.prototype, 'platform', 'iPhone');
    def(Navigator.prototype, 'vendor', 'Apple Computer, Inc.');
    def(Navigator.prototype, 'maxTouchPoints', 5);
    def(Navigator.prototype, 'userAgentData', undefined);
    if (!('ontouchstart' in window)) window.ontouchstart = null;
    const mm = window.matchMedia.bind(window);
    window.matchMedia = (q) => {
      if (/pointer:\s*coarse|hover:\s*none/.test(q)) return { matches: true, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false; } };
      if (/pointer:\s*fine|hover:\s*hover/.test(q)) return { matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false; } };
      return mm(q);
    };
  }, UA).catch(() => {});
  // Sin "pantalla táctil" real, los toques se hacen con clic en el mismo punto
  const realTap = page.touchscreen.tap.bind(page.touchscreen);
  page.touchscreen.tap = async (x, y) => { try { await realTap(x, y); } catch { await page.mouse.click(x, y); } };

  await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => {});
  await page.waitForTimeout(4000);
  const check = await page.evaluate(() => ({
    ua: navigator.userAgent, w: Math.min(screen.width, innerWidth), coarse: matchMedia('(pointer: coarse)').matches,
    storyEntry: !!document.querySelector('a[href*="/create/story"], svg[aria-label*="historia" i], svg[aria-label*="story" i]') || /Tu historia|Your story/.test(document.body?.innerText || '')
  })).catch(() => ({}));
  console.log(`📱 Modo celular en tu Chrome: ${done.length ? done.join(', ') : 'capas de página'} · ancho ${check.w}px · ${/iPhone/.test(check.ua || '') ? 'se presenta como iPhone' : '⚠️ NO se presenta como iPhone'} · ${check.storyEntry ? 'Instagram muestra "Tu historia" ✅' : 'todavía no veo "Tu historia"'}`);
  if (!/iPhone/.test(check.ua || '') || (check.w || 999) > 600) {
    throw new Error('No pude poner tu Chrome en modo celular para la historia. Actualizá la extensión Playwriter y reintentá.');
  }
}

async function createMobileBrowser(sessionPath, headless) {
  let browser;
  let context;
  let page;

  isPlaywriterUsed = false;
  if (useMyChrome) {
    // Tu Chrome real, con una pestaña que se hace pasar por celular (como "Inspeccionar → modo dispositivo")
    await acquireChromeTurn(`historia en @${selectedAccount}`);
    await ensurePlaywriterReady({ account: selectedAccount });
    const cdpUrl = await getPlaywriterCdpUrl({ port: 19988, host: '127.0.0.1', account: useMyChrome ? selectedAccount : '' });
    const extId = extensionIdFromCdpUrl(cdpUrl);
    browser = await coreChromium.connectOverCDP(cdpUrl);
    isPlaywriterUsed = true;
    context = browser.contexts()[0];
    tabTracker = trackOpenedTabs(context);
    page = await context.newPage();
    if (process.env.KS_MINIMIZE_CHROME !== '0' && useMyChrome && extId && wasOpenedByBot(extId)) {
      await minimizeChromeWindow(context, page);
    }
    try {
      await verifyChromeAccount(page, cdpUrl);
      await enableMobileModeInMyChrome(context, page);
    } catch (err) {
      await page.close().catch(() => {});
      await tabTracker.closeAll().catch(() => {});
      await browser.close().catch(() => {});
      page = undefined;
      tabTracker = undefined;
      browser = undefined;
      throw err;
    }
    return { browser, context, page };
  }
  console.log('📱 Levantando Chromium local dedicado en modo MOBILE (iPhone 14 Pro Max)...');

  if (activeProfileDir) {
    if (!fs.existsSync(activeProfileDir)) fs.mkdirSync(activeProfileDir, { recursive: true });
    const pArgs = [...STEALTH_BROWSER_ARGS];
    if (activeProfileName) pArgs.push(`--profile-directory=${activeProfileName}`);
    const pOpts = { ...IPHONE_DEVICE, headless: headless === true, locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires', permissions: ['geolocation'], ignoreDefaultArgs: ['--enable-automation'], args: pArgs };
    if (activeExecutablePath && fs.existsSync(activeExecutablePath)) pOpts.executablePath = activeExecutablePath;
    context = await localChromium.launchPersistentContext(activeProfileDir, pOpts);
    await applyStealthToContext(context);
    if (sessionPath && fs.existsSync(sessionPath)) {
      try {
        const existing = await context.cookies('https://www.instagram.com/');
        if (!existing.some(c => c.name === 'sessionid')) {
          const parsed = JSON.parse(fs.readFileSync(sessionPath, 'utf8'));
          if (Array.isArray(parsed?.cookies) && parsed.cookies.length > 0) await context.addCookies(parsed.cookies);
        }
      } catch {}
    }
    browser = context;
    page = context.pages()[0] || await context.newPage();
    return { browser, context, page };
  }

  browser = await localChromium.launch({
    headless: headless === true,
    ignoreDefaultArgs: ['--enable-automation'],
    args: [...STEALTH_BROWSER_ARGS]
  });
  context = await browser.newContext({
    ...IPHONE_DEVICE,
    storageState: sessionPath,
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
    permissions: ['geolocation']
  });
  await applyStealthToContext(context);
  page = await context.newPage();

  return { browser, context, page };
}

async function createDesktopBrowser(sessionPath, headless) {
  let browser;
  let context;
  let page;

  if (activeProfileDir) {
    if (!fs.existsSync(activeProfileDir)) fs.mkdirSync(activeProfileDir, { recursive: true });
    console.log(`🌐 Levantando perfil del cliente en modo DESKTOP (${activeProfileDir}${activeProfileName ? ` / ${activeProfileName}` : ''})...`);
    const pArgs = [...STEALTH_BROWSER_ARGS, '--window-size=1365,900'];
    if (activeProfileName) pArgs.push(`--profile-directory=${activeProfileName}`);
    const pOpts = { ...DESKTOP_DEVICE, headless: headless === true, locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires', permissions: ['geolocation'], ignoreDefaultArgs: ['--enable-automation'], args: pArgs };
    if (activeExecutablePath && fs.existsSync(activeExecutablePath)) pOpts.executablePath = activeExecutablePath;
    context = await localChromium.launchPersistentContext(activeProfileDir, pOpts);
    await applyStealthToContext(context);
    if (sessionPath && fs.existsSync(sessionPath)) {
      try {
        const existing = await context.cookies('https://www.instagram.com/');
        if (!existing.some(c => c.name === 'sessionid')) {
          const parsed = JSON.parse(fs.readFileSync(sessionPath, 'utf8'));
          if (Array.isArray(parsed?.cookies) && parsed.cookies.length > 0) await context.addCookies(parsed.cookies);
        }
      } catch {}
    }
    browser = context;
    page = context.pages()[0] || await context.newPage();
    return { browser, context, page };
  }

  if (!useMyChrome) {
    console.log('🤖 Levantando navegador robot stealth en modo DESKTOP...');
    browser = await localChromium.launch({
      headless: headless === true,
      ignoreDefaultArgs: ['--enable-automation'],
      args: [...STEALTH_BROWSER_ARGS, '--window-size=1365,900']
    });
    context = await browser.newContext({
      ...DESKTOP_DEVICE,
      storageState: sessionPath || undefined,
      locale: 'es-AR',
      timezoneId: 'America/Argentina/Buenos_Aires',
      permissions: ['geolocation']
    });
    await applyStealthToContext(context);
    page = await context.newPage();
    return { browser, context, page };
  }

  try {
    console.log('🔗 [DESKTOP] Intentando conectar a Playwriter (Puerto 19988)...');
    if (useMyChrome) { await acquireChromeTurn(`publicar en @${selectedAccount}`); await ensurePlaywriterReady({ account: selectedAccount }); }
    const cdpUrl = await getPlaywriterCdpUrl({ port: 19988, host: '127.0.0.1', account: useMyChrome ? selectedAccount : '' });
    const extId = extensionIdFromCdpUrl(cdpUrl);
    browser = await coreChromium.connectOverCDP(cdpUrl);
    isPlaywriterUsed = true;
    console.log('✅ ¡Conectado a Playwriter en modo DESKTOP!');
    context = browser.contexts()[0];
    tabTracker = trackOpenedTabs(context);
    page = await context.newPage();
    if (process.env.KS_MINIMIZE_CHROME !== '0' && useMyChrome && extId && wasOpenedByBot(extId)) {
      await minimizeChromeWindow(context, page);
    }
    try {
      if (useMyChrome) await verifyChromeAccount(page, cdpUrl);
    } catch (err) {
      await page.close().catch(() => {});
      await tabTracker.closeAll().catch(() => {});
      await browser.close().catch(() => {});
      page = undefined;
      tabTracker = undefined;
      browser = undefined;
      throw err;
    }
  } catch (e) {
    if (useMyChrome) {
      throw new Error(/Tu Chrome está con|No pude|No tengo la clave|contraseña|clave|campo de usuario|Cambiar de cuenta|Playwriter/.test(e.message) ? e.message
        : `No me pude conectar a tu Chrome (${e.message}). Prendé Playwriter: en la terminal "npx -y playwriter@latest session new" y tocá el ícono de la extensión en una pestaña.`);
    }
    console.warn(`⚠️ Conexión a Playwriter falló (${e.message}). Levantando local Chromium con sesión de respaldo...`);
    browser = await localChromium.launch({
      headless: headless === true,
      ignoreDefaultArgs: ['--enable-automation'],
      args: [...STEALTH_BROWSER_ARGS, '--window-size=1365,900']
    });
    context = await browser.newContext({
      ...DESKTOP_DEVICE,
      storageState: sessionPath,
      locale: 'es-AR',
      timezoneId: 'America/Argentina/Buenos_Aires',
      permissions: ['geolocation']
    });
    await applyStealthToContext(context);
    page = await context.newPage();
  }

  return { browser, context, page };
}


// Cerrar TODOS los popups persistentes de Instagram y guardar el estado
async function dismissAllPopups(page, context) {
  await page.waitForTimeout(2000);

  // Lista completa de botones de popups conocidos
  const popupTexts = [
    'Activar',           // "La pestaña de mensajes tiene un nuevo diseño"
    'Aceptar',           // Variante del anterior
    'Ahora no',          // "Guardar información de inicio de sesión"
    'Not Now',           // Inglés
    'Guardar información', // Guardar sesión
    'Guardar',           // Variante
    'Cancelar',          // Cerrar diálogos
  ];

  for (const text of popupTexts) {
    try {
      const btn = page.locator(`button:has-text("${text}"), div[role="button"]:has-text("${text}")`);
      if (await btn.count() > 0) {
        await btn.first().click();
        await page.waitForTimeout(1200);
        console.log(`🔇 Popup "${text}" cerrado.`);
      }
    } catch (e) {}
  }

  // Cerrar banner "Usar app" (X)
  try {
    const xBtn = page.locator('svg[aria-label="Cerrar"], svg[aria-label="Close"]');
    if (await xBtn.count() > 0) {
      await xBtn.first().click();
      await page.waitForTimeout(800);
      console.log('🔇 Banner "Usar app" cerrado.');
    }
  } catch (e) {}

  // Guardar storageState actualizado para que los popups no vuelvan a aparecer
  try {
    if (!isPlaywriterUsed) {
      await context.storageState({ path: activeSessionPath });
      console.log('💾 Estado de sesión actualizado (popups no volverán).');
    }
  } catch (e) {
    console.warn('⚠️ No se pudo guardar storageState:', e.message);
  }
}

async function debugScreenshot(page, name) {
  const filePath = path.join(ROOT, 'public', 'generated_posts', `debug_${name}.png`);
  await page.screenshot({ path: filePath }).catch(() => {});
  console.log(`📸 [Debug] ${name}`);
}

async function focusShareByTabs(page, expectedTabs = 13, maxTabs = 20) {
  // Avanza con Tab desde la descripción y se detiene en cuanto el foco cae en "Compartir".
  // Instagram pide 13 Tabs en reels y 15 en feed, pero puede cambiar: por eso se verifica en cada paso.
  const editor = page.locator('div[role="dialog"] textarea, div[role="dialog"] div[role="textbox"], div[role="dialog"] div[contenteditable="true"]').first();
  if (await editor.count() === 0) return 0;
  await editor.focus({ timeout: 2000 }).catch(() => {});
  await editor.click({ force: true, timeout: 2000 }).catch(() => {});
  await page.waitForTimeout(300);
  for (let t = 1; t <= maxTabs; t++) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(110);
    const onShare = await page.evaluate(() => {
      const el = document.activeElement;
      const text = (el?.textContent || el?.getAttribute?.('aria-label') || '').trim().toLowerCase();
      return ['compartir', 'share', 'publicar'].includes(text) && el.getAttribute('aria-disabled') !== 'true';
    }).catch(() => false);
    if (onShare) {
      console.log(`  ⌨️ "Compartir" enfocado tras ${t} Tab${t === 1 ? '' : 's'} (esperado: ${expectedTabs}).`);
      return t;
    }
  }
  console.log(`  ⚠️ No se llegó a "Compartir" con ${maxTabs} Tabs; se usa el click directo.`);
  return 0;
}

async function shareAlreadyDone(page) {
  return page.evaluate(() => {
    const dialog = document.querySelector('div[role="dialog"]');
    if (!dialog) return true;
    const txt = (dialog.textContent || '').toLowerCase();
    if (/(publicación|reel) (ha sido )?compartid|your (post|reel) has been shared|se compartió/.test(txt)) return true;
    const btn = [...dialog.querySelectorAll('button, div[role="button"]')].find(el => ['compartir', 'share', 'publicar'].includes((el.textContent || '').trim().toLowerCase()));
    return !btn && /compartiendo|sharing/.test(txt) ? true : false;
  }).catch(() => false);
}

/**
 * Espera a que Instagram TERMINE de publicar. Un Reel puede tardar minutos en "Compartiendo...":
 * si se navega a otra página antes, la publicación se cancela.
 * Devuelve 'shared' | 'closed_after_sharing' | 'closed' | 'error' | 'idle' | 'timeout'.
 */
async function waitForIgShareComplete(page, { timeoutMs = 6 * 60_000, idleLimitMs = 30_000 } = {}) {
  const started = Date.now();
  let sawSharing = false;
  let idleSince = 0;
  let lastLog = 0;
  while (Date.now() - started < timeoutMs) {
    const state = await page.evaluate(() => {
      const dialog = [...document.querySelectorAll('div[role="dialog"]')].find(d => d.offsetParent !== null || d.getClientRects().length);
      if (!dialog) return 'closed';
      const txt = (dialog.innerText || '').toLowerCase().replace(/\s+/g, ' ');
      if (/se compartió|se ha compartido|ha sido compartid|tu reel (se )?(ha )?compartid|has been shared|was shared|reel shared|post shared/.test(txt)) return 'shared';
      if (/no se pudo|couldn.t be shared|something went wrong|algo salió mal|error al compartir|inténtalo de nuevo|try again/.test(txt)) return 'error';
      if (/compartiendo|sharing|procesando|processing|subiendo|uploading/.test(txt)) return 'sharing';
      return 'idle';
    }).catch(() => 'unknown');

    if (state === 'shared' || state === 'error') return state;
    if (state === 'closed') return sawSharing ? 'closed_after_sharing' : 'closed';
    if (state === 'sharing') { sawSharing = true; idleSince = 0; }
    else if (state === 'idle') {
      idleSince = idleSince || Date.now();
      if (!sawSharing && Date.now() - idleSince > idleLimitMs) return 'idle'; // el clic en Compartir no hizo nada
    }
    if (Date.now() - lastLog > 20_000) {
      lastLog = Date.now();
      console.log(`  ⏳ Instagram sigue ${state === 'sharing' ? 'compartiendo' : 'procesando'} (${Math.round((Date.now() - started) / 1000)}s)...`);
    }
    await page.waitForTimeout(2000);
  }
  return 'timeout';
}

/** Cierra el aviso final ("Listo" / X) SIN teclas a ciegas: Enter o Escape en mal momento cancelan la publicación. */
async function closeIgSuccessDialog(page) {
  try {
    const btn = page.locator('div[role="dialog"] button:has-text("Listo"), div[role="dialog"] button:has-text("Done"), div[role="dialog"] button:has-text("Cerrar"), div[role="dialog"] [aria-label="Cerrar"], div[role="dialog"] [aria-label="Close"]').first();
    if (await btn.count() > 0 && await btn.isVisible()) {
      await btn.click({ timeout: 3000 });
      console.log('  ✅ Aviso final cerrado.');
      await page.waitForTimeout(1200);
    }
  } catch {}
}

/** Como shareAlreadyDone, pero si Instagram dice "Compartiendo..." espera a que termine en vez de dar el post por publicado. */
async function shareConfirmed(page) {
  if (!(await shareAlreadyDone(page))) return false;
  const outcome = await waitForIgShareComplete(page);
  return outcome === 'shared' || outcome === 'closed_after_sharing' || outcome === 'closed';
}

// Interruptores "Compartir también en Facebook / Threads" del último paso, según lo que eligió el cliente
async function applyCrossPostToggles(page) {
  if (!crossPost.set) return;
  try {
    for (const label of ['Compartir en', 'Share to', 'Configuración avanzada', 'Advanced settings']) {
      const head = page.locator(`div[role="dialog"] :text-is("${label}")`).first();
      if (await head.isVisible().catch(() => false)) {
        const already = await page.locator('div[role="dialog"] :text("Facebook"), div[role="dialog"] :text("Threads")').first().isVisible().catch(() => false);
        if (!already) { await head.click().catch(() => {}); await page.waitForTimeout(800); }
      }
    }
    const result = await page.evaluate((want) => {
      const out = [];
      const dialog = [...document.querySelectorAll('div[role="dialog"]')].pop() || document;
      for (const [name, on] of [['Facebook', want.facebook], ['Threads', want.threads]]) {
        const switches = [...dialog.querySelectorAll('input[type="checkbox"], [role="switch"], [role="checkbox"]')];
        const sw = switches.find(el => {
          let n = el; for (let i = 0; i < 6 && n; i++, n = n.parentElement) { if ((n.textContent || '').includes(name)) return true; }
          return false;
        });
        if (!sw) { out.push(`${name}: sin interruptor`); continue; }
        const isOn = sw.checked === true || sw.getAttribute('aria-checked') === 'true';
        if (isOn !== on) sw.click();
        out.push(`${name}: ${on ? 'sí' : 'no'}`);
      }
      return out.join(' · ');
    }, crossPost);
    console.log(`  🔁 Compartir también → ${result}`);
    await page.waitForTimeout(600);
  } catch (e) { console.log(`  ⚠️ No pude ajustar Facebook/Threads: ${e.message}`); }
}

async function clickShareButton(page, expectedTabs = 15) {
  await applyCrossPostToggles(page);
  console.log('🚀 Publicando — buscando botón "Compartir"...');
  
  const MAX_RETRIES = 3;
  
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    console.log(`  🔄 Intento ${attempt}/${MAX_RETRIES}...`);
    
    // Esperar que el botón no esté deshabilitado (IG lo deshabilita mientras procesa)
    try {
      await page.waitForFunction(() => {
        const els = [...document.querySelectorAll('div[role="dialog"] button, div[role="dialog"] div[role="button"]')];
        const shareBtn = els.find(el => {
          const text = (el.textContent || '').trim().toLowerCase();
          return text === 'compartir' || text === 'share' || text === 'publicar';
        });
        return shareBtn && shareBtn.getAttribute('aria-disabled') !== 'true' && shareBtn.offsetParent !== null;
      }, { timeout: 15000 });
    } catch (e) {
      console.log('  ⚠️ Timeout esperando que el botón se habilite o se detecte.');
    }

    // Esperar un momento para que IG termine de procesar
    await page.waitForTimeout(2000);

    let clicked = false;

    // ESTRATEGIA 0: Elemento pinneado por Playwriter (Playwriter Pinned Elem)
    try {
      console.log('  🎯 Probando si existe el botón pinneado globalThis.playwriterPinnedElem1 en el navegador...');
      const hasPinned = await page.evaluate(() => {
        if (globalThis.playwriterPinnedElem1) {
          globalThis.playwriterPinnedElem1.click();
          return true;
        }
        return false;
      });
      if (hasPinned) {
        console.log('  ✅ Click exitoso en el elemento pinneado globalThis.playwriterPinnedElem1!');
        clicked = true;
        await page.waitForTimeout(5000);
      }
    } catch (e) {
      console.log(`  ⚠️ Falló click en elemento pinneado: ${e.message}`);
    }

    // ESTRATEGIA 1: Teclado nativo — Tab hasta que el foco esté en "Compartir" y Enter
    if (!clicked) {
      try {
        if (await shareConfirmed(page)) return true;
        const tabs = await focusShareByTabs(page, expectedTabs);
        if (tabs > 0) {
          await page.keyboard.press('Enter');
          clicked = true;
          await page.waitForTimeout(4000); // Esperar a que comience la subida
        }
      } catch (e) {
        console.log(`  ⚠️ Falló estrategia de teclado nativo: ${e.message}`);
      }
    }

    // ESTRATEGIA 2: JS evaluate — encontrar el div o button con texto "Compartir" o "Share"
    if (!clicked) {
      console.log('  🔧 Intentando via JS evaluate (Compartir/Share button/div)...');
      clicked = await page.evaluate(() => {
        const dialog = document.querySelector('div[role="dialog"]');
        if (!dialog) return false;
        
        // Encontrar todos los elementos button y div[role="button"] en el diálogo
        const elements = [...dialog.querySelectorAll('button, div[role="button"], span[role="button"]')];
        const shareBtn = elements.find(el => {
          const text = (el.textContent || el.innerText || '').trim().toLowerCase();
          return text === 'compartir' || text === 'share' || text === 'publicar';
        });
        
        if (shareBtn) {
          // Bypassear el overlay cliqueando directamente por JS
          shareBtn.click();
          return true;
        }
        return false;
      });
      if (clicked) console.log('  ✅ Click exitoso via JS evaluate en el botón "Compartir".');
    }

    // ESTRATEGIA 3: Selectores de texto (español e inglés) via Playwright Click
    if (!clicked) {
      const shareButtonSelectors = [
        'div[role="dialog"] div[role="button"]:has-text("Compartir")',
        'div[role="dialog"] button:has-text("Compartir")',
        'div[role="dialog"] div[role="button"]:has-text("Share")',
        'div[role="dialog"] button:has-text("Share")',
        'button[type="button"]:has-text("Compartir")',
        'button[type="button"]:has-text("Share")',
        'div[role="button"]:has-text("Compartir")',
        'div[role="button"]:has-text("Share")',
      ];

      for (const selector of shareButtonSelectors) {
        try {
          const el = page.locator(selector).last();
          if (await el.isVisible({ timeout: 2000 })) {
            const isDisabled = await el.getAttribute('disabled');
            const ariaDisabled = await el.getAttribute('aria-disabled');
            if (!isDisabled && ariaDisabled !== 'true') {
              await el.scrollIntoViewIfNeeded().catch(() => {});
              await el.click({ timeout: 5000 });
              clicked = true;
              console.log(`  ✅ Click exitoso con selector: ${selector}`);
              break;
            }
          }
        } catch (e) { continue; }
      }
    }

    // ESTRATEGIA 4: Force click en el div/button del dialog
    if (!clicked) {
      console.log('  🔧 Intentando force click por selector de texto...');
      try {
        const fallback = page.locator('div[role="dialog"] div[role="button"]:has-text("Compartir"), div[role="dialog"] button:has-text("Compartir"), div[role="dialog"] div[role="button"]:has-text("Share"), div[role="dialog"] button:has-text("Share")').last();
        await fallback.click({ force: true, timeout: 5000 });
        clicked = true;
        console.log('  ✅ Click exitoso via force click en selector.');
      } catch (e) {}
    }

    if (!clicked) {
      console.log(`  ❌ No se pudo hacer click en intento ${attempt}.`);
      if (attempt < MAX_RETRIES) {
        const delay = attempt * 3000;
        console.log(`  ⏳ Esperando ${delay / 1000}s antes del próximo intento...`);
        await page.waitForTimeout(delay);
      }
      continue;
    }

    // Esperar a que Instagram TERMINE de publicar (no navegar antes: cancelaría el Reel)
    console.log('  ⏳ Esperando a que Instagram termine de publicar...');
    const outcome = await waitForIgShareComplete(page);
    if (outcome === 'shared' || outcome === 'closed_after_sharing') {
      console.log('✅ Instagram confirmó la publicación.');
      return true;
    }
    if (outcome === 'closed') {
      console.log('✅ Publicación enviada (el diálogo se cerró).');
      return true;
    }
    if (outcome === 'timeout') {
      console.log('❌ Instagram no terminó de publicar en 6 minutos.');
      return false;
    }
    const published = false;
    
    // Si llegamos aquí, el click se hizo pero no se confirmó la publicación
    console.log(`  ⚠️ Click realizado pero no se confirmó la publicación. Reintentando...`);
    if (attempt < MAX_RETRIES) {
      await page.waitForTimeout(3000);
    }
  }
  
  console.log('❌ No se pudo publicar después de todos los intentos.');
  return false;
}

/**
 * Activa "Información de IA" (etiqueta de contenido hecho con IA) en el paso de descripción,
 * dentro de "Configuración avanzada". Es obligatorio para video realista generado con IA.
 * Si Instagram no muestra el interruptor en esta vista, se informa en el log y se sigue.
 */
async function enableAiLabelIfNeeded(page) {
  if (String(args['ai-label'] || '') !== '1') return;
  try {
    const adv = page.locator('div[role="dialog"] :text-matches("Configuración avanzada|Advanced settings", "i")').first();
    if (await adv.count() > 0 && await adv.isVisible()) { await adv.click({ timeout: 3000 }); await page.waitForTimeout(900); }
    const done = await page.evaluate(() => {
      const dialog = document.querySelector('div[role="dialog"]');
      if (!dialog) return 'sin-dialogo';
      const rows = [...dialog.querySelectorAll('div, label, span')].filter(el => /informaci[oó]n de ia|etiqueta de ia|ai info|ai label|creado con ia|made with ai/i.test(el.textContent || '') && (el.textContent || '').length < 160);
      for (const row of rows) {
        const box = row.closest('div')?.parentElement || row;
        const sw = box.querySelector('input[type="checkbox"], [role="switch"]');
        if (!sw) continue;
        const on = sw.getAttribute('aria-checked') === 'true' || sw.checked === true;
        if (!on) sw.click();
        return 'activada';
      }
      return 'no-encontrada';
    });
    console.log(done === 'activada' ? '  🤖 Etiqueta "Información de IA" activada.' : '  ⚠️ No encontré el interruptor de "Información de IA" en esta vista; revisá la etiqueta a mano en Instagram.');
  } catch (e) {
    console.log(`  ⚠️ No se pudo activar la etiqueta de IA: ${e.message}`);
  }
}

async function navigateIGPostWizard(page, caption, { expectedTabs = 15 } = {}) {
  console.log('➡️ Avanzando en el asistente (Siguiente / Next)...');
  
  for (let step = 1; step <= 3; step++) {
    await page.waitForTimeout(2000);
    
    // Si aparece el botón Compartir o el campo de caption, salir
    const shareVisible = await page.locator('div[role="dialog"] button:has-text("Compartir"), div[role="dialog"] button:has-text("Share"), div[role="dialog"] div[role="button"]:has-text("Compartir"), div[role="dialog"] div[role="button"]:has-text("Share")').isVisible().catch(() => false);
    if (shareVisible) {
      console.log('  ✨ Botón Compartir / Share ya visible, deteniendo avance.');
      break;
    }

    // ESTRATEGIA A: evaluate directo (más robusto contra overlays de Instagram)
    const nextClicked = await page.evaluate(() => {
      const dialog = document.querySelector('div[role="dialog"]');
      if (!dialog) return false;
      const buttons = [...dialog.querySelectorAll('button, div[role="button"], span[role="button"]')];
      const next = buttons.find(b => {
        const t = (b.textContent || '').trim().toLowerCase();
        return t === 'siguiente' || t === 'next';
      });
      if (next) {
        next.click();
        return true;
      }
      return false;
    });

    if (nextClicked) {
      console.log(`  ✅ Siguiente (Paso ${step}) via evaluate click.`);
      await page.waitForTimeout(2500);
    } else {
      // ESTRATEGIA B: Fallback con page.locator de Playwright
      let nextFoundFallback = false;
      const nextButtonSelectors = [
        'div[role="dialog"] button:has-text("Siguiente")',
        'div[role="dialog"] button:has-text("Next")',
        'div[role="dialog"] div[role="button"]:has-text("Siguiente")',
        'div[role="dialog"] div[role="button"]:has-text("Next")',
      ];
      for (const sel of nextButtonSelectors) {
        try {
          const btn = page.locator(sel).last();
          if (await btn.isVisible({ timeout: 1500 })) {
            await btn.click({ force: true, timeout: 2000 });
            nextFoundFallback = true;
            console.log(`  ✅ Siguiente (Paso ${step}) via locator click fallback (${sel}).`);
            await page.waitForTimeout(2500);
            break;
          }
        } catch (e) {}
      }
      
      if (!nextFoundFallback) {
        console.log(`  ⚠️ No se encontró botón Siguiente/Next en el paso ${step}.`);
        break;
      }
    }
  }

  await debugScreenshot(page, 'feed_05_caption');

  // Escribir caption antes de compartir
  console.log('📝 Escribiendo caption...');
  let captionFilled = false;
  
  // Intentar usando playwright standard (con selectores restringidos al diálogo)
  for (const sel of ['div[role="dialog"] textarea', 'div[role="dialog"] div[role="textbox"]', 'div[role="dialog"] div[contenteditable="true"]']) {
    try {
      const el = page.locator(sel).first();
      if (await el.count() > 0) {
        await el.click();
        await page.waitForTimeout(500);
        await el.fill(caption);
        captionFilled = true;
        console.log('  ✅ Caption escrita.');
        break;
      }
    } catch (e) {}
  }

  // Fallback con evaluate directo por si falla el fill de playwright (por overlays)
  if (!captionFilled) {
    console.log('  🔧 Intentando escribir caption via evaluate...');
    captionFilled = await page.evaluate((text) => {
      const editor = document.querySelector('div[role="dialog"] textarea, div[role="dialog"] div[role="textbox"], div[role="dialog"] div[contenteditable="true"]');
      if (editor) {
        if (editor.tagName.toLowerCase() === 'textarea') {
          editor.value = text;
          editor.dispatchEvent(new Event('input', { bubbles: true }));
        } else {
          editor.textContent = text;
          editor.dispatchEvent(new Event('input', { bubbles: true }));
        }
        return true;
      }
      return false;
    }, caption);
    if (captionFilled) console.log('  ✅ Caption escrita via evaluate.');
  }

  await enableAiLabelIfNeeded(page);
  await page.waitForTimeout(1000);
  await debugScreenshot(page, 'feed_06_before_share');

  // Tab hasta "Compartir" (13 en reels, 15 en feed) verificando el foco en cada paso
  console.log(`⌨️ [TECLADO] Buscando "Compartir" con Tab desde la descripción (esperado: ${expectedTabs})...`);
  try {
    const tabs = await focusShareByTabs(page, expectedTabs);
    if (tabs > 0) {
      await page.keyboard.press('Enter');
      await page.waitForTimeout(1500);
    }
  } catch (e) {
    console.warn('⚠️ Error en la secuencia de Tabs:', e.message);
  }

  // Ahora sí, verificar y respaldar con clickShareButton
  if (await shareConfirmed(page)) return true;
  return await clickShareButton(page, expectedTabs);
}

// ═══════════════════════════════════════════════════════════════
// 📌 PUBLICAR EN EL FEED
// ═══════════════════════════════════════════════════════════════
async function clickCreateOrPostButton(page) {
  const selectors = [
    'svg[aria-label="Nueva publicación"]',
    'svg[aria-label="New post"]',
    'svg[aria-label="Publicación"]',
    'svg[aria-label="Crear"]',
    'svg[aria-label="Create"]',
    '[aria-label="Nueva publicación"]',
    '[aria-label="New post"]',
    '[aria-label="Publicación"]',
    '[aria-label="Crear"]',
    '[aria-label="Create"]',
    'a[role="link"]:has-text("Publicación")',
    'span:text-is("Publicación")',
    'a[role="link"]:has-text("Crear")',
    'a[role="link"]:has-text("Create")',
    'div[role="button"]:has-text("Crear")',
    'div[role="button"]:has-text("Create")',
    'span:text-is("Crear")',
    'span:text-is("Create")',
    'nav span:has-text("Crear")',
    'nav span:has-text("Create")'
  ];
  for (const sel of selectors) {
    try {
      const el = page.locator(sel).first();
      if (await el.count() > 0 && await el.isVisible()) {
        await el.click();
        console.log(`  ✅ Crear/Publicación (${sel})`);
        return true;
      }
    } catch {}
  }
  try {
    const byRole = page.getByRole('link', { name: /crear|create|nueva publicación|new post|publicación/i }).first();
    if (await byRole.count() > 0 && await byRole.isVisible()) {
      await byRole.click();
      console.log('  ✅ Crear/Publicación por getByRole link');
      return true;
    }
  } catch {}
  return false;
}

// ═══════════════════════════════════════════════════════════════
// 📂 Abrir el diálogo de subida de Instagram (Crear → Publicación/Reel → archivo)
// Instagram cambia seguido este menú. Esta función prueba varias vías, evita el
// enlace "Reels" de la barra lateral (que navega a otra página) y deja un
// diagnóstico en el log si no logra abrir el diálogo.
// ═══════════════════════════════════════════════════════════════
const IG_SELECT_FILE_BUTTONS = [
  'div[role="dialog"] button:has-text("Seleccionar de la computadora")',
  'div[role="dialog"] button:has-text("Seleccionar desde la computadora")',
  'div[role="dialog"] button:has-text("Select from computer")',
  'div[role="dialog"] button:has-text("Select from device")',
  'div[role="dialog"] div[role="button"]:has-text("Seleccionar")',
  'div[role="dialog"] button:has-text("Seleccionar")',
  'div[role="dialog"] button:has-text("Select")'
];

async function igDialogDiagnostics(page, tag) {
  const info = await page.evaluate(() => {
    const vis = el => !!(el.offsetParent || el.getClientRects().length);
    const dialogs = [...document.querySelectorAll('div[role="dialog"]')].filter(vis).map(d => (d.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 200));
    const items = [...document.querySelectorAll('[role="menuitem"], [role="menu"] a, [role="menu"] [role="button"], div[role="dialog"] button, div[role="dialog"] [role="button"]')]
      .filter(vis).map(e => (e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 50)).filter(Boolean).slice(0, 25);
    return { url: location.pathname, dialogs, items, fileInputs: document.querySelectorAll('input[type="file"]').length };
  }).catch(() => null);
  console.log(`  🔎 [diagnóstico ${tag}] ${JSON.stringify(info)}`);
}

/** 'input' si ya hay un <input type=file>, 'button' si hay botón "Seleccionar de la computadora", '' si no. */
async function igUploadReady(page) {
  if (await page.locator('input[type="file"]').count() > 0) return 'input';
  for (const sel of IG_SELECT_FILE_BUTTONS) {
    try {
      const b = page.locator(sel).first();
      if (await b.count() > 0 && await b.isVisible()) return 'button';
    } catch {}
  }
  return '';
}

/**
 * Hace clic en una opción del menú Crear ("Publicación", "Reel"...) sin tocar los enlaces de
 * navegación de la barra lateral. Prueba, en orden: clic real de Playwright por rol, por texto,
 * clic de mouse en las coordenadas del elemento y, al final, clic por JavaScript.
 * Devuelve la etiqueta elegida o ''.
 */
async function clickIgCreateMenuOption(page, labels) {
  const safeLabel = l => l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const isNavLink = async loc => loc.evaluate(el => {
    const a = el.closest('a[href]');
    const href = a?.getAttribute('href') || '';
    return /^\/(reels?)?\/?$|^\/reels?\/|^\/explore|^\/direct/.test(href);
  }).catch(() => false);

  for (const label of labels) {
    const re = new RegExp(`^\\s*${safeLabel(label)}\\s*$`, 'i');
    const reStart = new RegExp(`^\\s*${safeLabel(label)}`, 'i');

    // 1) Por rol accesible (el nombre puede incluir el texto del icono)
    for (const role of ['menuitem', 'link', 'button']) {
      try {
        const loc = page.getByRole(role, { name: reStart });
        const n = Math.min(await loc.count(), 4);
        for (let i = 0; i < n; i++) {
          const item = loc.nth(i);
          if (!(await item.isVisible()) || (await isNavLink(item))) continue;
          await item.click({ timeout: 3000 });
          return label;
        }
      } catch {}
    }

    // 2) Por texto exacto: se sube hasta el ancestro clicable
    try {
      const txt = page.getByText(re);
      const n = Math.min(await txt.count(), 4);
      for (let i = 0; i < n; i++) {
        const item = txt.nth(i);
        if (!(await item.isVisible()) || (await isNavLink(item))) continue;
        const clickable = item.locator('xpath=ancestor-or-self::*[self::a or self::button or @role="button" or @role="menuitem"][1]');
        const target = (await clickable.count()) > 0 ? clickable.first() : item;
        try {
          await target.click({ timeout: 3000 });
          return label;
        } catch {
          // 3) Clic de mouse real en el centro del elemento (salta overlays que interceptan el clic)
          const box = await target.boundingBox();
          if (box) {
            await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
            await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
            return label;
          }
        }
      }
    } catch {}
  }

  // 4) Último recurso: clic por JavaScript
  return page.evaluate((wanted) => {
    const vis = el => !!(el.offsetParent || el.getClientRects().length);
    const norm = s => (s || '').trim().toLowerCase();
    const isNav = el => /^\/(reels?)?\/?$|^\/reels?\/|^\/explore|^\/direct/.test(el.closest('a[href]')?.getAttribute('href') || '');
    const cands = [...document.querySelectorAll('[role="menuitem"], [role="menu"] *, div[role="dialog"] [role="button"], a, div[role="button"], span')].filter(vis);
    for (const w of wanted) {
      const el = cands.find(e => !isNav(e) && (norm(e.innerText || e.textContent) === w || norm(e.getAttribute('aria-label')) === w));
      if (el) { (el.closest('[role="menuitem"], button, div[role="button"], a') || el).click(); return w; }
    }
    return '';
  }, labels.map(l => l.toLowerCase()));
}

/**
 * Deja listo el diálogo de subida. Devuelve 'input' | 'button' | '' (no se pudo).
 * reel=true prioriza la opción "Reel" si el menú la ofrece; si no, usa "Publicación".
 */
async function openIgUploadDialog(page, context, { reel = false, createAlreadyClicked = false } = {}) {
  const labels = reel
    ? ['reel', 'publicación', 'post', 'crear publicación', 'create post']
    : ['publicación', 'post', 'crear publicación', 'create post'];
  for (let attempt = 1; attempt <= 4; attempt++) {
    let mode = await igUploadReady(page);
    if (mode) return mode;

    if (attempt > 1) {
      // Si el menú quedó abierto, volver a hacer clic en Crear lo CIERRA: se resetea todo antes de reintentar.
      await page.keyboard.press('Escape').catch(() => {});
      await page.waitForTimeout(800);
      if (!/instagram\.com\/?(\?.*)?$/i.test(page.url())) {
        console.log('  ↩️ La página cambió de lugar; volviendo al inicio de Instagram...');
        await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
        await page.waitForTimeout(3500);
      }
      await dismissAllPopups(page, context).catch(() => {});
    }

    // En el primer intento el llamador ya hizo clic en Crear: otro clic cerraría el menú.
    const skipCreate = createAlreadyClicked && attempt === 1;
    if (!skipCreate) {
      const created = await clickCreateOrPostButton(page);
      if (!created) {
        await igDialogDiagnostics(page, `sin-boton-crear-${attempt}`);
        continue;
      }
      await page.waitForTimeout(2200);
      mode = await igUploadReady(page);
      if (mode) return mode;
    }

    const picked = await clickIgCreateMenuOption(page, labels);
    if (picked) console.log(`  ✅ Opción "${picked}" elegida en el menú Crear (intento ${attempt}).`);
    else await igDialogDiagnostics(page, `menu-sin-opcion-${attempt}`);
    await page.waitForTimeout(3000);
    mode = await igUploadReady(page);
    if (mode) return mode;
    console.log(`  ⚠️ El diálogo de subida no apareció (intento ${attempt}/4).`);
  }
  await igDialogDiagnostics(page, 'final');
  return '';
}

/** Sube archivo(s) al diálogo abierto, con <input> directo o con el selector de archivos del botón. */
async function sendFilesToIgDialog(page, files) {
  const list = Array.isArray(files) ? files : [files];
  if (await page.locator('input[type="file"]').count() > 0) {
    await page.locator('input[type="file"]').last().setInputFiles(list);
    return true;
  }
  for (const sel of IG_SELECT_FILE_BUTTONS) {
    try {
      const b = page.locator(sel).first();
      if (await b.count() > 0 && await b.isVisible()) {
        const [chooser] = await Promise.all([
          page.waitForEvent('filechooser', { timeout: 10000 }),
          b.click({ force: true })
        ]);
        await chooser.setFiles(list);
        return true;
      }
    } catch {}
  }
  return false;
}

async function publishFeed(sessionPath, headless) {
  console.log('🖥️ Feed: Iniciando (Escritorio)...');
  const { browser, context, page } = await createDesktopBrowser(sessionPath, headless);

  try {
    console.log('🤖 Navegando a Instagram (escritorio)...');
    await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(4500);
    await dismissAllPopups(page, context);
    await page.waitForTimeout(1500);
    if (/accounts\/(login|challenge|checkpoint)/i.test(page.url())) {
      await debugScreenshot(page, 'feed_login_required');
      throw new Error('La sesión de Instagram no está iniciada en este perfil. Usá "🤖 Conectar IG (Bot)" primero.');
    }
    await page.waitForSelector('nav, svg[aria-label], a[role="link"]', { timeout: 8000 }).catch(() => {});
    await debugScreenshot(page, 'feed_01_home');

    // PASO 1: Botón CREAR / PUBLICACIÓN en barra lateral de escritorio
    console.log('➕ Buscando botón Crear / Publicación...');
    const createClicked = await clickCreateOrPostButton(page);

    if (!createClicked) {
      await debugScreenshot(page, 'feed_crear_notfound');
      throw new Error('No se pudo encontrar el botón Crear/Publicación. Revisá el navegador abierto.');
    }

    await page.waitForTimeout(2500);
    await debugScreenshot(page, 'feed_02_after_crear');

    // PASO 2: Clic en "Publicación" — usar JS directo porque el overlay de IG bloquea clicks
    console.log('📋 Buscando opción "Publicación"...');
    const feedUploadMode = await openIgUploadDialog(page, context, { reel: false, createAlreadyClicked: true });
    await debugScreenshot(page, 'feed_02b_modal');
    if (!feedUploadMode) {
      throw new Error('No se pudo abrir el modal de subida después de 4 intentos. Revisá el log ("diagnóstico").');
    }

    // PASO 3: Subir imagen o carrusel
    const filesToUpload = (globalThis.resolvedImagePathsList && globalThis.resolvedImagePathsList.length > 0)
      ? globalThis.resolvedImagePathsList 
      : [resolvedImagePath];
    console.log(`📥 Subiendo ${filesToUpload.length} imagen(es) para el post: ${filesToUpload.map(f => path.basename(f)).join(', ')}`);
    if (!(await sendFilesToIgDialog(page, filesToUpload))) {
      throw new Error('El diálogo de Instagram se abrió, pero no se pudieron adjuntar los archivos.');
    }
    console.log('  ✅ Archivos cargados exitosamente.');
    await page.waitForTimeout(5000);
    await debugScreenshot(page, 'feed_03_image');

    if (filesToUpload.some(f => /\.(mp4|mov|webm|m4v|mkv|avi)$/i.test(String(f)))) {
      try {
        const okBtn = page.locator('div[role="dialog"] button:has-text("Aceptar"), div[role="dialog"] button:has-text("OK")').first();
        if (await okBtn.count() > 0 && await okBtn.isVisible()) {
          await okBtn.click({ force: true });
          console.log('  ✅ Aviso de Reels en feed aceptado.');
          await page.waitForTimeout(1500);
        }
      } catch {}
    }

    // PASO 4: Relación de aspecto (intentar seleccionar Original)
    console.log('🔲 Buscando aspecto...');
    for (const sel of [
      'svg[aria-label="Seleccionar recorte"]',
      'svg[aria-label="Select crop"]',
      'button:has(svg[aria-label*="recort"])'
    ]) {
      try {
        const el = page.locator(sel).first();
        if (await el.count() > 0) {
          await el.click();
          await page.waitForTimeout(1500);
          const origBtn = page.locator('svg[aria-label*="original"], button:has-text("Original")').first();
          if (await origBtn.count() > 0) {
            await origBtn.click();
            console.log('  ✅ Aspecto: Original');
          }
          await page.waitForTimeout(1000);
          break;
        }
      } catch (e) {}
    }

    const shared = await navigateIGPostWizard(page, caption, { expectedTabs: 15 });

    if (!shared) {
      console.log('  ❌ No se pudo confirmar el envío tras múltiples intentos.');
      await debugScreenshot(page, 'feed_share_failed_final');
      throw new Error('Fallo crítico al pulsar Compartir.');
    }

    // Esperar a que IG procese (puede tardar en video o carrusel)
    // clickShareButton ya esperó la confirmación de Instagram; recién ahora se puede salir de la página.
    await page.waitForTimeout(3000);
    await closeIgSuccessDialog(page);
    await debugScreenshot(page, 'feed_07_done');

    // Guardar storageState final
    try {
      if (!isPlaywriterUsed) {
        await context.storageState({ path: activeSessionPath });
        console.log('💾 Sesión guardada.');
      }
    } catch (e) {}

    // PASO 8: Obtener URL del post y registrarla para monitoreo automático
    console.log('🔗 Buscando enlace del post publicado...');
    try {
      // 1. Intentar autodetectar qué cuenta está activa en este momento
      let loggedInUser = selectedAccount;
      try {
        const detectedHref = await page.evaluate(() => {
          const links = [...document.querySelectorAll('a[href]')];
          
          // Buscar enlace que tenga texto "perfil" o "profile" en el menú/sidebar
          const profileLink = links.find(a => {
            const t = a.textContent.toLowerCase();
            return t.includes('perfil') || t.includes('profile');
          });
          if (profileLink) return profileLink.getAttribute('href');

          // Fallback: buscar el enlace de perfil del avatar o similar
          const reserved = ['explore', 'reels', 'direct', 'stories', 'accounts', 'legal', 'about', 'privacy', 'help', 'press', 'api', 'emails'];
          for (const link of links) {
            const hrefVal = link.getAttribute('href') || '';
            const match = hrefVal.match(/^\/([A-Za-z0-9._]{1,30})\/?$/);
            if (match) {
              const username = match[1];
              if (!reserved.includes(username.toLowerCase())) {
                return hrefVal;
              }
            }
          }
          return null;
        });

        if (detectedHref) {
          loggedInUser = detectedHref.replace(/\//g, '');
          console.log(`👤 Cuenta activa autodetectada en tiempo de ejecución: @${loggedInUser}`);
        }
      } catch (detectErr) {
        console.log(`⚠️ No se pudo autodetectar la cuenta activa: ${detectErr.message}`);
      }

      // 2. Navegar al perfil correcto y extraer el primer post publicado
      await page.goto(`https://www.instagram.com/${loggedInUser}/`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(5000);
      const firstPost = page.locator('a[href*="/p/"]').first();
      if (await firstPost.count() > 0) {
        const href = await firstPost.getAttribute('href');
        const postUrl = `https://www.instagram.com${href}`;
        console.log(`🎯 Enlace del post: ${postUrl}`);
        updateVault({ instagramFeedUrl: postUrl });

        // ★ AUTO-REGISTRAR en .agent/monitored_posts.json para que el daemon lo vigile automáticamente
        const monitoredPath = path.join(ROOT, '.agent', 'monitored_posts.json');
        let monitoredData = { posts: [], profiles: ['tradeshare.ok', 'braiurato'] };
        try {
          const raw = fs.readFileSync(monitoredPath, 'utf-8');
          monitoredData = JSON.parse(raw);
          if (!Array.isArray(monitoredData.posts)) monitoredData.posts = [];
          if (!Array.isArray(monitoredData.profiles)) monitoredData.profiles = ['tradeshare.ok', 'braiurato'];
        } catch {}
        const normalized = postUrl.replace(/\/+$/, '') + '/';
        if (!monitoredData.posts.some(p => p.replace(/\/+$/, '/') === normalized)) {
          monitoredData.posts.push(normalized);
          fs.writeFileSync(monitoredPath, JSON.stringify(monitoredData, null, 2));
          console.log(`📌 Post registrado automáticamente para monitoreo: ${normalized}`);
        }
      }
    } catch (e) {
      console.warn('⚠️ No se pudo extraer enlace:', e.message);
    }


    console.log('🎉 ¡Feed completado!');
  } catch (err) {
    console.error('❌ Error Feed:', err.message);
    await debugScreenshot(page, 'feed_error');
    throw err;
  } finally {
    if (page) {
      console.log('🧹 Cerrando pestaña de trabajo de Instagram Feed...');
      await page.close().catch(() => {});
    }
    if (browser) {
      console.log('🔌 Desconectando de Playwriter / Cerrando navegador...');
      if (tabTracker) await tabTracker.closeAll();
      await browser.close().catch(() => {});
      await closeChromeAfterTask(console.log); // el Chrome que abrió el bot no queda abierto
    }
  }
}

// ═══════════════════════════════════════════════════════════════
// 📌 PUBLICAR EN REELS
// ═══════════════════════════════════════════════════════════════
async function publishReel(sessionPath, headless) {
  console.log('🖥️ Reel: Iniciando subida de Reel (Escritorio)...');
  const { browser, context, page } = await createDesktopBrowser(sessionPath, headless);

  try {
    console.log('🤖 Navegando a Instagram (escritorio)...');
    await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(4500);
    await dismissAllPopups(page, context);
    await page.waitForTimeout(1500);
    if (/accounts\/(login|challenge|checkpoint)/i.test(page.url())) {
      await debugScreenshot(page, 'reel_login_required');
      throw new Error('La sesión de Instagram no está iniciada en este perfil. Usá "🤖 Conectar IG (Bot)" primero.');
    }
    await page.waitForSelector('nav, svg[aria-label], a[role="link"]', { timeout: 8000 }).catch(() => {});
    await debugScreenshot(page, 'reel_01_home');

    console.log('➕ Buscando botón Crear / Publicación para Reel...');
    const createClicked = await clickCreateOrPostButton(page);
    if (!createClicked) {
      await debugScreenshot(page, 'reel_crear_notfound');
      throw new Error('No se pudo encontrar el botón Crear/Publicación para Reel.');
    }

    await page.waitForTimeout(2500);

    const uploadMode = await openIgUploadDialog(page, context, { reel: true, createAlreadyClicked: true });
    await debugScreenshot(page, 'reel_02_modal');
    if (!uploadMode) {
      throw new Error('No se abrió el modal de subida de archivo para Reel. Revisá el log ("diagnóstico") y la captura debug_reel_02_modal.png.');
    }

    console.log(`📥 Subiendo video de Reel: ${resolvedImagePath}`);
    if (!(await sendFilesToIgDialog(page, resolvedImagePath))) {
      throw new Error('El diálogo de Instagram se abrió, pero no se pudo adjuntar el video.');
    }
    await page.waitForTimeout(6000);
    await debugScreenshot(page, 'reel_03_uploaded');

    // Verificar si Instagram rechazó el archivo
    const uploadError = await page.evaluate(() => {
      const dialog = document.querySelector('div[role="dialog"]');
      const txt = (dialog?.innerText || '').toLowerCase();
      if (/no es compatible|no permitido|no se admite|not supported|couldn't be uploaded|archivo no/i.test(txt)) {
        return dialog.innerText.trim().slice(0, 220);
      }
      return '';
    });
    if (uploadError) {
      throw new Error(`Instagram rechazó el archivo del Reel: ${uploadError}`);
    }

    // Cerrar aviso "Los videos ahora se comparten como reels" si aparece
    try {
      const okBtn = page.locator('div[role="dialog"] button:has-text("Aceptar"), div[role="dialog"] button:has-text("OK")').first();
      if (await okBtn.count() > 0 && await okBtn.isVisible()) {
        await okBtn.click({ force: true });
        console.log('  ✅ Aviso de Reels aceptado.');
        await page.waitForTimeout(1500);
      }
    } catch {}

    console.log('🔲 Configurando aspecto 9:16...');
    for (const cropSel of [
      'svg[aria-label="Seleccionar recorte"]',
      'svg[aria-label="Select crop"]',
      'button:has(svg[aria-label*="recort"])'
    ]) {
      try {
        const cropEl = page.locator(cropSel).first();
        if (await cropEl.count() > 0 && await cropEl.isVisible()) {
          await cropEl.click();
          await page.waitForTimeout(1000);
          for (const ratioSel of ['button:has-text("9:16")', 'span:text-is("9:16")', 'button:has-text("Original")', 'svg[aria-label*="original"]']) {
            const ratioBtn = page.locator(ratioSel).first();
            if (await ratioBtn.count() > 0 && await ratioBtn.isVisible()) {
              await ratioBtn.click();
              console.log(`  ✅ Aspecto seleccionado (${ratioSel}).`);
              break;
            }
          }
          await page.waitForTimeout(800);
          break;
        }
      } catch {}
    }

    const shared = await navigateIGPostWizard(page, caption, { expectedTabs: 13 });
    if (!shared) {
      await debugScreenshot(page, 'reel_share_failed');
      throw new Error('Fallo al compartir el Reel.');
    }

    // clickShareButton ya esperó la confirmación de Instagram; recién ahora se puede salir de la página.
    await page.waitForTimeout(3000);
    await closeIgSuccessDialog(page);
    await debugScreenshot(page, 'reel_04_done');

    try {
      if (!isPlaywriterUsed && activeSessionPath) {
        await context.storageState({ path: activeSessionPath });
        console.log('💾 Sesión guardada.');
      }
    } catch {}

    // Extraer enlace del Reel publicado
    try {
      let loggedInUser = selectedAccount;
      const detectedHref = await page.evaluate(() => {
        const links = [...document.querySelectorAll('a[href]')];
        const profileLink = links.find(a => /perfil|profile/i.test(a.textContent || ''));
        return profileLink ? profileLink.getAttribute('href') : null;
      });
      if (detectedHref) loggedInUser = detectedHref.replace(/\//g, '');
      await page.goto(`https://www.instagram.com/${loggedInUser}/reels/`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(4500);
      const firstReel = page.locator('a[href*="/reel/"], a[href*="/p/"]').first();
      if (await firstReel.count() > 0) {
        const href = await firstReel.getAttribute('href');
        const postUrl = `https://www.instagram.com${href}`;
        console.log(`🎯 Enlace del post: ${postUrl}`);
        updateVault({ instagramReelUrl: postUrl });
      }
    } catch (e) {
      console.warn('⚠️ No se pudo extraer enlace del Reel:', e.message);
    }

    console.log('🎉 ¡Reel publicado con éxito!');
  } catch (err) {
    console.error('❌ Error publicando Reel:', err.message);
    await debugScreenshot(page, 'reel_error');
    throw err;
  } finally {
    if (page) await page.close().catch(() => {});
    if (tabTracker) await tabTracker.closeAll();
    if (browser) {
      await browser.close().catch(() => {});
      await closeChromeAfterTask(console.log); // el Chrome que abrió el bot no queda abierto
    }
  }
}

// ═══════════════════════════════════════════════════════════════
// 📌 PUBLICAR EN HISTORIAS
// ═══════════════════════════════════════════════════════════════
/**
 * Deja la imagen o el video de la historia en 1080×1920 exactos SIN estirar:
 * la pieza original se centra entera y el espacio sobrante se rellena con una versión desenfocada.
 */
async function normalizeStoryMedia(inputPath) {
  const isImage = /\.(jpg|jpeg|png|webp)$/i.test(inputPath);
  const out = path.join(ROOT, '.agent', `story_norm_${Date.now()}.${isImage ? 'jpg' : 'mp4'}`);
  const fit = '[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=24:2,eq=brightness=-0.08[bg];'
    + '[0:v]scale=1080:1920:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1,format=yuv420p[v]';
  try {
    if (isImage) {
      await execFileAsync('ffmpeg', ['-v', 'error', '-y', '-i', inputPath, '-filter_complex', fit, '-map', '[v]', '-frames:v', '1', '-q:v', '2', out], { timeout: 60_000 });
    } else {
      await execFileAsync('ffmpeg', ['-v', 'error', '-y', '-i', inputPath, '-t', '60', '-filter_complex', fit, '-map', '[v]', '-map', '0:a?',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-r', '30', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', out], { timeout: 300_000 });
    }
    console.log(`  📐 Historia adaptada a 1080×1920 sin estirar (${path.basename(out)}).`);
    return out;
  } catch (e) {
    console.log(`  ⚠️ No se pudo adaptar la historia a 9:16 (${e.message.split('\n')[0]}); se sube el original.`);
    return inputPath;
  }
}

async function publishStory(sessionPath, headless) {
  console.log('📱 Historia: Iniciando (iPhone 14 Pro Max)...');
  const { browser, context, page } = await createMobileBrowser(sessionPath, headless);

  try {
    console.log('🤖 Navegando a Instagram móvil...');
    await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(6000);
    await dismissAllPopups(page, context);

    // PASO 1: Clic en "Tu historia"
    console.log('📸 Clic en "Tu historia"...');
    const storyBubble = page.locator('span:has-text("Tu historia")').first();
    if (await storyBubble.count() > 0) {
      await storyBubble.click();
      console.log('  ✅ "Tu historia" encontrado.');
    } else {
      console.log('  ⚠️ Tocando primera burbuja...');
      await page.touchscreen.tap(100, 130);
    }
    await page.waitForTimeout(3000);

    const cliStoryArgs = {};
    for (const a of process.argv.slice(2)) {
      const m = a.match(/^--([^=]+)=(.+)$/);
      if (m) cliStoryArgs[m[1]] = m[2];
    }

    const hourNow = new Date().getHours();
    const autoGreetingByHour = () => {
      const morning = [
        '¡Buenos días! ☀️ Arrancando con toda la energía ✨',
        'Buen día comunidad 💛 ¿Cómo empezaron su día hoy?',
        '¡Feliz mañana! ☕ Hoy se vienen cosas increíbles'
      ];
      const afternoon = [
        '¡Buenas tardes! ✨ Mirá lo que tenemos para vos hoy',
        'Tarde de inspiración y novedades 💫',
        '¡Hola comunidad! 🙌 ¿Cómo viene esa tarde?'
      ];
      const evening = [
        '¡Buenas noches! 🌙 Cerrando el día con lo mejor',
        'Últimos momentos del día ✨ Gracias por acompañarnos',
        'Buenas noches 💫 Mañana seguimos con más novedades'
      ];
      const pool = hourNow >= 6 && hourNow < 12 ? morning : (hourNow >= 12 && hourNow < 19 ? afternoon : evening);
      return pool[Math.floor(Math.random() * pool.length)];
    };

    const autoQuestions = [
      '¿Qué te gustaría ver esta semana? Contanos 👇',
      '¿Sos equipo mañana ☀️ o equipo noche 🌙?',
      '¿Cuál es tu favorito? Escribinos por DM 💬',
      '¿Te sumás hoy? Dejanos tu consulta 🙌'
    ];

    // Solo agregar texto/pregunta automáticos si se pidió explícitamente (--story-auto-extras=1)
    const storyAutoExtras = cliStoryArgs['story-auto-extras'] === '1';
    const rawCaption = (cliStoryArgs['caption'] || args.caption || '').trim();
    let storyText = (cliStoryArgs['story-text'] || '').trim();
    let storyQuestion = (cliStoryArgs['story-question'] || '').trim();
    let storyMusic = (cliStoryArgs['story-music'] || '').trim();

    if (storyAutoExtras) {
      if (!storyText) {
        storyText = rawCaption ? rawCaption.split('\n')[0].slice(0, 110) : autoGreetingByHour();
      }
      if (!storyQuestion && !rawCaption) {
        storyQuestion = autoQuestions[Math.floor(Math.random() * autoQuestions.length)];
      }
      // La música solo se agrega si se eligió una canción: nunca se dibuja una etiqueta falsa.
    }

    let composedOverlayApplied = false;
    const normalizedPath = await normalizeStoryMedia(resolvedImagePath);
    let uploadMediaPath = normalizedPath;
    if ((storyText || storyQuestion) && /\.(jpg|jpeg|png|webp)$/i.test(normalizedPath)) {
      let canvasPage = null;
      try {
        const b64 = fs.readFileSync(normalizedPath).toString('base64');
        const mime = /\.png$/i.test(normalizedPath) ? 'image/png' : 'image/jpeg';
        const dataUri = `data:${mime};base64,${b64}`;
        canvasPage = await context.newPage();
        await canvasPage.setViewportSize({ width: 1080, height: 1920 });
        await canvasPage.setContent(`<!DOCTYPE html><html><body style="margin:0;background:#090d16;width:1080px;height:1920px;overflow:hidden;position:relative;font-family:system-ui,-apple-system,sans-serif;">
          <img src="${dataUri}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;" />
          <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,0.42) 0%,rgba(0,0,0,0.06) 35%,rgba(0,0,0,0.58) 100%);"></div>
          ${storyText ? `<div style="position:absolute;top:${storyQuestion ? '33%' : '48%'};left:50%;transform:translate(-50%,-50%);max-width:880px;background:rgba(255,255,255,0.96);color:#0f172a;padding:30px 42px;border-radius:28px;font-size:44px;font-weight:800;text-align:center;line-height:1.25;box-shadow:0 20px 50px rgba(0,0,0,0.45);">${storyText.replace(/</g, '&lt;')}</div>` : ''}
          ${storyQuestion ? `<div style="position:absolute;bottom:270px;left:50%;transform:translateX(-50%);width:840px;background:#fff;border-radius:32px;overflow:hidden;box-shadow:0 24px 55px rgba(0,0,0,0.52);">
            <div style="background:linear-gradient(90deg,#e11d89,#f59e0b);color:#fff;padding:24px 32px;font-size:34px;font-weight:800;text-align:center;">${storyQuestion.replace(/</g, '&lt;')}</div>
            <div style="padding:26px 30px;color:#475569;font-size:29px;font-weight:600;text-align:center;background:#f8fafc;">Respondeme acá o por DM 💬</div>
          </div>` : ''}
        </body></html>`);
        await canvasPage.waitForTimeout(400);
        const outPath = path.join(ROOT, '.agent', `story_composed_${Date.now()}.jpg`);
        // scale 'css': 1080×1920 exactos (sin esto el celular simulado la saca al triple y deformada)
        await canvasPage.screenshot({ path: outPath, type: 'jpeg', quality: 92, scale: 'css' });
        uploadMediaPath = outPath;
        composedOverlayApplied = true;
        console.log(`  🎨 Historia compuesta (1080x1920) con texto/pregunta: ${outPath}`);
      } catch (compErr) {
        console.log(`  ⚠️ No se pudo componer overlay en historia: ${compErr.message}`);
      } finally {
        if (canvasPage) await canvasPage.close().catch(() => {});
      }
    }

    // PASO 2: Subir imagen
    console.log('📥 Subiendo imagen...');
    const fileInput = page.locator('input[type="file"]');
    if (await fileInput.count() > 0) {
      await fileInput.first().setInputFiles(uploadMediaPath);
      console.log('  ✅ Imagen cargada.');
    } else {
      throw new Error('No se encontró input de archivo.');
    }
    await page.waitForTimeout(8000);
    await debugScreenshot(page, 'story_02_preview');

    // Si no se aplicó composición visual (ej: video), intentar controles nativos de texto y stickers en Instagram Web
    if (!composedOverlayApplied && storyText) {
      try {
        const txtBtn = page.locator('[aria-label="Texto"], [aria-label="Text"], button:has-text("Aa"), div[role="button"]:has-text("Aa")').first();
        if (await txtBtn.count() > 0 && await txtBtn.isVisible()) {
          await txtBtn.click({ force: true });
          await page.waitForTimeout(700);
          await page.keyboard.type(storyText.slice(0, 140), { delay: 30 });
          await page.waitForTimeout(500);
          const doneBtn = page.locator('button:has-text("Listo"), button:has-text("Done"), div[role="button"]:has-text("Listo")').first();
          if (await doneBtn.count() > 0 && await doneBtn.isVisible()) await doneBtn.click({ force: true });
          console.log(`  ✍️ Texto nativo agregado a historia: "${storyText.slice(0, 40)}"`);
          await page.waitForTimeout(700);
        }
      } catch (e) { console.log(`  ℹ️ Texto nativo en historia no disponible en esta vista web: ${e.message}`); }
    }

    if (!composedOverlayApplied && storyQuestion) {
      try {
        const stickerBtn = page.locator('[aria-label*="Stickers"], [aria-label*="stickers"], [aria-label*="Etiqueta"]').first();
        if (await stickerBtn.count() > 0 && await stickerBtn.isVisible()) {
          await stickerBtn.click({ force: true });
          await page.waitForTimeout(900);
          const qBtn = page.locator('button:has-text("Preguntas"), div[role="button"]:has-text("Preguntas"), button:has-text("Questions")').first();
          if (await qBtn.count() > 0 && await qBtn.isVisible()) {
            await qBtn.click({ force: true });
            await page.waitForTimeout(700);
            await page.keyboard.type(storyQuestion.slice(0, 90), { delay: 30 });
            const doneQ = page.locator('button:has-text("Listo"), button:has-text("Done")').first();
            if (await doneQ.count() > 0 && await doneQ.isVisible()) await doneQ.click({ force: true });
            console.log(`  ❓ Caja de preguntas nativa agregada: "${storyQuestion.slice(0, 40)}"`);
            await page.waitForTimeout(700);
          }
        }
      } catch (e) { console.log(`  ℹ️ Sticker nativo de preguntas no disponible en esta vista web: ${e.message}`); }
    }

    // Intentar siempre agregar audio real si Instagram Web expone el botón de Música
    if (storyMusic) {
      try {
        let musicOpened = false;
        const musicBtn = page.locator('[aria-label*="Música"], [aria-label*="Music"], [aria-label*="Audio"]').first();
        if (await musicBtn.count() > 0 && await musicBtn.isVisible()) {
          await musicBtn.click({ force: true });
          musicOpened = true;
        } else {
          const stickerBtn = page.locator('[aria-label*="Stickers"], [aria-label*="stickers"], [aria-label*="Etiqueta"]').first();
          if (await stickerBtn.count() > 0 && await stickerBtn.isVisible()) {
            await stickerBtn.click({ force: true });
            await page.waitForTimeout(900);
            const mSticker = page.locator('button:has-text("Música"), div[role="button"]:has-text("Música"), button:has-text("Music")').first();
            if (await mSticker.count() > 0 && await mSticker.isVisible()) {
              await mSticker.click({ force: true });
              musicOpened = true;
            }
          }
        }
        if (musicOpened) {
          await page.waitForTimeout(1000);
          const searchMusic = page.locator('input[type="search"], input[placeholder*="Busca"], input[placeholder*="Search"]').first();
          if (await searchMusic.count() > 0 && await searchMusic.isVisible()) {
            await searchMusic.fill(storyMusic);
            await page.waitForTimeout(1600);
            const track = page.locator('[role="button"], [role="listitem"]').filter({ hasNotText: /Cancelar|Cerrar|Listo|Done/i }).first();
            if (await track.count() > 0) await track.click({ force: true });
            await page.waitForTimeout(700);
            const doneM = page.locator('button:has-text("Listo"), button:has-text("Done")').first();
            if (await doneM.count() > 0 && await doneM.isVisible()) await doneM.click({ force: true });
            console.log(`  🎵 Música nativa agregada a historia: "${storyMusic}"`);
          }
        } else {
          console.log('  ℹ️ Instagram Web no ofrece música en esta vista; la historia sale sin música (sin etiqueta falsa).');
        }
      } catch (e) { console.log(`  ℹ️ Selector de música no disponible en esta vista web: ${e.message}`); }
    }

    // PASO 3: "Compartir historia" — puede ser botón o texto
    console.log('🚀 Publicando historia...');
    let shared = false;
    
    // Intentar selectores
    for (const sel of [
      'div[role="button"]:has-text("Compartir historia")',
      'button:has-text("Compartir historia")',
      'span:has-text("Compartir historia")'
    ]) {
      try {
        const el = page.locator(sel).first();
        if (await el.count() > 0) {
          await el.click();
          shared = true;
          console.log(`  ✅ Compartida con: ${sel}`);
          break;
        }
      } catch (e) {}
    }

    // Fallback: getByText
    if (!shared) {
      try {
        const shareBtn = page.getByText('Compartir historia', { exact: true }).first();
        if (await shareBtn.count() > 0) {
          await shareBtn.click();
          shared = true;
          console.log('  ✅ Compartida via getByText.');
        }
      } catch (e) {}
    }

    // Fallback final: tap en la posición del botón (centro inferior)
    if (!shared) {
      console.log('  🎯 Toque en coordenada (215, 900)...');
      await page.touchscreen.tap(215, 900);
    }

    console.log('⏳ Esperando (15s)...');
    await page.waitForTimeout(15000);
    await debugScreenshot(page, 'story_03_done');

    // Guardar storageState
    try {
      if (!isPlaywriterUsed) {
        await context.storageState({ path: activeSessionPath });
      }
    } catch (e) {}

    console.log('🎉 ¡Historia publicada!');
    updateVault({ instagramStoryPosted: true });
  } catch (err) {
    console.error('❌ Error Historia:', err.message);
    await debugScreenshot(page, 'story_error');
    throw err;
  } finally {
    if (page) {
      console.log('🧹 Cerrando pestaña de trabajo de Instagram Story...');
      await page.close().catch(() => {});
    }
    if (browser) {
      console.log('🔌 Desconectando de Playwriter / Cerrando navegador...');
      if (tabTracker) await tabTracker.closeAll();
      await browser.close().catch(() => {});
      await closeChromeAfterTask(console.log); // el Chrome que abrió el bot no queda abierto
    }
  }
}

/**
 * Gestiona un post ya publicado en Instagram Web (eliminar, editar caption o archivar).
 */
async function manageInstagramPost(sessionPath, headless, action, postUrl, newCaption = '') {
  if (!postUrl || !/^https?:\/\/(www\.)?instagram\.com\//i.test(postUrl)) {
    throw new Error('URL de publicación de Instagram inválida.');
  }
  const { browser, context, page } = await createMobileBrowser(sessionPath, headless);
  try {
    await page.goto(postUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(4500);
    await dismissAllPopups(page, context);

    const moreBtn = page.locator('[aria-label*="Más opciones"], [aria-label*="More options"], svg[aria-label*="Más opciones"], svg[aria-label*="More options"]').first();
    if (await moreBtn.count() === 0) {
      throw new Error('No se encontró el menú de opciones (...) en la publicación.');
    }
    await moreBtn.click({ force: true });
    await page.waitForTimeout(1200);

    if (action === 'delete') {
      const delBtn = page.locator('button:has-text("Eliminar"), button:has-text("Delete"), div[role="button"]:has-text("Eliminar"), div[role="button"]:has-text("Delete")').first();
      if (await delBtn.count() === 0) {
        throw new Error('No apareció la opción Eliminar en Instagram (verificá que el post pertenezca a esta cuenta).');
      }
      await delBtn.click({ force: true });
      await page.waitForTimeout(1000);
      const confirmBtn = page.locator('button:has-text("Eliminar"), button:has-text("Delete")').last();
      if (await confirmBtn.count() > 0) {
        await confirmBtn.click({ force: true });
        await page.waitForTimeout(2500);
      }
      console.log(`🗑️ Post eliminado de Instagram: ${postUrl}`);
      return;
    }

    if (action === 'edit') {
      const editBtn = page.locator('button:has-text("Editar"), button:has-text("Edit"), div[role="button"]:has-text("Editar"), div[role="button"]:has-text("Edit")').first();
      if (await editBtn.count() === 0) {
        throw new Error('No apareció la opción Editar en Instagram (verificá que el post pertenezca a esta cuenta).');
      }
      await editBtn.click({ force: true });
      await page.waitForTimeout(1500);
      const textBox = page.locator('textarea, div[role="textbox"][contenteditable="true"]').first();
      if (await textBox.count() === 0) {
        throw new Error('No se encontró el campo de texto para editar la descripción.');
      }
      await textBox.click({ force: true });
      await page.keyboard.press('Control+A').catch(() => {});
      await page.keyboard.press('Meta+A').catch(() => {});
      await page.keyboard.press('Backspace');
      if (newCaption) {
        await textBox.fill(String(newCaption)).catch(async () => {
          await page.keyboard.type(String(newCaption), { delay: 15 });
        });
      }
      await page.waitForTimeout(800);
      const doneBtn = page.locator('button:has-text("Listo"), button:has-text("Done"), div[role="button"]:has-text("Listo"), div[role="button"]:has-text("Done")').first();
      if (await doneBtn.count() === 0) {
        throw new Error('No se encontró el botón Listo/Done para guardar los cambios.');
      }
      await doneBtn.click({ force: true });
      await page.waitForTimeout(2500);
      console.log(`✏️ Descripción actualizada en Instagram: ${postUrl}`);
      return;
    }

    if (action === 'archive') {
      const archBtn = page.locator('button:has-text("Archivar"), button:has-text("Archive"), div[role="button"]:has-text("Archivar"), div[role="button"]:has-text("Archive")').first();
      if (await archBtn.count() === 0) {
        throw new Error('Instagram Web no ofrece la opción Archivar en esta vista (solo disponible en la app móvil). Podés archivarlo en la Fábrica o eliminarlo.');
      }
      await archBtn.click({ force: true });
      await page.waitForTimeout(2000);
      console.log(`📦 Post archivado en Instagram: ${postUrl}`);
    }
  } finally {
    if (page) await page.close().catch(() => {});
    if (tabTracker) await tabTracker.closeAll();
    if (browser) {
      await browser.close().catch(() => {});
      await closeChromeAfterTask(console.log); // el Chrome que abrió el bot no queda abierto
    }
  }
}

// ═══════════════════════════════════════════════════════════════
// Helpers
// ═══════════════════════════════════════════════════════════════
function localStorageGet(key) {
  try {
    const filePath = path.join(ROOT, '.agent', 'local_storage_cache.json');
    if (fs.existsSync(filePath)) {
      const db = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      return db[key];
    }
  } catch (e) {}
  return null;
}

function updateVault(data) {
  try {
    const vaultPath = path.join(ROOT, '.agent', 'marketing_vault.json');
    if (fs.existsSync(vaultPath)) {
      const vault = JSON.parse(fs.readFileSync(vaultPath, 'utf8'));
      if (vault.length > 0) {
        let index = -1;
        if (args.id) {
          index = vault.findIndex(p => p.id === args.id);
        }
        if (index === -1) {
          // Con id pedido y sin coincidencia no se pisa otro post de la bóveda
          if (args.id) return;
          index = vault.length - 1; // Fallback
        }
        vault[index] = { ...vault[index], ...data };
        fs.writeFileSync(vaultPath, JSON.stringify(vault, null, 2), 'utf8');
        console.log('💾 Bóveda actualizada para post:', vault[index].id, data);
      }
    }
  } catch (e) {
    console.error('⚠️ Error bóveda:', e.message);
  }
}

export async function publishToIG(imagePathIn, captionIn, typeIn = 'feed', accountIn = 'braiurato', idIn = null, imagesIn = null) {
  const preferredRatio = (typeIn === 'story' || typeIn === 'reel') ? 'vertical' : 'portrait';
  let list = [];

  if (Array.isArray(imagePathIn)) {
    list = imagePathIn
      .map(p => resolveMediaAbsolutePath(p, preferredRatio))
      .filter(p => p && fs.existsSync(p));
  } else if (imagesIn && Array.isArray(imagesIn)) {
    list = imagesIn
      .map(p => resolveMediaAbsolutePath(p, preferredRatio))
      .filter(p => p && fs.existsSync(p));
  } else if (typeof imagePathIn === 'string' && imagePathIn.includes(',')) {
    list = imagePathIn.split(',')
      .map(s => resolveMediaAbsolutePath(s.trim(), preferredRatio))
      .filter(p => p && fs.existsSync(p));
  } else if (imagePathIn) {
    const resolved = resolveMediaAbsolutePath(imagePathIn, preferredRatio);
    if (resolved && fs.existsSync(resolved)) {
      list = [resolved];
    }
  }

  if (list.length === 0) {
    const fallback = resolveMediaAbsolutePath('', preferredRatio);
    if (fallback && fs.existsSync(fallback)) {
      list = [fallback];
    }
  }

  const primaryImage = list[0] || resolveMediaAbsolutePath('', preferredRatio);

  args = {
    image: primaryImage,
    caption: captionIn,
    type: typeIn,
    account: accountIn,
    id: idIn
  };
  type = typeIn;
  imagePath = primaryImage;
  caption = captionIn;
  resolvedImagePath = primaryImage;
  globalThis.resolvedImagePathsList = list;
  
  await runPublisher();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  parseArgs();
  runPublisher();
}
